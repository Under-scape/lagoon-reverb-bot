import { randomUUID } from "node:crypto";
import { lookup } from "node:dns";
import { constants, createWriteStream } from "node:fs";
import { copyFile, mkdir, rename, rm } from "node:fs/promises";
import { IncomingMessage, request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP, LookupFunction } from "node:net";
import { basename, dirname, extname, join, resolve, sep } from "node:path";
import { Transform } from "node:stream";
import { pipeline } from "node:stream/promises";
import { isPublicAddress } from "./address";
import { detectExtension } from "./audio-format";
import { AUDIO_EXTENSIONS } from "./ffmpeg-input";
import { readTrackInfo } from "./track-info";

const MAX_REDIRECTS = 3;
// A file still being received, whose format is not known yet.
const PARTIAL_EXTENSION = ".download";

export type DownloadFailure = "invalidLink" | "forbiddenLink" | "tooLarge" | "unsupportedFormat" | "downloadFailed" | "busy" | "alreadyExists" | "saveFailed";

export class DownloadError extends Error {
    constructor(public reason: DownloadFailure) {
        super(reason);
    }
}

export type DownloadRules = {
    isAllowedAddress: (address: string) => boolean;
    /** Empty for the default port of the protocol. */
    isAllowedPort: (port: string) => boolean;
    maxBytes: number;
    timeoutMs: number;
    verify: (path: string) => Promise<void>;
};

// Links come from the chat: they must not reach the server's own network.
const RULES: DownloadRules = {
    isAllowedAddress: isPublicAddress,
    isAllowedPort: (port) => port === "",
    maxBytes: 50 * 1024 * 1024,
    timeoutMs: 60_000,
    verify: async (path) => {
        const info = await readTrackInfo(path);
        if (!info.duration) { throw new DownloadError("unsupportedFormat"); }
    },
};

/** The audio files fetched from links, kept in a temporary folder until discarded. */
export class Downloads {

    private busy = false;
    private rules: DownloadRules;

    constructor(private directory: string, rules: Partial<DownloadRules> = {}) {
        this.directory = resolve(directory);
        this.rules = { ...RULES, ...rules };
    }

    /** Removes what a previous run left behind. */
    async clear() {
        await rm(this.directory, { recursive: true, force: true });
    }

    async fetch(link: string): Promise<string> {
        // One at a time, so that the chat cannot fill the disk or the network.
        if (this.busy) { throw new DownloadError("busy"); }
        this.busy = true;
        try {
            return await this.download(parseUrl(link));
        } finally {
            this.busy = false;
        }
    }

    /** Deletes a downloaded track, and leaves any other file alone. */
    async discard(path: string) {
        if (resolve(path).startsWith(this.directory + sep)) {
            await rm(dirname(path), { recursive: true, force: true });
        }
    }

    private async download(url: URL): Promise<string> {
        const folder = join(this.directory, randomUUID());
        const name = fileName(url);
        const partial = join(folder, `${name}${PARTIAL_EXTENSION}`);
        try {
            const response = await this.get(url, AbortSignal.timeout(this.rules.timeoutMs));
            await mkdir(folder, { recursive: true });
            await pipeline(response, limitSize(this.rules.maxBytes), createWriteStream(partial));
            const extension = await detectExtension(partial);
            if (!extension) { throw new DownloadError("unsupportedFormat"); }
            const path = join(folder, `${name}${extension}`);
            await rename(partial, path);
            await this.rules.verify(path);
            return path;
        } catch (error) {
            await rm(folder, { recursive: true, force: true });
            throw error instanceof DownloadError ? error : new DownloadError("downloadFailed");
        }
    }

    private async get(url: URL, signal: AbortSignal, redirects = 0): Promise<IncomingMessage> {
        this.checkUrl(url);
        const response = await new Promise<IncomingMessage>((done, fail) => {
            const send = url.protocol === "https:" ? httpsRequest : httpRequest;
            send(url, { signal, agent: false, lookup: this.guardedLookup() }, done).on("error", fail).end();
        });

        const { statusCode = 0, headers } = response;
        if (statusCode >= 300 && statusCode < 400 && headers.location && redirects < MAX_REDIRECTS) {
            response.destroy();
            // Every step of a redirection is checked like the first link.
            return this.get(new URL(headers.location, url), signal, redirects + 1);
        }
        if (statusCode !== 200 || Number(headers["content-length"]) > this.rules.maxBytes) {
            response.destroy();
            throw new DownloadError(statusCode === 200 ? "tooLarge" : "downloadFailed");
        }
        return response;
    }

    private checkUrl(url: URL) {
        if (url.protocol !== "http:" && url.protocol !== "https:") { throw new DownloadError("invalidLink"); }
        // Names are checked when resolved, but an address written as is never gets resolved.
        const host = url.hostname.replace(/^\[|\]$/g, "");
        const forbiddenAddress = isIP(host) && !this.rules.isAllowedAddress(host);
        if (url.username || url.password || forbiddenAddress || !this.rules.isAllowedPort(url.port)) {
            throw new DownloadError("forbiddenLink");
        }
    }

    // Checking the addresses used to connect, so that a name cannot change in between.
    private guardedLookup(): LookupFunction {
        return (hostname, options, callback) => {
            lookup(hostname, { ...options, all: true }, (error, addresses) => {
                if (error) { return callback(error, "", 4); }
                if (!addresses.every(({ address }) => this.rules.isAllowedAddress(address))) {
                    return callback(new DownloadError("forbiddenLink"), "", 4);
                }
                if (options.all) { return callback(null, addresses); }
                callback(null, addresses[0]!.address, addresses[0]!.family);
            });
        };
    }
}

/** Copies a downloaded file into the library, never replacing a track. */
export async function saveTrack(path: string, directory: string): Promise<string> {
    const target = join(directory, basename(path));
    try {
        await copyFile(path, target, constants.COPYFILE_EXCL);
        return target;
    } catch (error) {
        const { code, message } = error as NodeJS.ErrnoException;
        if (code === "EEXIST") { throw new DownloadError("alreadyExists"); }
        console.error("download::save failed >", message);
        // A copy cut short must not stay among the tracks.
        await rm(target, { force: true }).catch(() => {});
        throw new DownloadError("saveFailed");
    }
}

function parseUrl(link: string): URL {
    try {
        return new URL(link);
    } catch {
        throw new DownloadError("invalidLink");
    }
}

/** A readable and harmless file name taken from the link, shown as the title without tags. */
export function fileName(url: URL): string {
    let last = url.pathname.split("/").at(-1) ?? "";
    try { last = decodeURIComponent(last); } catch { /* Kept as written. */ }
    const extension = extname(last);
    if (AUDIO_EXTENSIONS.has(extension.toLowerCase())) { last = last.slice(0, -extension.length); }
    const name = last.replace(/[^\p{L}\p{N} _()'-]+/gu, " ").trim().slice(0, 60);
    return name || "link";
}

function limitSize(maxBytes: number): Transform {
    let size = 0;
    return new Transform({
        transform(chunk: Buffer, _encoding, callback) {
            size += chunk.length;
            callback(size > maxBytes ? new DownloadError("tooLarge") : null, chunk);
        },
    });
}

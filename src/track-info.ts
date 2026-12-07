import { execFile } from "node:child_process";
import { basename, extname } from "node:path";
import { promisify } from "node:util";
import { inputArgs } from "./ffmpeg-input";

const run = promisify(execFile);
// A crafted file must not keep a tool running forever.
export const TOOL_TIMEOUT_MS = 15_000;

export type TrackInfo = {
    title: string;
    artist?: string;
    album?: string;
    /** In seconds. */
    duration?: number;
    hasPicture: boolean;
};

type Tags = Record<string, string>;
export type Probe = {
    format?: { duration?: string; tags?: Tags };
    streams?: { codec_type?: string; tags?: Tags }[];
};

export async function readTrackInfo(path: string): Promise<TrackInfo> {
    const { stdout } = await run("ffprobe", [
        "-v", "error",
        "-show_entries", "format=duration:format_tags:stream=codec_type:stream_tags",
        "-of", "json",
        ...inputArgs(path),
    ], { timeout: TOOL_TIMEOUT_MS });
    return toTrackInfo(path, JSON.parse(stdout));
}

export function toTrackInfo(path: string, probe: Probe): TrackInfo {
    const streams = probe.streams ?? [];
    // Ogg and Opus keep their tags on the audio stream, and some formats use upper case names.
    const audioTags = streams.find((stream) => stream.codec_type === "audio")?.tags;
    const tags = Object.fromEntries(
        Object.entries({ ...audioTags, ...probe.format?.tags }).map(([name, value]) => [name.toLowerCase(), value.trim()]),
    );
    const duration = Number(probe.format?.duration);

    return {
        title: tags.title || basename(path, extname(path)),
        artist: tags.artist || undefined,
        album: tags.album || undefined,
        duration: duration > 0 ? duration : undefined,
        hasPicture: streams.some((stream) => stream.codec_type === "video"),
    };
}

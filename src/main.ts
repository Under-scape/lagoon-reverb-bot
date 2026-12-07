import { existsSync } from "node:fs";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isAdminToken, login, webSocketUrl } from "./api";
import { playFile } from "./audio";
import { Config, readConfig } from "./config";
import { readCover } from "./cover";
import { CoverShare, PublishVideo } from "./cover-share";
import { listTracks, shuffled } from "./playlist";
import { createSender } from "./producer";
import { Signaling } from "./signaling";

// Pause before trying again when there is nothing to play, to avoid a busy loop.
const RETRY_DELAY_MS = 5_000;

async function main() {
    if (existsSync(".env")) { process.loadEnvFile(".env"); }
    const config = readConfig(process.env);

    const jwt = await login(config.url, config.id, config.password);
    const signaling = await Signaling.open(webSocketUrl(config.url), () => exit("The connection was closed."));

    const auth = await signaling.request("auth", { jwt });
    if (!auth.success) { throw new Error("The room refused the bot (is it full?)."); }
    console.log(`lagoon::connected > ${config.url}`);

    const sender = await createSender(signaling, () => exit("The WebRTC connection failed."));
    const emit = await sender.publishAudio();
    // The bot never listens, so it shows as deafened.
    signaling.send("sync_client_state", { is_muted: false, is_deafened: true });

    const covers = createCoverShare(jwt, signaling, auth.uuid, sender.publishVideo);
    stopOnSignals(signaling, covers);

    await playForever(config, emit, covers);
}

function createCoverShare(jwt: string, signaling: Signaling, uuid: string, publishVideo: PublishVideo) {
    // The server lets an admin take over the screen share, which the bot must never do.
    if (isAdminToken(jwt)) {
        console.log("cover::disabled > the bot's account must not be an admin");
        return undefined;
    }
    return new CoverShare(signaling, uuid, publishVideo);
}

async function playForever(config: Config, emit: (samples: Int16Array) => void, covers?: CoverShare) {
    while (true) {
        // Listed again on each round so that new files are picked up without a restart.
        const tracks = await listTracks(config.musicDir);
        let played = 0;
        for (const track of config.shuffle ? shuffled(tracks) : tracks) {
            console.log(`player::playing > ${basename(track)}`);
            try {
                await playTrack(track, config.volume, emit, covers);
                played++;
            } catch (error) {
                console.error(`player::error > ${basename(track)}:`, (error as Error).message);
            }
        }
        if (played === 0) {
            console.log(`player::nothing to play in > ${config.musicDir}`);
            await sleep(RETRY_DELAY_MS);
        }
    }
}

/** Plays a track while showing its cover, if it has one and the screen share is free. */
async function playTrack(track: string, volume: number, emit: (samples: Int16Array) => void, covers?: CoverShare) {
    const cover = covers && await readCover(track);
    if (cover) { await covers.start(cover); }
    try {
        await playFile(track, volume, emit);
    } finally {
        await covers?.stop();
    }
}

// Exiting is the whole recovery strategy: Docker restarts the bot, which logs in again.
function exit(reason: string): never {
    console.error(`lagoon::stopped > ${reason}`);
    process.exit(1);
}

function stopOnSignals(signaling: Signaling, covers?: CoverShare) {
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.once(signal, async () => {
            // Leaving while sharing would lock the screen share for everyone.
            await covers?.stop();
            signaling.close();
            process.exit(0);
        });
    }
}

main().catch((error) => exit(error.message));

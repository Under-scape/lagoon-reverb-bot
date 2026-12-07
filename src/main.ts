import { existsSync } from "node:fs";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isAdminToken, login, webSocketUrl } from "./api";
import { CHUNK_MS, playFile } from "./audio";
import { Config, readConfig } from "./config";
import { renderCard } from "./card";
import { CoverShare, PublishVideo } from "./cover-share";
import { listTracks, shuffled } from "./playlist";
import { createSender } from "./producer";
import { drawProgress, renderGlyphs } from "./progress";
import { Signaling } from "./signaling";
import { readTrackInfo } from "./track-info";

const CHUNKS_PER_SECOND = 1000 / CHUNK_MS;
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

    const covers = config.coverStream ? createCoverShare(jwt, signaling, auth.uuid, sender.publishVideo) : undefined;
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

/** Plays a track while showing its card, if the screen share is free. */
async function playTrack(track: string, volume: number, emit: (samples: Int16Array) => void, covers?: CoverShare) {
    const showProgress = covers && await shareCard(track, covers);
    let chunks = 0;
    try {
        await playFile(track, volume, (samples) => {
            emit(samples);
            // Counting what was sent keeps the progress in step with the sound.
            if (++chunks % CHUNKS_PER_SECOND === 0) { showProgress?.(chunks / CHUNKS_PER_SECOND); }
        });
    } finally {
        await covers?.stop();
    }
}

/** Returns the function updating the progress on the shared card. */
async function shareCard(track: string, covers: CoverShare) {
    try {
        const info = await readTrackInfo(track);
        const [card, glyphs] = await Promise.all([renderCard(track, info), renderGlyphs()]);
        const draw = (elapsed: number) => drawProgress(card, glyphs, elapsed, info.duration);
        await covers.start(draw(0));
        return (elapsed: number) => covers.update(draw(elapsed));
    } catch (error) {
        // The card is a bonus: the music plays without it.
        console.error("cover::error >", (error as Error).message);
        return undefined;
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

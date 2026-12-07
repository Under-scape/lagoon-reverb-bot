import { existsSync } from "node:fs";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { login, webSocketUrl } from "./api";
import { playFile } from "./audio";
import { Config, readConfig } from "./config";
import { listTracks, shuffled } from "./playlist";
import { publishAudio } from "./producer";
import { Signaling } from "./signaling";

// Pause before trying again when there is nothing to play, to avoid a busy loop.
const RETRY_DELAY_MS = 5_000;

async function main() {
    if (existsSync(".env")) { process.loadEnvFile(".env"); }
    const config = readConfig(process.env);

    const jwt = await login(config.url, config.id, config.password);
    const signaling = await Signaling.open(webSocketUrl(config.url), () => exit("The connection was closed."));
    stopOnSignals(signaling);

    const auth = await signaling.request("auth", { jwt });
    if (!auth.success) { throw new Error("The room refused the bot (is it full?)."); }
    console.log(`lagoon::connected > ${config.url}`);

    const emit = await publishAudio(signaling, () => exit("The WebRTC connection failed."));
    // The bot never listens, so it shows as deafened.
    signaling.send("sync_client_state", { is_muted: false, is_deafened: true });

    await playForever(config, emit);
}

async function playForever(config: Config, emit: (samples: Int16Array) => void) {
    while (true) {
        // Listed again on each round so that new files are picked up without a restart.
        const tracks = await listTracks(config.musicDir);
        let played = 0;
        for (const track of config.shuffle ? shuffled(tracks) : tracks) {
            console.log(`player::playing > ${basename(track)}`);
            try {
                await playFile(track, config.volume, emit);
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

// Exiting is the whole recovery strategy: Docker restarts the bot, which logs in again.
function exit(reason: string): never {
    console.error(`lagoon::stopped > ${reason}`);
    process.exit(1);
}

function stopOnSignals(signaling: Signaling) {
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
        process.once(signal, () => {
            signaling.close();
            process.exit(0);
        });
    }
}

main().catch((error) => exit(error.message));

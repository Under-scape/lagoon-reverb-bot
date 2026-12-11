import { existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { isAdminToken, login, webSocketUrl } from "./api";
import { CHUNK_MS, playFile } from "./audio";
import { listenToCommands, reply, sendEvent } from "./chat";
import { Config, readConfig } from "./config";
import { renderCard } from "./card";
import { CoverShare, PublishVideo } from "./cover-share";
import { Downloads, saveTrack } from "./download";
import { LANGUAGES } from "./i18n";
import { trackName } from "./library";
import { Player } from "./player";
import { listTracks } from "./playlist";
import { createSender } from "./producer";
import { drawProgress, renderGlyphs } from "./progress";
import { Signaling } from "./signaling";
import { SpectrumAnalyzer } from "./spectrum";
import { readTrackInfo, TrackInfo } from "./track-info";
import { playerState } from "./ui";

const CHUNKS_PER_SECOND = 1000 / CHUNK_MS;
// About 14 pictures per second of the spectrum are plenty for a background.
const CHUNKS_PER_SPECTRUM = 7;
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

    const player = new Player(config.volume, config.shuffle);
    const sendState = () => sendEvent(signaling, playerState(player));
    player.onChange = sendState;
    const downloads = new Downloads(join(tmpdir(), "lagoon-reverb-bot-links"));
    await downloads.clear();
    const messages = LANGUAGES[config.language];
    listenToCommands(signaling, {
        fetchLink: (link) => downloads.fetch(link),
        discard: (path) => downloads.discard(path),
        saveTrack: (path) => saveTrack(path, config.musicDir),
        player,
        messages,
        musicDir: config.musicDir,
        listTracks: () => listTracks(config.musicDir),
    });

    // Nothing changes until someone acts: without this, the interface would not know the bot is there.
    sendState();
    const announce = (title: string) => reply(signaling, [messages.trackStarted(title)]);
    const spectrum = (bands: number[]) => sendEvent(signaling, { event: "spectrum", bands });
    await playForever(config, player, emit, (track) => downloads.discard(track), announce, spectrum, covers);
}

function createCoverShare(jwt: string, signaling: Signaling, uuid: string, publishVideo: PublishVideo) {
    // The server lets an admin take over the screen share, which the bot must never do.
    if (isAdminToken(jwt)) {
        console.log("cover::disabled > the bot's account must not be an admin");
        return undefined;
    }
    return new CoverShare(signaling, uuid, publishVideo);
}

type Emit = (samples: Int16Array) => void;
type Announce = (title: string) => void;
type SendSpectrum = (bands: number[]) => void;

async function playForever({ musicDir, normalize }: Config, player: Player, emit: Emit, discard: (track: string) => Promise<void>, announce: Announce, sendSpectrum: SendSpectrum, covers?: CoverShare) {
    let failures = 0;
    while (true) {
        // The bot stays silent until an admin sends !start.
        await player.whenActive();
        // Listed again for each track so that new files are picked up without a restart.
        const tracks = await listTracks(musicDir);
        const track = player.next(tracks);
        if (!track) {
            console.log(`player::nothing to play in > ${musicDir}`);
            await covers?.stop();
            await sleep(RETRY_DELAY_MS);
            continue;
        }
        console.log(`player::playing > ${basename(track)}`);
        try {
            await playTrack(track, player, emit, normalize, announce, sendSpectrum, covers);
            failures = 0;
        } catch (error) {
            console.error(`player::error > ${basename(track)}:`, (error as Error).message);
            // Every file failing would otherwise make a busy loop.
            if (++failures >= tracks.length) { await sleep(RETRY_DELAY_MS); }
        }
        // Only downloaded tracks are deleted.
        await discard(track);
    }
}

/** Plays a track while showing its card, if the screen share is free. The share stays open after it. */
async function playTrack(track: string, player: Player, emit: Emit, normalize: boolean, announce: Announce, sendSpectrum: SendSpectrum, covers?: CoverShare) {
    // A file ffprobe cannot read still gets a name, and ffmpeg reports what is wrong with it.
    const info = await readTrackInfo(track).catch((): TrackInfo => ({ title: trackName(track), hasPicture: false }));
    const title = info.artist ? `${info.artist} – ${info.title}` : info.title;
    const signal = player.start(title, info.duration);
    announce(title);
    let chunks = 0;
    const analyzer = new SpectrumAnalyzer();
    try {
        const showProgress = covers && await shareCard(track, info, covers);
        await playFile(track, (samples) => {
            emit(samples);
            analyzer.push(samples);
            if (++chunks % CHUNKS_PER_SPECTRUM === 0) { sendSpectrum(analyzer.bands()); }
            // Counting what was sent keeps the progress in step with the sound.
            if (chunks % CHUNKS_PER_SECOND === 0) {
                player.progress(chunks / CHUNKS_PER_SECOND);
                showProgress?.(chunks / CHUNKS_PER_SECOND);
            }
        }, { signal, volume: () => player.volume, whenResumed: () => player.whenResumed() }, normalize);
    } finally {
        // A skip has already closed the track.
        if (!signal.aborted) { player.end(); }
    }
}

/** Returns the function updating the progress on the shared card. */
async function shareCard(track: string, info: TrackInfo, covers: CoverShare) {
    try {
        const [card, glyphs] = await Promise.all([renderCard(track, info), renderGlyphs()]);
        const draw = (elapsed: number) => drawProgress(card, glyphs, elapsed, info.duration);
        await covers.show(draw(0));
        return (elapsed: number) => covers.update(draw(elapsed));
    } catch (error) {
        // The card is a bonus: the music plays without it.
        console.error("cover::error >", (error as Error).message);
        // Better no card than the card of the previous track.
        await covers.stop();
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

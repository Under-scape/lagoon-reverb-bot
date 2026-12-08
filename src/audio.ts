import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { inputArgs } from "./ffmpeg-input";

export const SAMPLE_RATE = 48_000;
export const CHANNELS = 2;
// WebRTC audio sources take exactly 10 ms of audio at a time.
export const CHUNK_MS = 10;
export const FRAMES_PER_CHUNK = SAMPLE_RATE * CHUNK_MS / 1000;
export const CHUNK_BYTES = FRAMES_PER_CHUNK * CHANNELS * Int16Array.BYTES_PER_ELEMENT;

/** Regroups a PCM byte stream into 10 ms chunks, padding the last one with silence. */
export async function* toChunks(stream: AsyncIterable<Buffer>): AsyncGenerator<Int16Array> {
    let rest = Buffer.alloc(0);
    for await (const data of stream) {
        rest = Buffer.concat([rest, data]);
        while (rest.length >= CHUNK_BYTES) {
            yield toSamples(rest.subarray(0, CHUNK_BYTES));
            rest = rest.subarray(CHUNK_BYTES);
        }
    }
    if (rest.length > 0) { yield toSamples(rest); }
}

function toSamples(bytes: Buffer): Int16Array {
    // A copy, because the audio source requires a buffer of exactly one chunk.
    const samples = new Int16Array(CHUNK_BYTES / Int16Array.BYTES_PER_ELEMENT);
    new Uint8Array(samples.buffer).set(bytes);
    return samples;
}

/** What can change while a track plays. */
export type PlaybackControls = {
    signal?: AbortSignal;
    volume?: () => number;
    /** Pending while paused. */
    whenResumed?: () => Promise<void> | undefined;
};

/** Emits chunks at playback speed. Waiting on the consumer side also throttles ffmpeg. */
export async function pace(chunks: AsyncIterable<Int16Array>, emit: (samples: Int16Array) => void, controls: PlaybackControls = {}) {
    let due = performance.now();
    for await (const chunk of chunks) {
        const resumed = controls.whenResumed?.();
        if (resumed) {
            await resumed;
            // The time spent paused is not to be caught up.
            due = performance.now();
        }
        // Scheduled from the previous due time so that timer delays do not add up.
        const delay = due - performance.now();
        if (delay > 0) { await sleep(delay); }
        if (controls.signal?.aborted) { return; }
        emit(withVolume(chunk, controls.volume?.() ?? 1));
        due += CHUNK_MS;
    }
}

export function withVolume(samples: Int16Array, volume: number): Int16Array {
    if (volume === 1) { return samples; }
    return samples.map((sample) => Math.max(-32768, Math.min(32767, sample * volume)));
}

// Streaming broadcast level: tracks mastered very differently end up about as loud.
const LOUDNESS_FILTER = "loudnorm=I=-16:TP=-1.5:LRA=11";

/** The ffmpeg options turning a track into PCM on its standard output. */
export function decodeArgs(path: string, normalize: boolean): string[] {
    return [
        "-hide_banner", "-nostats", "-loglevel", "error",
        ...inputArgs(path),
        "-vn",
        ...(normalize ? ["-af", LOUDNESS_FILTER] : []),
        // Also brings back the rate, which loudnorm raises to work.
        "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", String(CHANNELS),
        "pipe:1",
    ];
}

export async function playFile(path: string, emit: (samples: Int16Array) => void, controls: PlaybackControls = {}, normalize = true) {
    const { signal } = controls;
    if (signal?.aborted) { return; }
    const ffmpeg = spawn("ffmpeg", decodeArgs(path, normalize), { stdio: ["ignore", "pipe", "inherit"], signal, killSignal: "SIGKILL" });

    const exit = new Promise<void>((resolve, reject) => {
        // A skipped track is not a failure, though it reports as one.
        ffmpeg.on("error", (error) => { if (!signal?.aborted) { reject(error); } });
        ffmpeg.on("close", (code) => code === 0 || signal?.aborted ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`)));
    });

    await Promise.all([pace(toChunks(ffmpeg.stdout), emit, controls), exit]);
}

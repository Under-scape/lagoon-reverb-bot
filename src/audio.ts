import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";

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

/** Emits chunks at playback speed. Waiting on the consumer side also throttles ffmpeg. */
export async function pace(chunks: AsyncIterable<Int16Array>, emit: (samples: Int16Array) => void) {
    const start = performance.now();
    let index = 0;
    for await (const chunk of chunks) {
        // Scheduled from the start time so that timer delays do not add up.
        const delay = start + index++ * CHUNK_MS - performance.now();
        if (delay > 0) { await sleep(delay); }
        emit(chunk);
    }
}

export async function playFile(path: string, volume: number, emit: (samples: Int16Array) => void) {
    const ffmpeg = spawn("ffmpeg", [
        "-hide_banner", "-nostats", "-loglevel", "error",
        "-i", path,
        "-vn",
        "-filter:a", `volume=${volume}`,
        "-f", "s16le", "-ar", String(SAMPLE_RATE), "-ac", String(CHANNELS),
        "pipe:1",
    ], { stdio: ["ignore", "pipe", "inherit"] });

    const exit = new Promise<void>((resolve, reject) => {
        ffmpeg.on("error", reject);
        ffmpeg.on("close", (code) => code === 0 ? resolve() : reject(new Error(`ffmpeg exited with code ${code}`)));
    });

    await Promise.all([pace(toChunks(ffmpeg.stdout), emit), exit]);
}

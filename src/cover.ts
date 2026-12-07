import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);

export const COVER_SIZE = 640;
// I420: a full-size luma plane followed by two quarter-size chroma planes.
export const COVER_BYTES = COVER_SIZE * COVER_SIZE * 3 / 2;

/** Returns the picture embedded in an audio file as one video frame, if there is one. */
export async function readCover(path: string): Promise<Uint8Array | undefined> {
    const fit = `scale=${COVER_SIZE}:${COVER_SIZE}:force_original_aspect_ratio=decrease,` +
        `pad=${COVER_SIZE}:${COVER_SIZE}:(ow-iw)/2:(oh-ih)/2`;
    try {
        const { stdout } = await run("ffmpeg", [
            "-hide_banner", "-loglevel", "error",
            "-i", path,
            "-map", "0:v:0", "-frames:v", "1",
            "-vf", fit,
            "-f", "rawvideo", "-pix_fmt", "yuv420p",
            "pipe:1",
        ], { encoding: "buffer", maxBuffer: COVER_BYTES * 2 });
        // A copy, because the video source requires a buffer of exactly one frame.
        return stdout.length === COVER_BYTES ? new Uint8Array(stdout) : undefined;
    } catch {
        // ffmpeg fails when there is no picture, which is not worth reporting.
        return undefined;
    }
}

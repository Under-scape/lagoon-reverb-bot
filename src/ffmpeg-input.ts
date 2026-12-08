import { extname } from "node:path";

export const DOWNLOAD_EXTENSION = ".download";

const MP3_EXTENSIONS = new Set([".mp3", DOWNLOAD_EXTENSION]);

/** The ffmpeg and ffprobe options opening a track. */
export function inputArgs(path: string): string[] {
    // MP3 files may come from links, even those of the library: forcing the format keeps ffmpeg
    // from reading one as a playlist pointing to other files or addresses.
    const format = MP3_EXTENSIONS.has(extname(path).toLowerCase()) ? ["-f", "mp3"] : [];
    return [...format, "-i", path];
}

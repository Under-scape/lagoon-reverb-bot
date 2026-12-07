export const DOWNLOAD_EXTENSION = ".download";

/** The ffmpeg and ffprobe options opening a track. */
export function inputArgs(path: string): string[] {
    // A downloaded file is untrusted: forcing the format keeps ffmpeg from reading it as a
    // playlist pointing to other files or addresses.
    const format = path.endsWith(DOWNLOAD_EXTENSION) ? ["-f", "mp3"] : [];
    return [...format, "-i", path];
}

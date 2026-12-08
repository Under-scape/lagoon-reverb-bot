import { extname } from "node:path";

// The ffmpeg format opening each kind of track the bot accepts.
const FORMATS: Record<string, string> = {
    ".mp3": "mp3",
    ".ogg": "ogg",
    ".opus": "ogg",
    ".webm": "matroska",
    ".m4a": "mov",
    ".aac": "aac",
    ".flac": "flac",
    ".wav": "wav",
};

export const AUDIO_EXTENSIONS: ReadonlySet<string> = new Set(Object.keys(FORMATS));

/** The ffmpeg and ffprobe options opening a track. */
export function inputArgs(path: string): string[] {
    // Files may come from links, even those of the library: forcing the format keeps ffmpeg from
    // reading one as a playlist, and only allowing files keeps it away from the network.
    const format = FORMATS[extname(path).toLowerCase()];
    if (!format) { throw new Error(`Unsupported file: ${path}`); }
    return ["-protocol_whitelist", "file", "-f", format, "-i", path];
}

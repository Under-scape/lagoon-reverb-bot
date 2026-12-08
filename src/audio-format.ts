import { open } from "node:fs/promises";

// Enough to reach the name of the codec in the first page of an Ogg file.
const HEADER_BYTES = 36;

/** The extension matching what a file starts with, whatever its link was called. */
export async function detectExtension(path: string): Promise<string | undefined> {
    const file = await open(path);
    try {
        const { buffer } = await file.read(Buffer.alloc(HEADER_BYTES), 0, HEADER_BYTES, 0);
        return extensionOf(buffer);
    } finally {
        await file.close();
    }
}

export function extensionOf(header: Buffer): string | undefined {
    const text = (start: number, end: number) => header.toString("latin1", start, end);
    if (text(0, 4) === "OggS") { return text(28, 36) === "OpusHead" ? ".opus" : ".ogg"; }
    if (text(0, 4) === "fLaC") { return ".flac"; }
    if (text(0, 4) === "RIFF" && text(8, 12) === "WAVE") { return ".wav"; }
    if (text(4, 8) === "ftyp") { return ".m4a"; }
    if (header.readUInt32BE(0) === 0x1a45dfa3) { return ".webm"; }
    if (text(0, 3) === "ID3") { return ".mp3"; }
    // Raw frames: AAC and MP3 start alike, and differ by their layer bits.
    if (header[0] !== 0xff) { return undefined; }
    if ((header[1]! & 0xf6) === 0xf0) { return ".aac"; }
    return (header[1]! & 0xe0) === 0xe0 ? ".mp3" : undefined;
}

import { readdir } from "node:fs/promises";
import { extname, join } from "node:path";

const AUDIO_EXTENSIONS = new Set([".mp3", ".ogg", ".opus", ".flac", ".wav", ".m4a", ".aac"]);

export async function listTracks(directory: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true, recursive: true });
    return entries
        .filter((entry) => entry.isFile() && AUDIO_EXTENSIONS.has(extname(entry.name).toLowerCase()))
        .map((entry) => join(entry.parentPath, entry.name))
        .sort();
}

export function shuffled<T>(items: T[], random: () => number = Math.random): T[] {
    const result = [...items];
    for (let i = result.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [result[i], result[j]] = [result[j]!, result[i]!];
    }
    return result;
}

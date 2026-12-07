import { basename, extname, relative } from "node:path";

export function trackName(path: string): string {
    return basename(path, extname(path));
}

/** Tracks whose path inside the library holds every word, ignoring case and accents. */
export function searchTracks(tracks: string[], directory: string, words: string): string[] {
    const wanted = normalize(words).split(" ").filter(Boolean);
    if (wanted.length === 0) { return []; }
    return tracks.filter((track) => {
        const name = normalize(relative(directory, track));
        return wanted.every((word) => name.includes(word));
    });
}

function normalize(text: string): string {
    return text.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().trim().replace(/\s+/g, " ");
}

import { execFile } from "node:child_process";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import type { TrackInfo } from "./track-info";

const run = promisify(execFile);

export const CARD_WIDTH = 1280;
export const CARD_HEIGHT = 720;
// I420: a full-size luma plane followed by two quarter-size chroma planes.
export const CARD_BYTES = CARD_WIDTH * CARD_HEIGHT * 3 / 2;

const BACKGROUND = "0x0f172a";
const PANEL = "0x1e293b";
const ART_SIZE = 480;
const ART_X = 80;
const ART_Y = 120;
export const TEXT_X = 620;
export const TEXT_WIDTH = 580;

type Line = { text: string; size: number; bold: boolean; color: string };

/** Draws the picture of a track: its cover or a placeholder, next to what is known about it. */
export async function renderCard(path: string, info: TrackInfo): Promise<Uint8Array> {
    const directory = await mkdtemp(join(tmpdir(), "card-"));
    try {
        const texts = await drawTexts(directory, toLines(info));
        const { stdout } = await run("ffmpeg", [
            "-hide_banner", "-loglevel", "error",
            "-f", "lavfi", "-i", `color=${BACKGROUND}:size=${CARD_WIDTH}x${CARD_HEIGHT}`,
            ...(info.hasPicture ? ["-i", path] : []),
            "-filter_complex",
            `${artFilter(info.hasPicture)}[art];[0:v][art]overlay=${ART_X}:${ART_Y}${texts}[card]`,
            "-map", "[card]", "-frames:v", "1",
            "-f", "rawvideo", "-pix_fmt", "yuv420p",
            "pipe:1",
        ], { encoding: "buffer", maxBuffer: CARD_BYTES * 2 });
        if (stdout.length !== CARD_BYTES) { throw new Error("Unexpected size of the card."); }
        return new Uint8Array(stdout);
    } finally {
        await rm(directory, { recursive: true, force: true });
    }
}

function artFilter(hasPicture: boolean): string {
    if (hasPicture) {
        return `[1:v:0]scale=${ART_SIZE}:${ART_SIZE}:force_original_aspect_ratio=decrease,` +
            `pad=${ART_SIZE}:${ART_SIZE}:(ow-iw)/2:(oh-ih)/2:color=${PANEL}`;
    }
    return `color=${PANEL}:size=${ART_SIZE}x${ART_SIZE},` +
        "drawtext=font=Sans:text=♫:fontsize=240:fontcolor=0x64748b:x=(w-tw)/2:y=(h-th)/2";
}

// The font option of ffmpeg ignores the style, so the file is looked up here.
async function findFont(pattern: string): Promise<string> {
    const { stdout } = await run("fc-match", ["--format=%{file}", pattern]);
    return stdout;
}

// Text goes through files, so that nothing in a tag can be read as part of the filter.
async function drawTexts(directory: string, lines: Line[]): Promise<string> {
    let y = ART_Y + 20;
    let filters = "";
    for (const [index, line] of lines.entries()) {
        const file = join(directory, `${index}.txt`);
        await writeFile(file, line.text);
        const font = await findFont(line.bold ? "Sans:style=Bold" : "Sans");
        filters += `,drawtext=fontfile='${font}':textfile=${file}:expansion=none:` +
            `fontsize=${line.size}:fontcolor=${line.color}:x=${TEXT_X}:y=${y}`;
        y += Math.round(line.size * 1.5);
    }
    return filters;
}

export function toLines({ title, artist, album }: TrackInfo): Line[] {
    const lines = (text: string | undefined, width: number, maxLines: number, style: Omit<Line, "text">) =>
        wrapText(text ?? "", width, maxLines).map((line) => ({ ...style, text: line }));

    // Widths are in characters, estimated from the font size to fit TEXT_WIDTH.
    return [
        ...lines(title, 20, 3, { size: 44, bold: true, color: "white" }),
        ...lines(artist, 28, 2, { size: 34, bold: false, color: "0xcbd5e1" }),
        ...lines(album, 36, 1, { size: 26, bold: false, color: "0x94a3b8" }),
    ];
}

/** Wraps on spaces, cutting long words, and marks what does not fit with an ellipsis. */
export function wrapText(text: string, width: number, maxLines: number): string[] {
    const lines: string[] = [];
    let rest = text.replace(/\s+/g, " ").trim();
    while (rest && lines.length < maxLines) {
        const space = rest.lastIndexOf(" ", width);
        const end = rest.length <= width ? rest.length : space > 0 ? space : width;
        lines.push(rest.slice(0, end));
        rest = rest.slice(end).trim();
    }
    if (rest) { lines[lines.length - 1] = `${lines.at(-1)!.slice(0, width - 1)}…`; }
    return lines;
}

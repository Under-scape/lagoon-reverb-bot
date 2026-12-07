import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { CARD_HEIGHT, CARD_WIDTH, TEXT_WIDTH, TEXT_X } from "./card";
import { SORA_REGULAR } from "./fonts";

const run = promisify(execFile);

const CHARACTERS = "0123456789:";
export const GLYPH_WIDTH = 20;
export const GLYPH_HEIGHT = 36;
// The colon only takes the middle of its cell, to sit close to the digits.
const COLON_WIDTH = 10;
export const GLYPHS_BYTES = CHARACTERS.length * GLYPH_WIDTH * GLYPH_HEIGHT;

const BAR_Y = 540;
const BAR_HEIGHT = 8;
const TIME_Y = 564;
// YUV values of the bar.
const TRACK_COLOR = [70, 140, 118] as const;
const FILL_COLOR = [180, 150, 70] as const;
const TEXT_LUMA = 220;

/**
 * Draws the digits once, so that updating the time does not need ffmpeg.
 * Returns one gray strip holding every character in cells of equal width.
 */
export async function renderGlyphs(): Promise<Uint8Array> {
    const filters = [...CHARACTERS].map((character, index) =>
        `drawtext=fontfile='${SORA_REGULAR}':text='${character === ":" ? "\\:" : character}':fontsize=28:fontcolor=white:` +
        `x=${index * GLYPH_WIDTH}+(${GLYPH_WIDTH}-tw)/2:y=26-max_glyph_a:expansion=none`);
    const { stdout } = await run("ffmpeg", [
        "-hide_banner", "-loglevel", "error",
        "-f", "lavfi", "-i", `color=black:size=${CHARACTERS.length * GLYPH_WIDTH}x${GLYPH_HEIGHT}`,
        "-vf", `format=gray,${filters.join(",")}`,
        "-frames:v", "1", "-f", "rawvideo", "-pix_fmt", "gray",
        "pipe:1",
    ], { encoding: "buffer" });
    return new Uint8Array(stdout);
}

export function formatTime(seconds: number): string {
    const total = Math.max(0, Math.floor(seconds));
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

/** Returns a copy of the card showing how far the track is. */
export function drawProgress(card: Uint8Array, glyphs: Uint8Array, elapsed: number, duration?: number): Uint8Array {
    const frame = new Uint8Array(card);
    const ratio = duration ? Math.min(elapsed / duration, 1) : 0;
    drawBar(frame, TEXT_WIDTH, TRACK_COLOR);
    // Chroma is shared by pairs of pixels, hence the even width.
    drawBar(frame, Math.round(TEXT_WIDTH * ratio / 2) * 2, FILL_COLOR);
    drawText(frame, glyphs, formatTime(duration ? Math.min(elapsed, duration) : elapsed), TEXT_X);
    if (duration) {
        const total = formatTime(duration);
        drawText(frame, glyphs, total, TEXT_X + TEXT_WIDTH - textWidth(total));
    }
    return frame;
}

function drawBar(frame: Uint8Array, width: number, [y, u, v]: readonly [number, number, number]) {
    const lumaSize = CARD_WIDTH * CARD_HEIGHT;
    for (let row = BAR_Y; row < BAR_Y + BAR_HEIGHT; row++) {
        const start = row * CARD_WIDTH + TEXT_X;
        frame.fill(y, start, start + width);
    }
    for (let row = BAR_Y / 2; row < (BAR_Y + BAR_HEIGHT) / 2; row++) {
        const start = lumaSize + row * (CARD_WIDTH / 2) + TEXT_X / 2;
        frame.fill(u, start, start + width / 2);
        frame.fill(v, start + lumaSize / 4, start + lumaSize / 4 + width / 2);
    }
}

function advance(character: string): number {
    return character === ":" ? COLON_WIDTH : GLYPH_WIDTH;
}

function textWidth(text: string): number {
    return [...text].reduce((width, character) => width + advance(character), 0);
}

function drawText(frame: Uint8Array, glyphs: Uint8Array, text: string, x: number) {
    const stripWidth = CHARACTERS.length * GLYPH_WIDTH;
    for (const character of text) {
        const width = advance(character);
        const glyphX = CHARACTERS.indexOf(character) * GLYPH_WIDTH + (GLYPH_WIDTH - width) / 2;
        for (let row = 0; row < GLYPH_HEIGHT; row++) {
            for (let column = 0; column < width; column++) {
                const alpha = glyphs[row * stripWidth + glyphX + column]! / 255;
                const pixel = (TIME_Y + row) * CARD_WIDTH + x + column;
                frame[pixel] = frame[pixel]! + alpha * (TEXT_LUMA - frame[pixel]!);
            }
        }
        x += width;
    }
}

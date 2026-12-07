import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { CARD_BYTES, renderCard, wrapText } from "../src/card";
import { GLYPHS_BYTES, renderGlyphs } from "../src/progress";
import { readTrackInfo } from "../src/track-info";

const skip = spawnSync("ffmpeg", ["-version"]).error ? "ffmpeg is not installed" : false;
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-loglevel", "error", ...args]);

test("wraps text and cuts what does not fit", () => {
    assert.deepEqual(wrapText("one two  three", 7, 3), ["one two", "three"]);
    assert.deepEqual(wrapText("abcdefghij", 4, 3), ["abcd", "efgh", "ij"]);
    assert.deepEqual(wrapText("one two three four", 7, 2), ["one two", "three…"]);
    assert.deepEqual(wrapText("", 7, 2), []);
});

test("draws a card with or without an embedded picture", { skip }, async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "card-test-"));
    t.after(() => rmSync(directory, { recursive: true }));
    const [plain, picture, covered] = ["plain.mp3", "picture.png", "covered.mp3"].map((name) => join(directory, name));
    ffmpeg("-f", "lavfi", "-i", "sine=duration=1", "-metadata", "title=It's 100%: a,b;[c]", plain!);
    ffmpeg("-f", "lavfi", "-i", "color=red:size=300x200", "-frames:v", "1", picture!);
    ffmpeg("-i", plain!, "-i", picture!, "-map", "0", "-map", "1", "-c", "copy", "-disposition:v", "attached_pic", covered!);

    const cards = [];
    for (const track of [plain!, covered!]) { cards.push(await renderCard(track, await readTrackInfo(track))); }

    assert.ok(cards.every((card) => card.length === CARD_BYTES));
    assert.notDeepEqual(cards[0], cards[1]);
});

test("draws the glyphs of the time", { skip }, async () => {
    const glyphs = await renderGlyphs();

    assert.equal(glyphs.length, GLYPHS_BYTES);
    assert.ok(glyphs.some((value) => value > 200));
});

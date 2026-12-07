import { test } from "node:test";
import assert from "node:assert/strict";
import { CARD_BYTES, CARD_WIDTH, TEXT_WIDTH, TEXT_X } from "../src/card";
import { drawProgress, formatTime, GLYPHS_BYTES } from "../src/progress";

test("formats a time", () => {
    assert.equal(formatTime(0), "0:00");
    assert.equal(formatTime(65.9), "1:05");
    assert.equal(formatTime(3600), "60:00");
});

test("fills the bar with the progress, without changing the card", () => {
    const card = new Uint8Array(CARD_BYTES);
    const glyphs = new Uint8Array(GLYPHS_BYTES);
    const frame = drawProgress(card, glyphs, 30, 60);
    const bar = (x: number) => frame[540 * CARD_WIDTH + TEXT_X + x];

    assert.notEqual(bar(0), bar(TEXT_WIDTH - 1));
    assert.equal(bar(0), bar(TEXT_WIDTH / 2 - 1));
    assert.equal(bar(TEXT_WIDTH / 2), bar(TEXT_WIDTH - 1));
    assert.ok(card.every((value) => value === 0));
});

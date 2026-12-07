import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fontFor } from "../src/fonts";

const skip = spawnSync("fc-match", ["--version"]).error ? "fontconfig is not installed" : false;

test("writes Latin text with Sora", async () => {
    const font = await fontFor("Käärijä – bbno$ (feat.) …", true);

    assert.match(font, /Sora-Bold\.ttf$/);
    assert.ok(existsSync(font));
});

test("falls back to a system font for other alphabets", { skip }, async () => {
    assert.doesNotMatch(await fontFor("Привет", false), /Sora/);
});

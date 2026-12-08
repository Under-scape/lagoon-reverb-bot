import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { detectExtension, extensionOf } from "../src/audio-format";
import { AUDIO_EXTENSIONS } from "../src/ffmpeg-input";
import { readTrackInfo } from "../src/track-info";

const skip = spawnSync("ffmpeg", ["-version"]).error ? "ffmpeg is not installed" : false;

test("recognizes nothing in other files", () => {
    for (const content of ["#EXTM3U", "<!DOCTYPE html>", ""]) {
        const header = Buffer.alloc(36);
        header.write(content);
        assert.equal(extensionOf(header), undefined, content);
    }
});

test("recognizes and opens every supported format", { skip }, async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "formats-"));
    t.after(() => rm(directory, { recursive: true }));

    for (const extension of AUDIO_EXTENSIONS) {
        const path = join(directory, `tone${extension}`);
        execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "sine=duration=1", "-ar", "48000", path]);

        assert.equal(await detectExtension(path), extension);
        // Raw AAC has no reliable duration, only an estimate.
        assert.ok((await readTrackInfo(path)).duration, extension);
    }
});

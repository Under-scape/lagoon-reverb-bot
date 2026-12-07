import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { COVER_BYTES, readCover } from "../src/cover";

const skip = spawnSync("ffmpeg", ["-version"]).error ? "ffmpeg is not installed" : false;
const ffmpeg = (...args: string[]) => execFileSync("ffmpeg", ["-loglevel", "error", ...args]);

test("reads the embedded picture of a track, if any", { skip }, async (t) => {
    const directory = mkdtempSync(join(tmpdir(), "cover-"));
    t.after(() => rmSync(directory, { recursive: true }));
    const [plain, picture, covered] = ["plain.mp3", "picture.png", "covered.mp3"].map((name) => join(directory, name));
    ffmpeg("-f", "lavfi", "-i", "sine=duration=1", plain!);
    ffmpeg("-f", "lavfi", "-i", "color=red:size=300x200", "-frames:v", "1", picture!);
    ffmpeg("-i", plain!, "-i", picture!, "-map", "0", "-map", "1", "-c", "copy", "-disposition:v", "attached_pic", covered!);

    assert.equal((await readCover(covered!))?.length, COVER_BYTES);
    assert.equal(await readCover(plain!), undefined);
});

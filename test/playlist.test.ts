import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { listTracks, shuffled } from "../src/playlist";

test("lists audio files, including in subfolders", async (t) => {
    const directory = await mkdtemp(join(tmpdir(), "playlist-"));
    t.after(() => rm(directory, { recursive: true }));
    await mkdir(join(directory, "album"));
    for (const file of ["b.MP3", "cover.png", "album/a.flac"]) { await writeFile(join(directory, file), ""); }

    assert.deepEqual(await listTracks(directory), [join(directory, "album/a.flac"), join(directory, "b.MP3")]);
});

test("shuffles a copy without losing items", () => {
    const items = [1, 2, 3, 4];
    const result = shuffled(items, () => 0);

    assert.deepEqual(items, [1, 2, 3, 4]);
    assert.deepEqual([...result].sort(), items);
    assert.notDeepEqual(result, items);
});

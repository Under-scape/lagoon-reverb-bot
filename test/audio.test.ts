import { test } from "node:test";
import assert from "node:assert/strict";
import { CHUNK_BYTES, decodeArgs, pace, toChunks, withVolume } from "../src/audio";

async function* from<T>(...items: T[]) { yield* items; }

test("regroups PCM into fixed chunks and pads the last one", async () => {
    const data = Buffer.alloc(CHUNK_BYTES + 100, 1);
    const chunks = await Array.fromAsync(toChunks(from(data.subarray(0, 7), data.subarray(7))));

    assert.equal(chunks.length, 2);
    assert.ok(chunks.every((chunk) => chunk.buffer.byteLength === CHUNK_BYTES));
    assert.equal(chunks[1]![0], 0x0101);
    assert.equal(chunks[1]![50], 0);
});

test("emits chunks at playback speed", async () => {
    const chunk = new Int16Array(1);
    let emitted = 0;
    const start = performance.now();

    await pace(from(chunk, chunk, chunk, chunk, chunk, chunk), () => { emitted++; });

    assert.equal(emitted, 6);
    assert.ok(performance.now() - start >= 45);
});

test("applies the volume without overflowing", () => {
    assert.deepEqual([...withVolume(Int16Array.of(1000, -1000, 30000), 2)], [2000, -2000, 32767]);
});

test("holds while paused and stops when skipped", async () => {
    const controller = new AbortController();
    const pause = Promise.withResolvers<void>();
    let paused: Promise<void> | undefined = pause.promise;
    let emitted = 0;
    const done = pace(from(...Array.from({ length: 5 }, () => new Int16Array(1))), () => {
        if (++emitted === 2) { controller.abort(); }
    }, { signal: controller.signal, whenResumed: () => paused });

    await new Promise((resolve) => setTimeout(resolve, 40));
    assert.equal(emitted, 0);
    paused = undefined;
    pause.resolve();
    await done;

    assert.equal(emitted, 2);
});

test("normalizes the loudness only when asked to", () => {
    assert.ok(decodeArgs("song.mp3", true).join(" ").includes("-af loudnorm="));
    assert.ok(!decodeArgs("song.mp3", false).includes("-af"));
});

test("still forces the format of downloaded files", () => {
    assert.ok(decodeArgs("song.download", true).join(" ").includes("-f mp3 -i song.download"));
});

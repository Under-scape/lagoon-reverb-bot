import { test } from "node:test";
import assert from "node:assert/strict";
import { CHUNK_BYTES, pace, toChunks } from "../src/audio";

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

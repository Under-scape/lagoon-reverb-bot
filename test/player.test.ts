import { test } from "node:test";
import assert from "node:assert/strict";
import { MAX_QUEUE, Player } from "../src/player";

test("plays requested tracks first, then goes on with the library", () => {
    const player = new Player(1, false);
    const library = ["a", "b", "c"];

    assert.equal(player.next(library), "a");
    player.enqueue("c");
    assert.deepEqual([1, 2, 3, 4].map(() => player.next(library)), ["c", "b", "c", "a"]);
});

test("leaves out removed files and copes with an empty library", () => {
    const player = new Player(1, false);
    player.next(["a", "b"]);

    assert.equal(player.next(["c"]), "c");
    assert.equal(player.next([]), undefined);
});

test("limits the queue", () => {
    const player = new Player(1, false);
    for (let i = 0; i < MAX_QUEUE; i++) { player.enqueue("a"); }

    assert.equal(player.enqueue("a"), undefined);
});

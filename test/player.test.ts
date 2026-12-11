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

test("waits for the start, which only happens once", async () => {
    const player = new Player(1, false);
    let released = false;
    const waiting = player.whenActive().then(() => { released = true; });

    await Promise.resolve();
    assert.equal(released, false);
    assert.equal(player.activate(), true);
    await waiting;
    assert.equal(player.activate(), false);
    assert.equal(player.isActive, true);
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

test("removes or moves a queued track by position, nothing out of range", () => {
    const player = new Player(1, false);
    ["a", "b", "c"].forEach((track) => player.enqueue(track));

    assert.equal(player.remove(0), undefined);
    assert.equal(player.remove(-1), undefined);
    assert.equal(player.remove(4), undefined);
    assert.equal(player.remove(1.5), undefined);
    assert.equal(player.promote(3), "c");
    assert.equal(player.remove(2), "a");
    assert.deepEqual(player.queue, ["c", "b"]);
});

test("counts each voter once, half of the listeners being enough, and forgets them after the track", () => {
    const player = new Player(1, false);
    player.start("Cha");

    assert.deepEqual(player.voteSkip("ana", 5), { votes: 1, needed: 3 });
    assert.deepEqual(player.voteSkip("ana", 5), { votes: 1, needed: 3 });
    assert.deepEqual(player.voteSkip("bob", 1), { votes: 2, needed: 1 });
    player.end();
    player.start("Next");
    assert.equal(player.skipVotes, 0);
});

test("tells about a change once, whatever the number of steps", async () => {
    const player = new Player(1, false);
    let notifications = 0;
    player.onChange = () => { notifications++; };

    player.start("Cha");
    player.skip();
    player.volume = 0.5;
    await Promise.resolve();
    assert.equal(notifications, 1);

    // Resuming a track that is not paused changes nothing.
    player.resume();
    await Promise.resolve();
    assert.equal(notifications, 1);
});

test("goes back to the previous track, which plays next while the current one is skipped", () => {
    const player = new Player(1, false);
    const library = ["a", "b", "c"];
    assert.equal(player.previousTrack, undefined);

    player.next(library);
    player.start("A");
    player.end();
    player.next(library);
    const signal = player.start("B");
    assert.equal(player.previousTrack, "a");

    assert.equal(player.playPrevious(), "a");
    assert.equal(signal.aborted, true);
    assert.equal(player.next(library), "a");
    player.start("A");
    // The history is back to what it was before B, then A again.
    assert.equal(player.previousTrack, undefined);
    player.end();
    assert.equal(player.next(library), "c");
});

test("goes back to the last track played when nothing is playing", () => {
    const player = new Player(1, false);
    player.next(["a"]);
    player.start("A");
    player.end();

    assert.equal(player.previousTrack, "a");
    assert.equal(player.playPrevious(), "a");
    assert.deepEqual(player.queue, ["a"]);
});

test("tells which track is loading between its choice and its start", async () => {
    const player = new Player(1, false);
    let notifications = 0;
    player.onChange = () => { notifications++; };

    assert.equal(player.loadingTrack, undefined);
    player.next(["a"]);
    await Promise.resolve();
    assert.equal(player.loadingTrack, "a");
    assert.equal(notifications, 1);

    player.start("A");
    assert.equal(player.loadingTrack, undefined);
});

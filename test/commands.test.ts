import { test } from "node:test";
import assert from "node:assert/strict";
import { CommandContext, parseCommand, runCommand } from "../src/commands";
import { DownloadError } from "../src/download";
import { LANGUAGES } from "../src/i18n";
import { Player } from "../src/player";

const tracks = ["music/Joost - Luchtballon.mp3", "music/Joost - Wachtmuziek.mp3", "music/album/Käärijä - Cha.mp3"];

function setup() {
    const context: CommandContext = {
        player: new Player(0.4, false),
        messages: LANGUAGES.en,
        musicDir: "music",
        listTracks: async () => tracks,
        fetchLink: async (link) => {
            if (link.includes("page")) { throw new DownloadError("notMp3"); }
            return "/tmp/links/id/song.download";
        },
        discard: async () => {},
        linksForAll: false,
    };
    const run = (content: string, isAdmin = false) => runCommand(parseCommand(content)!, isAdmin, context);
    return { player: context.player, context, run };
}

test("recognizes commands only", () => {
    assert.deepEqual(parseCommand("  !PLAY joost  balloon "), { name: "play", argument: "joost  balloon" });
    assert.equal(parseCommand("hello !skip"), undefined);
    assert.equal(parseCommand("!"), undefined);
});

test("queues the first track matching every word, ignoring accents", async () => {
    const { player, run } = setup();

    assert.deepEqual(await run("!play kaarija"), ["Queued #1: Käärijä - Cha"]);
    assert.deepEqual(await run("!play joost"), ["Queued #2: Joost - Luchtballon", "1 other(s) match, add words to be precise."]);
    assert.deepEqual(await run("!play ../../etc/passwd"), ["No track matches."]);
    assert.deepEqual(player.queue, [tracks[2], tracks[0]]);
});

test("describes, pauses, resumes and skips the current track", async () => {
    const { player, run } = setup();
    assert.deepEqual(await run("!skip"), ["Nothing is playing."]);
    const signal = player.start("Song", 125);
    player.progress(65);

    assert.deepEqual(await run("!np"), ["Now playing: Song (1:05 / 2:05)"]);
    assert.deepEqual(await run("!pause"), ["Paused."]);
    assert.deepEqual(await run("!pause"), ["Already paused."]);
    assert.deepEqual(await run("!resume"), ["Resumed."]);
    await run("!pause");
    assert.deepEqual(await run("!skip"), ["Skipped: Song"]);
    assert.ok(signal.aborted);
    assert.equal(player.paused, false);
});

test("lets only admins change the volume, within range", async () => {
    const { player, run } = setup();

    assert.deepEqual(await run("!volume 80"), ["Only admins can do that."]);
    for (const value of ["101", "-1", "1e1", "loud"]) {
        assert.deepEqual(await run(`!volume ${value}`, true), ["The volume goes from 0 to 100."]);
    }
    assert.equal(player.volume, 0.4);
    assert.deepEqual(await run("!volume 80", true), ["Volume: 80%"]);
    assert.deepEqual(await run("!volume"), ["Volume: 80%"]);
});

test("queues links, for admins unless opened to all", async () => {
    const { player, context, run } = setup();

    assert.deepEqual(await run("!url https://example.com/song.mp3"), ["Only admins can do that."]);
    assert.deepEqual(await run("!url", true), ["Add a link, e.g. !url https://example.com/song.mp3"]);
    assert.deepEqual(await run("!url https://example.com/page", true), ["The link does not lead to an MP3 file."]);
    context.linksForAll = true;
    assert.deepEqual(await run("!url https://example.com/song.mp3"), ["Queued #1: song"]);
    assert.equal(player.queue.length, 1);
});

test("pages through the queue", async () => {
    const { player, run } = setup();
    assert.deepEqual(await run("!queue"), ["Nothing queued."]);
    for (let i = 1; i <= 7; i++) { player.enqueue(`music/${i}.mp3`); }

    assert.deepEqual(await run("!queue"), ["Queue (1/2):", "1. 1", "2. 2", "3. 3", "4. 4", "5. 5"]);
    assert.deepEqual(await run("!queue 2"), ["Queue (2/2):", "6. 6", "7. 7"]);
    for (const page of ["0", "3", "-1", "1e0", "two"]) {
        assert.deepEqual(await run(`!queue ${page}`), ["Pages go from 1 to 2."]);
    }
});

test("lists what comes next without page numbers when it fits", async () => {
    const { player, run } = setup();
    player.next(tracks);

    assert.deepEqual(await run("!queue"), ["Up next:", "1. Joost - Wachtmuziek", "2. Käärijä - Cha"]);
});

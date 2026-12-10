import { test } from "node:test";
import assert from "node:assert/strict";
import { CommandContext, parsePluginCommand, runCommand } from "../src/commands";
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
            if (link.includes("page")) { throw new DownloadError("unsupportedFormat"); }
            return "/tmp/links/id/song.mp3";
        },
        discard: async () => {},
        saveTrack: async () => "music/song.mp3",
    };
    const run = (content: string, isAdmin = false) => runCommand({ name: content.slice(1).split(" ")[0]!, argument: content.split(" ").slice(1).join(" ") }, isAdmin, context);
    return { player: context.player, context, run };
}

test("reads the command events of the plugin only", () => {
    const event = { event: "command", name: "PLAY", argument: " joost ", author_name: "Ana", author_is_admin: true };

    assert.deepEqual(parsePluginCommand(event), { name: "play", argument: "joost", authorName: "Ana", isAdmin: true });
    // Anything but an explicit true is not an admin.
    assert.equal(parsePluginCommand({ ...event, author_is_admin: "true" })!.isAdmin, false);
    assert.equal(parsePluginCommand({ ...event, event: "other" }), undefined);
    assert.equal(parsePluginCommand({ ...event, name: 3 }), undefined);
    assert.equal(parsePluginCommand("!skip"), undefined);
    assert.equal(parsePluginCommand(null), undefined);
});

test("starts the music for admins only, once", async () => {
    const { player, run } = setup();

    assert.equal(player.isActive, false);
    assert.deepEqual(await run("!start"), ["Only admins can do that."]);
    assert.equal(player.isActive, false);
    assert.deepEqual(await run("!start", true), ["Music started."]);
    assert.deepEqual(await run("!start", true), ["The music is already started."]);
    assert.equal(player.isActive, true);
});

test("ignores commands it does not know", async () => {
    const { run } = setup();

    assert.deepEqual(await run("!count", true), []);
});

test("queues the first track matching every word, ignoring accents", async () => {
    const { player, run } = setup();

    assert.deepEqual(await run("!play kaarija", true), ["Queued #1: Käärijä - Cha"]);
    assert.deepEqual(await run("!play joost", true), ["Queued #2: Joost - Luchtballon", "1 other(s) match, add words to be precise."]);
    assert.deepEqual(await run("!play ../../etc/passwd", true), ["No track matches."]);
    assert.deepEqual(player.queue, [tracks[2], tracks[0]]);
});

test("describes, pauses, resumes and skips the current track", async () => {
    const { player, run } = setup();
    assert.deepEqual(await run("!skip", true), ["Nothing is playing."]);
    const signal = player.start("Song", 125);
    player.progress(65);

    assert.deepEqual(await run("!np"), ["Now playing: Song (1:05 / 2:05)"]);
    assert.deepEqual(await run("!pause", true), ["Paused."]);
    assert.deepEqual(await run("!pause", true), ["Already paused."]);
    assert.deepEqual(await run("!resume", true), ["Resumed."]);
    await run("!pause", true);
    assert.deepEqual(await run("!skip", true), ["Skipped: Song"]);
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

test("keeps every command acting on the bot for admins", async () => {
    const { player, run } = setup();
    const signal = player.start("Song");

    for (const command of ["!skip", "!pause", "!resume", "!play joost", "!url https://x.org/a.mp3", "!download https://x.org/a.mp3", "!volume 80"]) {
        assert.deepEqual(await run(command), ["Only admins can do that."], command);
    }

    assert.equal(signal.aborted, false);
    assert.equal(player.paused, false);
    assert.equal(player.volume, 0.4);
    assert.deepEqual(player.queue, []);
});

test("shows the admin commands to admins only", async () => {
    const { run } = setup();

    assert.doesNotMatch((await run("!help")).join("\n"), /!(skip|pause|play|url|download|volume <)/);
    assert.match((await run("!help", true)).join("\n"), /!download/);
});

test("queues links", async () => {
    const { player, run } = setup();

    assert.deepEqual(await run("!url", true), ["Add a link, e.g. !url https://example.com/song.mp3"]);
    assert.deepEqual(await run("!url https://example.com/page", true), ["The link does not lead to a supported audio file."]);
    assert.deepEqual(await run("!url https://example.com/song.mp3", true), ["Queued #1: song"]);
    assert.equal(player.queue.length, 1);
});

test("saves links into the library, then discards the temporary file", async () => {
    const { player, context, run } = setup();
    const discarded: string[] = [];
    context.discard = async (path) => { discarded.push(path); };

    assert.deepEqual(await run("!download", true), ["Add a link, e.g. !download https://example.com/song.mp3"]);
    assert.deepEqual(await run("!download https://example.com/song.mp3", true), ["Saved to the library: song"]);
    context.saveTrack = async () => { throw new DownloadError("alreadyExists"); };
    assert.deepEqual(await run("!download https://example.com/song.mp3", true), ["A track with this name already exists."]);

    assert.equal(discarded.length, 2);
    assert.deepEqual(player.queue, []);
});

const numberedLines = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, index) => `${from + index}. ${from + index}`);

test("pages through the queue", async () => {
    const { player, run } = setup();
    assert.deepEqual(await run("!queue"), ["Nothing queued."]);
    for (let i = 1; i <= 12; i++) { player.enqueue(`music/${i}.mp3`); }

    assert.deepEqual(await run("!queue"), ["Queue (1/2):", ...numberedLines(1, 10)]);
    assert.deepEqual(await run("!queue 2"), ["Queue (2/2):", "11. 11", "12. 12"]);
    for (const page of ["0", "3", "-1", "1e0", "two"]) {
        assert.deepEqual(await run(`!queue ${page}`), ["Pages go from 1 to 2."]);
    }
});

test("lists what comes next without page numbers when it fits", async () => {
    const { player, run } = setup();
    player.next(tracks);

    assert.deepEqual(await run("!queue"), ["Up next:", "1. Joost - Wachtmuziek", "2. Käärijä - Cha"]);
});

test("pages through the whole library", async () => {
    const { context, run } = setup();
    context.listTracks = async () => Array.from({ length: 12 }, (_, index) => `music/${index + 1}.mp3`);

    assert.deepEqual(await run("!list"), ["Library (1/2):", ...numberedLines(1, 10)]);
    assert.deepEqual(await run("!list 2"), ["Library (2/2):", "11. 11", "12. 12"]);
    assert.deepEqual(await run("!list 3"), ["Pages go from 1 to 2."]);
    context.listTracks = async () => [];
    assert.deepEqual(await run("!list"), ["The library is empty."]);
});

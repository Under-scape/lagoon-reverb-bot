import { test } from "node:test";
import assert from "node:assert/strict";
import { listenToCommands, PLUGIN_NAME, reply } from "../src/chat";
import { LANGUAGES } from "../src/i18n";
import { Player } from "../src/player";
import { playerState } from "../src/ui";
import type { Signaling } from "../src/signaling";

test("answers the commands of the plugin only", async () => {
    let listener: (event: object) => Promise<void> = async () => {};
    const sent: object[] = [];
    const signaling = {
        on: (_kind: string, callback: typeof listener) => { listener = callback; },
        send: (kind: string, data: object) => { sent.push({ kind, data }); },
    } as unknown as Signaling;
    listenToCommands(signaling, { player: new Player(1, false), messages: LANGUAGES.fr, musicDir: "music", listTracks: async () => [], fetchLink: async () => "", discard: async () => {}, saveTrack: async () => "" });
    const content = { event: "command", name: "np", argument: "", author_name: "Ana", author_is_admin: false };

    // Another plugin cannot drive the bot, and a malformed event is dropped.
    await listener({ plugin: "Other", content });
    await listener({ plugin: PLUGIN_NAME, content: { event: "command" } });
    await listener({ plugin: PLUGIN_NAME, content });

    assert.deepEqual(sent, [{
        kind: "plugin_event",
        data: { plugin: "Reverb", content: { event: "reply", lines: ["Rien n'est en cours de lecture."] } },
    }]);
});

test("documents every command in every language", () => {
    for (const messages of Object.values(LANGUAGES)) {
        const help = [...messages.help, ...messages.adminHelp].join("\n");
        for (const command of ["help", "np", "start", "skip", "pause", "resume", "search", "play", "url", "download", "queue", "volume", "voteskip", "previous"]) {
            assert.ok(help.includes(`!${command}`), command);
        }
    }
});

test("has the plugin post the lines, and nothing when there are none", () => {
    const sent: object[] = [];
    const signaling = { send: (kind: string, data: object) => { sent.push({ kind, data }); } } as unknown as Signaling;

    reply(signaling, []);
    reply(signaling, ["🎵 Now playing: Cha"]);

    assert.deepEqual(sent, [{ kind: "plugin_event", data: { plugin: "Reverb", content: { event: "reply", lines: ["🎵 Now playing: Cha"] } } }]);
});

test("answers a modal's command to its client only, never in the chat", async () => {
    let listener: (event: object) => Promise<void> = async () => {};
    const sent: any[] = [];
    const signaling = {
        on: (_kind: string, callback: typeof listener) => { listener = callback; },
        send: (kind: string, data: object) => { sent.push({ kind, data }); },
    } as unknown as Signaling;
    listenToCommands(signaling, { player: new Player(1, false), messages: LANGUAGES.en, musicDir: "music", listTracks: async () => ["music/Cha.mp3"], fetchLink: async () => "", discard: async () => {}, saveTrack: async () => "" });
    const command = (name: string, argument: string) => ({ plugin: PLUGIN_NAME, content: { event: "command", name, argument, author_name: "Ana", reply_to: "uuid-1" } });

    await listener(command("np", ""));
    await listener(command("find", "cha"));

    assert.deepEqual(sent.map((message) => message.data.content), [
        { event: "notice", to: "uuid-1", lines: ["Nothing is playing."] },
        { event: "results", to: "uuid-1", query: "cha", tracks: [{ name: "Cha", path: "Cha.mp3" }] },
    ]);
});

test("describes the player for the interface", () => {
    const player = new Player(0.4, false);
    player.enqueue("music/a.mp3");
    player.start("Artist – Cha", 120);

    assert.deepEqual(playerState(player), {
        event: "state", active: false, paused: false, volume: 40,
        current: { title: "Artist – Cha", duration: 120 }, loading: null, queue: ["a"], skipVotes: 0,
    });
});

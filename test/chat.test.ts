import { test } from "node:test";
import assert from "node:assert/strict";
import { listenToCommands, MAX_MESSAGE_BYTES, PLUGIN_NAME, toMessages } from "../src/chat";
import { LANGUAGES } from "../src/i18n";
import { Player } from "../src/player";
import type { Signaling } from "../src/signaling";

test("keeps every message under the size limit, counting bytes", () => {
    const messages = toMessages(["é".repeat(200), "a".repeat(100), "b".repeat(100), "c".repeat(100)]);

    assert.ok(messages.every((message) => Buffer.byteLength(message) <= MAX_MESSAGE_BYTES));
    assert.equal(messages.length, 3);
    assert.ok(messages[0]!.endsWith("é…"));
});

test("answers the commands of the plugin only", async () => {
    let listener: (event: object) => Promise<void> = async () => {};
    const sent: string[] = [];
    const signaling = {
        on: (_kind: string, callback: typeof listener) => { listener = callback; },
        send: (_kind: string, { content }: { content: string }) => { sent.push(content); },
    } as unknown as Signaling;
    listenToCommands(signaling, { player: new Player(1, false), messages: LANGUAGES.fr, musicDir: "music", listTracks: async () => [], fetchLink: async () => "", discard: async () => {}, saveTrack: async () => "" });
    const content = { event: "command", name: "np", argument: "", author_name: "Ana", author_is_admin: false };

    // Another plugin cannot drive the bot, and a malformed event is dropped.
    await listener({ plugin: "Other", content });
    await listener({ plugin: PLUGIN_NAME, content: { event: "command" } });
    await listener({ plugin: PLUGIN_NAME, content });

    assert.deepEqual(sent, ["Rien n'est en cours de lecture."]);
});

test("sends each help topic whole, in every language", () => {
    for (const messages of Object.values(LANGUAGES)) {
        const help = [...messages.help, ...messages.adminHelp];
        // Nothing truncated nor split: the messages are the topics, possibly grouped.
        assert.equal(toMessages(help).join("\n"), help.join("\n"));
        assert.ok(help.every((topic) => Buffer.byteLength(topic) <= MAX_MESSAGE_BYTES));
        for (const command of ["help", "np", "start", "skip", "pause", "resume", "search", "play", "url", "download", "queue", "volume"]) {
            assert.ok(help.join("\n").includes(`!${command}`), command);
        }
    }
});

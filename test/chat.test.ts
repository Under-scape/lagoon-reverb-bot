import { test } from "node:test";
import assert from "node:assert/strict";
import { listenToCommands, MAX_MESSAGE_BYTES, toMessages } from "../src/chat";
import { LANGUAGES } from "../src/i18n";
import { Player } from "../src/player";
import type { Signaling } from "../src/signaling";

test("keeps every message under the size limit, counting bytes", () => {
    const messages = toMessages(["é".repeat(200), "a".repeat(100), "b".repeat(100), "c".repeat(100)]);

    assert.ok(messages.every((message) => Buffer.byteLength(message) <= MAX_MESSAGE_BYTES));
    assert.equal(messages.length, 3);
    assert.ok(messages[0]!.endsWith("é…"));
});

test("answers others but never itself", async () => {
    let listener: (message: object) => Promise<void> = async () => {};
    const sent: string[] = [];
    const signaling = {
        on: (_kind: string, callback: typeof listener) => { listener = callback; },
        send: (_kind: string, { content }: { content: string }) => { sent.push(content); },
    } as unknown as Signaling;
    listenToCommands(signaling, "bot", { player: new Player(1, false), messages: LANGUAGES.fr, musicDir: "music", listTracks: async () => [], fetchLink: async () => "", discard: async () => {}, saveTrack: async () => "" });

    await listener({ content: "!np", author_uuid: "bot" });
    await listener({ content: "bonjour", author_uuid: "user" });
    await listener({ content: "!np", author_uuid: "user" });

    assert.deepEqual(sent, ["Rien n'est en cours de lecture."]);
});

test("sends each help topic whole, in every language", () => {
    for (const messages of Object.values(LANGUAGES)) {
        const help = [...messages.help, ...messages.adminHelp];
        // Nothing truncated nor split: the messages are the topics, possibly grouped.
        assert.equal(toMessages(help).join("\n"), help.join("\n"));
        assert.ok(help.every((topic) => Buffer.byteLength(topic) <= MAX_MESSAGE_BYTES));
        for (const command of ["help", "np", "skip", "pause", "resume", "search", "play", "url", "download", "queue", "volume"]) {
            assert.ok(help.join("\n").includes(`!${command}`), command);
        }
    }
});

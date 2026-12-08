import { test } from "node:test";
import assert from "node:assert/strict";
import { readConfig } from "../src/config";

const account = { LAGOON_ID: "bot", LAGOON_PASSWORD: "secret" };

test("applies defaults, including for empty variables", () => {
    assert.deepEqual(readConfig({ ...account, LAGOON_URL: "", MUSIC_VOLUME: "" }), {
        url: "http://localhost:3030",
        id: "bot",
        password: "secret",
        musicDir: "music",
        volume: 0.4,
        shuffle: false,
        normalize: true,
        coverStream: true,
        language: "en",
        linksForAll: false,
    });
});

test("keeps only the origin of the URL", () => {
    assert.equal(readConfig({ ...account, LAGOON_URL: "https://lagoon.example.com/login" }).url, "https://lagoon.example.com");
});

test("lets cover streaming be turned off", () => {
    assert.equal(readConfig({ ...account, COVER_STREAM: "false" }).coverStream, false);
});

test("lets loudness normalization be turned off", () => {
    assert.equal(readConfig({ ...account, MUSIC_NORMALIZE: "false" }).normalize, false);
});

test("rejects missing or invalid values", () => {
    assert.throws(() => readConfig({ LAGOON_ID: "bot" }), /LAGOON_PASSWORD/);
    assert.throws(() => readConfig({ ...account, LAGOON_URL: "ws://localhost" }), /LAGOON_URL/);
    assert.throws(() => readConfig({ ...account, MUSIC_VOLUME: "loud" }), /MUSIC_VOLUME/);
    assert.throws(() => readConfig({ ...account, BOT_LANGUAGE: "toString" }), /BOT_LANGUAGE/);
});

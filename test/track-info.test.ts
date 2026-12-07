import { test } from "node:test";
import assert from "node:assert/strict";
import { toTrackInfo } from "../src/track-info";

test("reads tags wherever the format keeps them", () => {
    const info = toTrackInfo("music/a.ogg", {
        format: { duration: "61.5" },
        streams: [{ codec_type: "audio", tags: { TITLE: " Song ", ARTIST: "Band" } }, { codec_type: "video" }],
    });

    assert.deepEqual(info, { title: "Song", artist: "Band", album: undefined, duration: 61.5, hasPicture: true });
});

test("falls back to the file name without tags", () => {
    const info = toTrackInfo("music/My song.mp3", {});

    assert.equal(info.title, "My song");
    assert.equal(info.duration, undefined);
    assert.equal(info.hasPicture, false);
});

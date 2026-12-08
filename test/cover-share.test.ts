import { test } from "node:test";
import assert from "node:assert/strict";
import { CoverShare } from "../src/cover-share";
import type { Signaling } from "../src/signaling";

function setup(answer = "ACCEPT") {
    const requests: string[] = [];
    let listener: (data: any) => void = () => {};
    let open = 0;
    const pictures: Uint8Array[] = [];
    const signaling = {
        on: (_kind: string, callback: (data: any) => void) => { listener = callback; },
        request: async (_kind: string, { status }: { status: string }) => {
            requests.push(status);
            return { status: status === "START" ? answer : "ACCEPT" };
        },
    } as unknown as Signaling;
    const share = new CoverShare(signaling, "bot", async () => {
        open++;
        return { update: (picture) => { pictures.push(picture); }, close: () => { open--; } };
    });
    return { share, requests, pictures, openVideos: () => open, receive: (data: object) => listener(data) };
}

const frame = new Uint8Array(1);

test("shares then releases the screen", async () => {
    const { share, requests, openVideos } = setup();

    await share.show(frame);
    assert.equal(openVideos(), 1);
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START", "STOP"]);
});

test("publishes nothing when refused", async () => {
    const { share, requests, openVideos } = setup("REJECT");

    await share.show(frame);
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START"]);
});

test("never stops the share of an admin who took over", async () => {
    const { share, requests, openVideos, receive } = setup();
    await share.show(frame);

    receive({ status: "START", client_uuid: "admin" });
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START"]);
});

test("releases the screen when stopped while still starting", async () => {
    const { share, requests, openVideos } = setup();

    void share.show(frame);
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START", "STOP"]);
});

test("changes the picture without cutting the share", async () => {
    const { share, requests, pictures, openVideos } = setup();
    const next = new Uint8Array(2);

    await share.show(frame);
    await share.show(next);

    assert.equal(openVideos(), 1);
    assert.deepEqual(pictures, [next]);
    assert.deepEqual(requests, ["START"]);
});

test("asks again after a takeover", async () => {
    const { share, requests, openVideos, receive } = setup();
    await share.show(frame);

    receive({ status: "START", client_uuid: "admin" });
    await share.show(frame);

    assert.equal(openVideos(), 1);
    assert.deepEqual(requests, ["START", "START"]);
});

test("shares again after someone else ended its share", async () => {
    const { share, requests, openVideos, receive } = setup();
    await share.show(frame);

    receive({ status: "STOP", client_uuid: "admin" });
    // The release is not awaited by the listener; the next track comes much later.
    await new Promise(setImmediate);
    await share.show(frame);

    assert.equal(openVideos(), 1);
    assert.deepEqual(requests, ["START", "STOP", "START"]);
});

test("ignores the end of a share it does not hold", async () => {
    const { requests, receive } = setup();

    receive({ status: "STOP", client_uuid: "admin" });

    assert.deepEqual(requests, []);
});

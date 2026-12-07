import { test } from "node:test";
import assert from "node:assert/strict";
import { CoverShare } from "../src/cover-share";
import type { Signaling } from "../src/signaling";

function setup(answer = "ACCEPT") {
    const requests: string[] = [];
    let listener: (data: any) => void = () => {};
    let open = 0;
    const signaling = {
        on: (_kind: string, callback: (data: any) => void) => { listener = callback; },
        request: async (_kind: string, { status }: { status: string }) => {
            requests.push(status);
            return { status: status === "START" ? answer : "ACCEPT" };
        },
    } as unknown as Signaling;
    const share = new CoverShare(signaling, "bot", async () => {
        open++;
        return { update: () => {}, close: () => { open--; } };
    });
    return { share, requests, openVideos: () => open, receive: (data: object) => listener(data) };
}

const frame = new Uint8Array(1);

test("shares then releases the screen", async () => {
    const { share, requests, openVideos } = setup();

    await share.start(frame);
    assert.equal(openVideos(), 1);
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START", "STOP"]);
});

test("publishes nothing when refused", async () => {
    const { share, requests, openVideos } = setup("REJECT");

    await share.start(frame);
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START"]);
});

test("never stops the share of an admin who took over", async () => {
    const { share, requests, openVideos, receive } = setup();
    await share.start(frame);

    receive({ status: "START", client_uuid: "admin" });
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START"]);
});

test("releases the screen when stopped while still starting", async () => {
    const { share, requests, openVideos } = setup();

    void share.start(frame);
    await share.stop();

    assert.equal(openVideos(), 0);
    assert.deepEqual(requests, ["START", "STOP"]);
});

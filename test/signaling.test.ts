import { test } from "node:test";
import assert from "node:assert/strict";
import { Signaling } from "../src/signaling";

function fakeSocket() {
    const listeners: Record<string, (event: any) => void> = {};
    const sent: any[] = [];
    return {
        sent,
        send: (data: string) => { sent.push(JSON.parse(data)); },
        close: () => {},
        addEventListener: (type: string, listener: (event: any) => void) => { listeners[type] = listener; },
        emit: (type: string, message?: object) => listeners[type]?.({ data: JSON.stringify(message) }),
    };
}

test("matches an answer to its request", async () => {
    const socket = fakeSocket();
    const signaling = new Signaling(socket);
    const answer = signaling.request("auth", { jwt: "token" });
    const [request] = socket.sent;

    socket.emit("message", { kind: "add_client", data: {}, transaction_uuid: "other" });
    socket.emit("message", { kind: "auth", data: { success: true }, transaction_uuid: request.transaction_uuid });

    assert.deepEqual(await answer, { success: true });
    assert.equal(request.kind, "auth");
    signaling.close();
});

test("rejects pending requests when the connection closes", async () => {
    const socket = fakeSocket();
    let closed = false;
    const signaling = new Signaling(socket, () => { closed = true; });
    const answer = signaling.request("produce");

    socket.emit("close");

    await assert.rejects(answer, /closed/);
    assert.ok(closed);
});

test("passes on what the server sends on its own", () => {
    const socket = fakeSocket();
    const signaling = new Signaling(socket);
    const received: object[] = [];
    signaling.on("screen_share", (data) => received.push(data));

    socket.emit("message", { kind: "screen_share", data: { status: "START" }, transaction_uuid: "other" });

    assert.deepEqual(received, [{ status: "START" }]);
    signaling.close();
});

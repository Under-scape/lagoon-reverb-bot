import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { isAdminToken, login, webSocketUrl } from "../src/api";

test("logs in and returns the token", async (t) => {
    const server = createServer(async (request, response) => {
        let body = "";
        for await (const chunk of request) { body += chunk; }
        const accepted = request.url === "/api/login" && JSON.parse(body).password === "secret";
        response.writeHead(accepted ? 200 : 401, { "content-type": "application/json" });
        response.end(JSON.stringify(accepted ? { data: { jwt: "token" } } : { message: "no" }));
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    t.after(() => server.close());
    const url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    assert.equal(await login(url, "bot", "secret"), "token");
    await assert.rejects(login(url, "bot", "wrong"), /HTTP 401/);
});

test("derives the WebSocket URL", () => {
    assert.equal(webSocketUrl("http://localhost:3030"), "ws://localhost:3030/ws");
    assert.equal(webSocketUrl("https://lagoon.example.com"), "wss://lagoon.example.com/ws");
});

test("reads the admin flag of a token", () => {
    const token = (claims: object) => `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;

    assert.equal(isAdminToken(token({ is_admin: true })), true);
    assert.equal(isAdminToken(token({ is_admin: false })), false);
});

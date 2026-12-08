import { test, TestContext } from "node:test";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DownloadError, DownloadRules, Downloads, fileName, saveTrack } from "../src/download";
import { inputArgs } from "../src/ffmpeg-input";

const MP3 = Buffer.concat([Buffer.from("ID3"), Buffer.alloc(100)]);

async function setup(t: TestContext, rules: Partial<DownloadRules> = {}) {
    const server = createServer((request, response) => {
        if (request.url === "/redirect") { return response.writeHead(302, { location: "/song.mp3" }).end(); }
        if (request.url === "/escape") { return response.writeHead(302, { location: "http://10.0.0.1/song.mp3" }).end(); }
        if (request.url === "/page") { return response.end("#EXTM3U\nfile:///etc/passwd"); }
        if (request.url === "/missing") { return response.writeHead(404).end(); }
        // Without a content length, the size is only known while receiving.
        response.write(MP3);
        response.end();
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const directory = await mkdtemp(join(tmpdir(), "links-test-"));
    t.after(async () => {
        server.close();
        await rm(directory, { recursive: true, force: true });
    });
    // The test server is local, which the real rules forbid.
    const downloads = new Downloads(directory, {
        isAllowedAddress: (address) => address === "127.0.0.1",
        isAllowedPort: () => true,
        verify: async () => {},
        ...rules,
    });
    return { downloads, directory, url: `http://127.0.0.1:${(server.address() as AddressInfo).port}` };
}

const fails = (reason: string) => (error: unknown) => error instanceof DownloadError && error.reason === reason;

test("downloads an MP3, following redirections, then deletes it", async (t) => {
    const { downloads, url } = await setup(t);

    const path = await downloads.fetch(`${url}/redirect`);
    assert.ok(path.endsWith("redirect.download"));
    assert.ok(existsSync(path));
    await downloads.discard(path);

    assert.equal(existsSync(path), false);
});

test("refuses what is not an MP3 or too large, leaving nothing behind", async (t) => {
    const { downloads, directory, url } = await setup(t, { maxBytes: 50 });

    await assert.rejects(downloads.fetch(`${url}/page`), fails("notMp3"));
    await assert.rejects(downloads.fetch(`${url}/song.mp3`), fails("tooLarge"));
    await assert.rejects(downloads.fetch(`${url}/missing`), fails("downloadFailed"));
    assert.deepEqual(await readdir(directory), []);
});

test("checks redirections and resolved names", async (t) => {
    const { downloads, url } = await setup(t);

    await assert.rejects(downloads.fetch(`${url}/escape`), fails("forbiddenLink"));
    const strict = new Downloads(tmpdir());
    for (const link of ["http://localhost/a.mp3", "http://127.0.0.1/a.mp3", "http://[::1]/a.mp3", "https://example.com:5432/a.mp3", "http://user:pass@example.com/a.mp3"]) {
        await assert.rejects(strict.fetch(link), fails("forbiddenLink"), link);
    }
    for (const link of ["file:///etc/passwd", "ftp://example.com/a.mp3", "nonsense"]) {
        await assert.rejects(strict.fetch(link), fails("invalidLink"), link);
    }
});

test("never deletes a file of the library", async (t) => {
    const { downloads } = await setup(t);
    const folder = await mkdtemp(join(tmpdir(), "library-"));
    t.after(() => rm(folder, { recursive: true }));
    await writeFile(join(folder, "song.mp3"), MP3);

    await downloads.discard(join(folder, "song.mp3"));

    assert.ok(existsSync(join(folder, "song.mp3")));
});

test("saves a download as a track without replacing one", async (t) => {
    const { downloads, url } = await setup(t);
    const library = await mkdtemp(join(tmpdir(), "library-"));
    t.after(() => rm(library, { recursive: true }));
    const path = await downloads.fetch(`${url}/song.mp3`);

    assert.equal(await saveTrack(path, library), join(library, "song.mp3"));
    await writeFile(join(library, "song.mp3"), "original");
    await assert.rejects(saveTrack(path, library), fails("alreadyExists"));

    assert.equal(await readFile(join(library, "song.mp3"), "utf8"), "original");
    await assert.rejects(saveTrack(path, join(library, "missing")), fails("saveFailed"));
});

test("always opens MP3 files as MP3", () => {
    for (const path of ["music/a.mp3", "music/a.MP3", "/tmp/a.download"]) {
        assert.deepEqual(inputArgs(path), ["-f", "mp3", "-i", path]);
    }
    assert.deepEqual(inputArgs("music/a.flac"), ["-i", "music/a.flac"]);
});

test("makes a harmless file name from a link", () => {
    assert.equal(fileName(new URL("https://x.org/a/Mon%20titre%20(live).mp3?token=1")), "Mon titre (live)");
    assert.equal(fileName(new URL("https://x.org/..%2F..%2Fetc.mp3")), "etc");
    assert.equal(fileName(new URL("https://x.org/")), "link");
});

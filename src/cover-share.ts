import type { Signaling } from "./signaling";

export type VideoStream = { update(frame: Uint8Array): void; close(): void };
export type PublishVideo = (frame: Uint8Array) => Promise<VideoStream>;

/**
 * Shows a picture through the room's only screen share. The server may refuse it, and an
 * admin may take it over at any time.
 */
export class CoverShare {

    private owned = false;
    private video?: VideoStream;
    private starting: Promise<void> = Promise.resolve();

    constructor(private signaling: Signaling, private ownUuid: string, private publishVideo: PublishVideo) {
        signaling.on("screen_share", ({ status, client_uuid }) => {
            if (client_uuid === this.ownUuid) { return; }
            // A takeover: someone else is now sharing.
            if (status === "START") { this.lose(); }
            // Someone ended the share without sharing anything, e.g. an admin who cancelled the
            // browser's picker. Our STOP also makes the server forget our video, without which it
            // would disconnect us on the next one.
            if (status === "STOP" && this.owned) { void this.stop(); }
        });
    }

    /** Shows a picture, keeping the current share open so that viewers see no cut. */
    show(frame: Uint8Array): Promise<void> {
        if (this.video) {
            this.video.update(frame);
            return Promise.resolve();
        }
        // A failure must not stop the music.
        this.starting = this.share(frame).catch(async (error) => {
            console.error("cover::error >", error.message);
            await this.release();
        });
        return this.starting;
    }

    /** Changes the picture, and does nothing while the screen is not ours. */
    update(frame: Uint8Array) {
        this.video?.update(frame);
    }

    async stop() {
        // Stopping before the server answered would leave the screen share locked.
        await this.starting;
        await this.release().catch((error) => console.error("cover::error >", error.message));
    }

    private async share(frame: Uint8Array) {
        const answer = await this.signaling.request("screen_share", { status: "START" });
        if (answer.status !== "ACCEPT") {
            console.log("cover::refused > someone else holds the screen share");
            return;
        }
        this.owned = true;
        const video = await this.publishVideo(frame);
        // Taken over while the video was being published.
        if (!this.owned) { return video.close(); }
        this.video = video;
        console.log("cover::sharing");
    }

    private async release() {
        const wasOwned = this.owned;
        this.lose();
        // The server does not check who sends STOP: never send it for someone else's share.
        if (wasOwned) { await this.signaling.request("screen_share", { status: "STOP" }); }
    }

    private lose() {
        this.owned = false;
        this.video?.close();
        this.video = undefined;
    }
}

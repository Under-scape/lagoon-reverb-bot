import { shuffled } from "./playlist";

export const MAX_QUEUE = 20;

export type NowPlaying = { title: string; duration?: number; elapsed: number };

/** What is playing and what comes next, as changed by the chat commands. */
export class Player {

    private requested: string[] = [];
    private round: string[] = [];
    private current?: NowPlaying & { controller: AbortController };
    private pausing?: { promise: Promise<void>; release: () => void };
    private activation = Promise.withResolvers<void>();
    private active = false;

    constructor(public volume: number, private shuffle: boolean) {}

    get isActive(): boolean {
        return this.active;
    }

    /** The bot stays silent until an admin starts it. Returns false when it already was. */
    activate(): boolean {
        if (this.active) { return false; }
        this.active = true;
        this.activation.resolve();
        return true;
    }

    /** Pending until the music is started. */
    whenActive(): Promise<void> {
        return this.activation.promise;
    }

    /** The next track: requested ones first, then the library over and over. */
    next(library: string[]): string | undefined {
        const requested = this.requested.shift();
        if (requested) { return requested; }

        // Files removed since the round started are left out.
        this.round = this.round.filter((track) => library.includes(track));
        if (this.round.length === 0) { this.round = this.shuffle ? shuffled(library) : [...library]; }
        return this.round.shift();
    }

    /** Returns the signal telling that the track was skipped. */
    start(title: string, duration?: number): AbortSignal {
        this.current = { title, duration, elapsed: 0, controller: new AbortController() };
        return this.current.controller.signal;
    }

    progress(elapsed: number) {
        if (this.current) { this.current.elapsed = elapsed; }
    }

    end() {
        this.resume();
        this.current = undefined;
    }

    get nowPlaying(): NowPlaying | undefined {
        return this.current;
    }

    skip(): string | undefined {
        const title = this.current?.title;
        this.current?.controller.abort();
        this.end();
        return title;
    }

    get paused(): boolean {
        return this.pausing !== undefined;
    }

    pause() {
        if (this.paused) { return; }
        const { promise, resolve } = Promise.withResolvers<void>();
        this.pausing = { promise, release: resolve };
    }

    resume() {
        this.pausing?.release();
        this.pausing = undefined;
    }

    /** Pending while paused, nothing otherwise. */
    whenResumed(): Promise<void> | undefined {
        return this.pausing?.promise;
    }

    /** Returns the position in the queue, or nothing when it is full. */
    enqueue(track: string): number | undefined {
        if (this.isQueueFull) { return undefined; }
        return this.requested.push(track);
    }

    get isQueueFull(): boolean {
        return this.requested.length >= MAX_QUEUE;
    }

    get queue(): readonly string[] {
        return this.requested;
    }

    get upcoming(): readonly string[] {
        return this.round;
    }
}

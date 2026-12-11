import { shuffled } from "./playlist";

export const MAX_QUEUE = 20;
const MAX_HISTORY = 20;

export type NowPlaying = { title: string; duration?: number; elapsed: number };

/** What is playing and what comes next, as changed by the chat commands. */
export class Player {

    private requested: string[] = [];
    private round: string[] = [];
    private current?: NowPlaying & { controller: AbortController };
    private pausing?: { promise: Promise<void>; release: () => void };
    private activation = Promise.withResolvers<void>();
    private active = false;
    private skipVoters = new Set<string>();
    // Paths in playing order, the current track last. `picked` is the track `next` chose, until it starts.
    private history: string[] = [];
    private picked?: string;
    private level: number;
    private notifying = false;

    /** Called (once per tick) after anything a listener can see has changed. */
    onChange: () => void = () => {};

    constructor(volume: number, private shuffle: boolean) {
        this.level = volume;
    }

    get volume(): number {
        return this.level;
    }

    set volume(value: number) {
        this.level = value;
        this.changed();
    }

    // Several changes in a row (a skip ends a track and starts the next) make a single notification.
    private changed() {
        if (this.notifying) { return; }
        this.notifying = true;
        queueMicrotask(() => {
            this.notifying = false;
            this.onChange();
        });
    }

    get isActive(): boolean {
        return this.active;
    }

    /** The bot stays silent until an admin starts it. Returns false when it already was. */
    activate(): boolean {
        if (this.active) { return false; }
        this.active = true;
        this.activation.resolve();
        this.changed();
        return true;
    }

    /** Pending until the music is started. */
    whenActive(): Promise<void> {
        return this.activation.promise;
    }

    /** The next track: requested ones first, then the library over and over. */
    next(library: string[]): string | undefined {
        const requested = this.requested.shift();
        if (requested) { return this.pick(requested); }

        // Files removed since the round started are left out.
        this.round = this.round.filter((track) => library.includes(track));
        if (this.round.length === 0) { this.round = this.shuffle ? shuffled(library) : [...library]; }
        const track = this.round.shift();
        return track && this.pick(track);
    }

    private pick(track: string): string {
        this.picked = track;
        this.changed();
        return track;
    }

    /** The track chosen but not started yet: its tags and card are being prepared. */
    get loadingTrack(): string | undefined {
        return this.current ? undefined : this.picked;
    }

    /** The track played before the current one (the last one played when nothing is playing). */
    get previousTrack(): string | undefined {
        return this.history[this.history.length - (this.current ? 2 : 1)];
    }

    /** Goes back to the previous track: it plays next, and the current one is skipped. */
    playPrevious(): string | undefined {
        const track = this.previousTrack;
        if (!track) { return undefined; }
        // Both come back into the history when the previous track starts again.
        this.history.length -= this.current ? 2 : 1;
        this.requested.unshift(track);
        this.skip();
        this.changed();
        return track;
    }

    /** Returns the signal telling that the track was skipped. */
    start(title: string, duration?: number): AbortSignal {
        this.current = { title, duration, elapsed: 0, controller: new AbortController() };
        this.recordPicked();
        this.skipVoters.clear();
        this.changed();
        return this.current.controller.signal;
    }

    private recordPicked() {
        if (!this.picked) { return; }
        this.history.push(this.picked);
        this.history = this.history.slice(-MAX_HISTORY);
        this.picked = undefined;
    }

    progress(elapsed: number) {
        if (this.current) { this.current.elapsed = elapsed; }
    }

    end() {
        this.resume();
        this.current = undefined;
        this.skipVoters.clear();
        this.changed();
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
        this.changed();
    }

    resume() {
        if (!this.pausing) { return; }
        this.pausing.release();
        this.pausing = undefined;
        this.changed();
    }

    /** Pending while paused, nothing otherwise. */
    whenResumed(): Promise<void> | undefined {
        return this.pausing?.promise;
    }

    /** Returns the position in the queue, or nothing when it is full. */
    enqueue(track: string): number | undefined {
        if (this.isQueueFull) { return undefined; }
        const position = this.requested.push(track);
        this.changed();
        return position;
    }

    /** Removes a queued track (1-based) and returns it. */
    remove(position: number): string | undefined {
        // splice(-1) would take the last track.
        if (!Number.isInteger(position) || position < 1) { return undefined; }
        const [track] = this.requested.splice(position - 1, 1);
        if (track) { this.changed(); }
        return track;
    }

    /** Moves a queued track (1-based) to the front and returns it. */
    promote(position: number): string | undefined {
        const track = this.remove(position);
        if (track) { this.requested.unshift(track); }
        return track;
    }

    /**
     * Counts a vote to skip the current track; each voter counts once.
     * Returns the number of votes and how many are needed (half of the listeners, rounded up).
     */
    voteSkip(voter: string, listeners: number): { votes: number; needed: number } {
        this.skipVoters.add(voter);
        this.changed();
        return { votes: this.skipVoters.size, needed: Math.max(1, Math.ceil(listeners / 2)) };
    }

    get skipVotes(): number {
        return this.skipVoters.size;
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

import { trackName } from "./library";
import type { Player } from "./player";

/** What the clients' interface shows: sent whenever it changes, so nothing is polled. */
export type PlayerState = {
    event: "state";
    active: boolean;
    paused: boolean;
    /** Percent, 0 to 100. */
    volume: number;
    current: { title: string; duration?: number } | null;
    /** Name of the track about to start, while its tags and card are prepared. */
    loading: string | null;
    /** Names of the requested tracks, in order. */
    queue: string[];
    skipVotes: number;
};

export function playerState(player: Player): PlayerState {
    const current = player.nowPlaying;
    return {
        event: "state",
        active: player.isActive,
        paused: player.paused,
        volume: Math.round(player.volume * 100),
        current: current ? { title: current.title, duration: current.duration } : null,
        loading: player.loadingTrack ? trackName(player.loadingTrack) : null,
        queue: player.queue.map(trackName),
        skipVotes: player.skipVotes,
    };
}

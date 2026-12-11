import { relative } from "node:path";
import { DownloadError } from "./download";
import type { Messages } from "./i18n";
import { searchTracks, trackName } from "./library";
import type { Player } from "./player";
import { formatTime } from "./progress";

// Answers are no longer cut to the size of a chat message: a page can be long, but not a wall of text.
const LISTED_TRACKS = 10;
// Everything that acts on the bot. !volume is checked apart: only changing it is restricted.
const ADMIN_COMMANDS = new Set(["start", "skip", "pause", "resume", "play", "url", "download", "remove", "first", "playfile", "previous"]);
// The modal shows only a few results: it is meant to narrow down, not to browse.
const FOUND_FOR_MODAL = 8;

/** `voter` identifies who votes (stable across reconnections), `listeners` is how many people are in the room. */
export type Command = { name: string; argument: string; voter?: string; listeners?: number };

/** A track the modal can pick: `path` is relative to the library and is only ever compared to the listed files. */
export type FoundTrack = { name: string; path: string };

export type CommandContext = {
    player: Player;
    messages: Messages;
    musicDir: string;
    listTracks: () => Promise<string[]>;
    /** Fetches the file of a link and returns its path. */
    fetchLink: (link: string) => Promise<string>;
    discard: (path: string) => Promise<void>;
    /** Adds a fetched file to the library and returns its new path. */
    saveTrack: (path: string) => Promise<string>;
};

/** `replyTo` is set when the command comes from a modal: the answer then goes to that client only. */
export type PluginCommand = Command & { authorName: string; isAdmin: boolean; replyTo?: string };

/**
 * Reads a `command` event of the Reverb plugin. The plugin checks the author's rights and
 * the server tells who sent the event, so nothing is read from the chat itself.
 */
export function parsePluginCommand(content: unknown): PluginCommand | undefined {
    const event = content as Record<string, unknown> | null;
    if (typeof event !== "object" || event === null || event.event !== "command") { return undefined; }
    const { name, argument, author_name: authorName, author_is_admin: isAdmin, author_id: authorId, listeners, reply_to: replyTo } = event;
    if (typeof name !== "string" || typeof argument !== "string" || typeof authorName !== "string") { return undefined; }
    return {
        name: name.toLowerCase(),
        argument: argument.trim(),
        authorName,
        isAdmin: isAdmin === true,
        voter: typeof authorId === "string" ? authorId : authorName,
        listeners: typeof listeners === "number" && Number.isInteger(listeners) && listeners >= 1 ? listeners : 1,
        replyTo: typeof replyTo === "string" ? replyTo : undefined,
    };
}

/** Runs a command and returns the lines to answer. */
export async function runCommand({ name, argument, voter, listeners }: Command, isAdmin: boolean, context: CommandContext): Promise<string[]> {
    const { player, messages } = context;
    if (!isAdmin && ADMIN_COMMANDS.has(name)) { return [messages.adminOnly]; }
    switch (name) {
        case "help": return isAdmin ? [...messages.help, ...messages.adminHelp] : messages.help;
        case "start": return [start(context)];
        case "np": return [describeCurrent(context)];
        case "skip": {
            const title = player.skip();
            return [title ? messages.skipped(title) : messages.nothingPlaying];
        }
        case "voteskip": return [voteSkip(voter ?? "", listeners ?? 1, context)];
        case "remove": return [removeQueued(argument, context)];
        case "first": return [promoteQueued(argument, context)];
        case "playfile": return [await playFile(argument, context)];
        case "previous": return [await goBack(context)];
        case "pause": return [pause(context)];
        case "resume": return [resume(context)];
        case "search": return search(argument, context);
        case "play": return play(argument, context);
        case "url": return [await playLink(argument, context)];
        case "download": return [await downloadLink(argument, context)];
        case "queue": return listQueue(argument, context);
        case "list": return listLibrary(argument, context);
        case "volume": return [changeVolume(argument, isAdmin, context)];
        // The plugin only forwards the commands above.
        default: return [];
    }
}

function describeCurrent({ player, messages }: CommandContext): string {
    const current = player.nowPlaying;
    if (!current) { return messages.nothingPlaying; }
    const total = current.duration ? ` / ${formatTime(current.duration)}` : "";
    return messages.nowPlaying(current.title, formatTime(current.elapsed) + total);
}

function voteSkip(voter: string, listeners: number, { player, messages }: CommandContext): string {
    if (!player.nowPlaying) { return messages.nothingPlaying; }
    const { votes, needed } = player.voteSkip(voter, listeners);
    if (votes < needed) { return messages.voteCounted(votes, needed); }
    return messages.skipped(player.skip() ?? "");
}

/** A queue position typed by a user: whole numbers only. */
function parsePosition(argument: string): number {
    return /^\d{1,3}$/.test(argument) ? Number(argument) : NaN;
}

function removeQueued(argument: string, { player, messages }: CommandContext): string {
    const track = player.remove(parsePosition(argument));
    return track ? messages.removed(trackName(track)) : messages.invalidPosition;
}

function promoteQueued(argument: string, { player, messages }: CommandContext): string {
    const track = player.promote(parsePosition(argument));
    return track ? messages.promoted(trackName(track)) : messages.invalidPosition;
}

/** Queues the library file whose relative path is exactly `path`: it must be one of the listed files. */
async function playFile(path: string, context: CommandContext): Promise<string> {
    const { player, messages, listTracks, musicDir } = context;
    const track = (await listTracks()).find((candidate) => relative(musicDir, candidate) === path);
    if (!track) { return messages.noMatch; }
    const position = player.enqueue(track);
    return position ? messages.queued(trackName(track), position) : messages.queueFull;
}

/** What the modal's search box shows. */
export async function findForModal(words: string, context: CommandContext): Promise<FoundTrack[]> {
    const found = await findTracks(words, context);
    return found.slice(0, FOUND_FOR_MODAL).map((track) => ({ name: trackName(track), path: relative(context.musicDir, track) }));
}

// Only library files come back: a track from a link is deleted once played.
async function goBack({ player, messages, listTracks }: CommandContext): Promise<string> {
    const track = player.previousTrack;
    if (!track || !(await listTracks()).includes(track)) { return messages.noPrevious; }
    player.playPrevious();
    return messages.backTo(trackName(track));
}

function start({ player, messages }: CommandContext): string {
    return player.activate() ? messages.started : messages.alreadyStarted;
}

function pause({ player, messages }: CommandContext): string {
    if (!player.nowPlaying) { return messages.nothingPlaying; }
    if (player.paused) { return messages.alreadyPaused; }
    player.pause();
    return messages.paused;
}

function resume({ player, messages }: CommandContext): string {
    if (!player.paused) { return messages.notPaused; }
    player.resume();
    return messages.resumed;
}

// Users only ever pick among the listed files: what they type is never used as a path.
async function findTracks(words: string, { listTracks, musicDir }: CommandContext) {
    return searchTracks(await listTracks(), musicDir, words);
}

async function search(words: string, context: CommandContext): Promise<string[]> {
    const { messages } = context;
    if (!words) { return [messages.missingWords]; }
    const found = await findTracks(words, context);
    if (found.length === 0) { return [messages.noMatch]; }
    return [messages.matches(found.length), ...numbered(found)];
}

async function play(words: string, context: CommandContext): Promise<string[]> {
    const { player, messages } = context;
    if (!words) { return [messages.missingWords]; }
    const [track, ...others] = await findTracks(words, context);
    if (!track) { return [messages.noMatch]; }
    const position = player.enqueue(track);
    if (!position) { return [messages.queueFull]; }
    const queued = messages.queued(trackName(track), position);
    return others.length ? [queued, messages.otherMatches(others.length)] : [queued];
}

async function playLink(link: string, context: CommandContext): Promise<string> {
    const { player, messages } = context;
    if (!link) { return messages.missingLink("url"); }
    if (player.isQueueFull) { return messages.queueFull; }
    return answerFailures(messages, async () => {
        const track = await context.fetchLink(link);
        const position = player.enqueue(track);
        if (position) { return messages.queued(trackName(track), position); }
        // The queue filled up during the download.
        await context.discard(track);
        return messages.queueFull;
    });
}

async function downloadLink(link: string, context: CommandContext): Promise<string> {
    const { messages } = context;
    if (!link) { return messages.missingLink("download"); }
    return answerFailures(messages, async () => {
        const fetched = await context.fetchLink(link);
        try {
            return messages.saved(trackName(await context.saveTrack(fetched)));
        } finally {
            await context.discard(fetched);
        }
    });
}

async function answerFailures(messages: Messages, action: () => Promise<string>): Promise<string> {
    try {
        return await action();
    } catch (error) {
        if (error instanceof DownloadError) { return messages[error.reason]; }
        throw error;
    }
}

function listQueue(argument: string, { player, messages }: CommandContext): string[] {
    const queued = player.queue.length > 0;
    const tracks = queued ? player.queue : player.upcoming;
    if (tracks.length === 0) { return [messages.emptyQueue]; }
    return paginated(tracks, argument, queued ? messages.queue : messages.upNext, messages);
}

async function listLibrary(argument: string, { listTracks, messages }: CommandContext): Promise<string[]> {
    const tracks = await listTracks();
    if (tracks.length === 0) { return [messages.emptyLibrary]; }
    return paginated(tracks, argument, messages.library, messages);
}

// Long lists are paged: sending them whole would flood the chat.
function paginated(tracks: readonly string[], argument: string, header: (page: string) => string, messages: Messages): string[] {
    const pages = Math.ceil(tracks.length / LISTED_TRACKS);
    const page = parsePage(argument);
    if (!(page >= 1 && page <= pages)) { return [messages.invalidPage(pages)]; }

    const position = pages > 1 ? ` (${page}/${pages})` : "";
    const start = (page - 1) * LISTED_TRACKS;
    return [header(position), ...numbered(tracks.slice(start, start + LISTED_TRACKS), start)];
}

/** The first page without an argument, NaN when it is not a number. */
function parsePage(argument: string): number {
    if (!argument) { return 1; }
    return /^\d+$/.test(argument) ? Number(argument) : NaN;
}

function numbered(tracks: readonly string[], offset = 0): string[] {
    const lines = tracks.slice(0, LISTED_TRACKS).map((track, index) => `${offset + index + 1}. ${trackName(track)}`);
    return tracks.length > LISTED_TRACKS ? [...lines, "…"] : lines;
}

function changeVolume(argument: string, isAdmin: boolean, { player, messages }: CommandContext): string {
    if (!argument) { return messages.volume(Math.round(player.volume * 100)); }
    if (!isAdmin) { return messages.adminOnly; }
    const percent = /^\d{1,3}$/.test(argument) ? Number(argument) : NaN;
    if (!(percent <= 100)) { return messages.invalidVolume; }
    player.volume = percent / 100;
    return messages.volume(percent);
}

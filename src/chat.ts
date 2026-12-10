import { CommandContext, parsePluginCommand, runCommand } from "./commands";
import type { Signaling } from "./signaling";

// Lagoon disconnects whoever sends a message of 255 bytes or more.
export const MAX_MESSAGE_BYTES = 254;

// The Lagoon plugin (lagoon-plugin/reverb) names itself in every event; the server fills it in.
export const PLUGIN_NAME = "Reverb";

type PluginEvent = { plugin: string; content: unknown };

/** Runs the commands the Reverb plugin forwards, and answers them in the chat. */
export function listenToCommands(signaling: Signaling, context: CommandContext) {
    signaling.on("plugin_event", async ({ plugin, content }: PluginEvent) => {
        if (plugin !== PLUGIN_NAME) { return; }
        const command = parsePluginCommand(content);
        if (!command) { return; }

        console.log(`chat::command > ${command.authorName}: !${command.name}`);
        try {
            const lines = await runCommand(command, command.isAdmin, context);
            for (const content of toMessages(lines)) { signaling.send("message", { content }); }
        } catch (error) {
            console.error("chat::error >", (error as Error).message);
        }
    });
}

/** Groups lines into as few messages as the size limit allows, cutting the lines too long. */
export function toMessages(lines: string[]): string[] {
    const messages: string[] = [];
    for (const line of lines.map(truncate)) {
        const joined = messages.length ? `${messages.at(-1)}\n${line}` : undefined;
        if (joined && Buffer.byteLength(joined) <= MAX_MESSAGE_BYTES) { messages[messages.length - 1] = joined; }
        else { messages.push(line); }
    }
    return messages;
}

function truncate(line: string): string {
    if (Buffer.byteLength(line) <= MAX_MESSAGE_BYTES) { return line; }
    // Whole characters are removed, so that none is cut in the middle of its bytes.
    const characters = [...line];
    while (Buffer.byteLength(`${characters.join("")}…`) > MAX_MESSAGE_BYTES) { characters.pop(); }
    return `${characters.join("")}…`;
}

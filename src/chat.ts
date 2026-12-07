import { CommandContext, parseCommand, runCommand } from "./commands";
import type { Signaling } from "./signaling";

// Lagoon disconnects whoever sends a message of 255 bytes or more.
export const MAX_MESSAGE_BYTES = 254;

type ChatMessage = { content: string; author_uuid: string; author_name: string; author_is_admin: boolean };

export function listenToCommands(signaling: Signaling, ownUuid: string, context: CommandContext) {
    signaling.on("message", async (message: ChatMessage) => {
        // The room also sends the bot its own messages.
        if (message.author_uuid === ownUuid) { return; }
        const command = parseCommand(message.content);
        if (!command) { return; }

        console.log(`chat::command > ${message.author_name}: !${command.name}`);
        try {
            const lines = await runCommand(command, message.author_is_admin, context);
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

import { CommandContext, findForModal, parsePluginCommand, PluginCommand, runCommand } from "./commands";
import type { Signaling } from "./signaling";

// The Lagoon plugin (lagoon-plugin/reverb) names itself in every event; the server fills it in.
export const PLUGIN_NAME = "Reverb";

type PluginEvent = { plugin: string; content: unknown };

/** Sends an event to the plugin, which relays it to the clients. */
export function sendEvent(signaling: Signaling, content: object) {
    signaling.send("plugin_event", { plugin: PLUGIN_NAME, content });
}

/** Has the plugin post lines in the chat: a message sent by the bot itself would be limited to 254 bytes. */
export function reply(signaling: Signaling, lines: string[]) {
    if (lines.length > 0) { sendEvent(signaling, { event: "reply", lines }); }
}

/** Runs the commands the Reverb plugin forwards, and has them answered in the chat. */
export function listenToCommands(signaling: Signaling, context: CommandContext) {
    signaling.on("plugin_event", async ({ plugin, content }: PluginEvent) => {
        if (plugin !== PLUGIN_NAME) { return; }
        const command = parsePluginCommand(content);
        if (!command) { return; }

        console.log(`chat::command > ${command.authorName}: !${command.name}`);
        try {
            await answer(signaling, command, context);
        } catch (error) {
            console.error("chat::error >", (error as Error).message);
        }
    });
}

/** A command typed in the chat is answered in the chat, one from a modal only to the client who clicked. */
async function answer(signaling: Signaling, command: PluginCommand, context: CommandContext) {
    const { replyTo } = command;
    if (replyTo === undefined) {
        reply(signaling, await runCommand(command, command.isAdmin, context));
    } else if (command.name === "find") {
        const tracks = await findForModal(command.argument, context);
        sendEvent(signaling, { event: "results", to: replyTo, query: command.argument, tracks });
    } else {
        const lines = await runCommand(command, command.isAdmin, context);
        sendEvent(signaling, { event: "notice", to: replyTo, lines });
    }
}

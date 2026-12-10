import { CommandContext, parsePluginCommand, runCommand } from "./commands";
import type { Signaling } from "./signaling";

// The Lagoon plugin (lagoon-plugin/reverb) names itself in every event; the server fills it in.
export const PLUGIN_NAME = "Reverb";

type PluginEvent = { plugin: string; content: unknown };

/** Has the plugin post lines in the chat: a message sent by the bot itself would be limited to 254 bytes. */
export function reply(signaling: Signaling, lines: string[]) {
    if (lines.length > 0) { signaling.send("plugin_event", { plugin: PLUGIN_NAME, content: { event: "reply", lines } }); }
}

/** Runs the commands the Reverb plugin forwards, and has them answered in the chat. */
export function listenToCommands(signaling: Signaling, context: CommandContext) {
    signaling.on("plugin_event", async ({ plugin, content }: PluginEvent) => {
        if (plugin !== PLUGIN_NAME) { return; }
        const command = parsePluginCommand(content);
        if (!command) { return; }

        console.log(`chat::command > ${command.authorName}: !${command.name}`);
        try {
            const lines = await runCommand(command, command.isAdmin, context);
            reply(signaling, lines);
        } catch (error) {
            console.error("chat::error >", (error as Error).message);
        }
    });
}

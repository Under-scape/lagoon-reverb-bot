---@type Plugin
local plugin = {
    name = "Reverb",
    version = "0.1.0",
    author = "TheDreWen",
    description = "Forwards the chat commands of the room to the Reverb music bot.",
}

-- Login of the bot's account in config.yaml (the key under `users:`). Change it if yours differs.
local BOT_ID = "reverb"

-- Commands of the bot. Anything else is left alone: other plugins have their own "!" commands.
local COMMANDS = {
    help = true, np = true, queue = true, list = true, search = true, volume = true,
    start = true, skip = true, pause = true, resume = true, play = true, url = true, download = true,
}

---@return Client?
local function find_bot()
    for _, client in pairs(router:get_clients()) do
        if client.id == BOT_ID and client.is_connected then
            return client
        end
    end
    return nil
end

---@param message Message
function plugin.on_message(message)
    -- The bot's own answers must never be taken for commands.
    if message.author_id == BOT_ID then
        return false
    end

    local name, argument = string.match(message.content, "^%s*!(%S+)%s*(.-)%s*$")
    if not name then
        return false
    end
    name = string.lower(name)
    if not COMMANDS[name] then
        return false
    end

    local bot = find_bot()
    if not bot then
        print("Command !" .. name .. " ignored: the bot is not connected.")
        return false
    end

    -- The server fills in `plugin` and `author_is_admin` comes from the session, so the bot can trust both.
    bot:send_plugin_event({
        event = "command",
        name = name,
        argument = argument,
        author_name = message.author_name,
        author_is_admin = message.author_is_admin,
    })
    -- Not handled: the command stays visible in the chat.
    return false
end

return plugin

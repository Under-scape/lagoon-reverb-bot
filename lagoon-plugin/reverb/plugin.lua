---@type Plugin
local plugin = {
    name = "Reverb",
    version = "0.2.0",
    author = "TheDreWen",
    description = "Forwards the chat commands of the room to the Reverb music bot, and posts its answers.",
    display_name = "Reverb",
    display_avatar = "logo.png",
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

-- Generous but bounded, whatever the bot sends.
local MAX_REPLY_LINES = 30

---Posts the answer of the bot. Only the bot is trusted: any client can send events to a plugin.
---@param content any
---@param client_uuid string
function plugin.on_plugin_event(content, client_uuid)
    local client = router:get_clients()[client_uuid]
    if not client or client.id ~= BOT_ID then
        return
    end
    if type(content) ~= "table" or content.event ~= "reply" or type(content.lines) ~= "table" then
        return
    end
    if #content.lines == 0 or #content.lines > MAX_REPLY_LINES then
        return
    end
    for _, line in ipairs(content.lines) do
        if type(line) ~= "string" then
            return
        end
    end
    router:send_message(table.concat(content.lines, "\n"))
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

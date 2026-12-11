---@type Plugin
local plugin = {
    name = "Reverb",
    version = "0.3.8",
    author = "TheDreWen",
    description = "Forwards the chat commands of the room to the Reverb music bot, and posts its answers.",
    display_name = "Reverb",
    display_avatar = "logo.png",
    -- The interface: a player modal, a mini player and a background following the music.
    client_script = "index.js",
}

-- Login of the bot's account in config.yaml (the key under `users:`). Change it if yours differs.
local BOT_ID = "reverb"

-- Commands of the bot. Anything else is left alone: other plugins have their own "!" commands.
local COMMANDS = {
    help = true, np = true, queue = true, list = true, search = true, volume = true,
    start = true, skip = true, pause = true, resume = true, play = true, url = true, download = true,
    voteskip = true, previous = true,
}

-- What the interface of a client may ask. Not all of them exist in the chat: the modal picks
-- among files the bot listed (`playfile`, `find`) and among queue positions (`remove`, `first`).
local ACTIONS = {
    start = true, skip = true, pause = true, resume = true, volume = true, voteskip = true,
    remove = true, first = true, playfile = true, find = true, url = true, previous = true,
}
local MAX_ARGUMENT_BYTES = 500
-- A client cannot flood the bot: every action may end in a search or a download.
local MAX_ACTIONS_PER_SECOND = 4

-- The last state the bot sent, given to every client who opens the interface.
local last_state = nil
local action_counts = {}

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

---Sends an event to every client but the bot, which has no interface.
---@param event table
local function broadcast(event)
    for _, client in pairs(router:get_clients()) do
        if client.id ~= BOT_ID and client.is_connected then
            -- A client may leave in the meantime: the others must still get the event.
            pcall(client.send_plugin_event, client, event)
        end
    end
end

---@param uuid string
---@param event table
local function send_to(uuid, event)
    local client = router:get_clients()[uuid]
    if client and client.is_connected and client.id ~= BOT_ID then
        pcall(client.send_plugin_event, client, event)
    end
end

---@return integer
local function count_listeners()
    local count = 0
    for _, client in pairs(router:get_clients()) do
        if client.id ~= BOT_ID and client.is_connected then
            count = count + 1
        end
    end
    return count
end

---@param content table
local function post_reply(content)
    if type(content.lines) ~= "table" or #content.lines == 0 or #content.lines > MAX_REPLY_LINES then
        return
    end
    for _, line in ipairs(content.lines) do
        if type(line) ~= "string" then
            return
        end
    end
    router:send_message(table.concat(content.lines, "\n"))
end

---What the bot sends: only its account is trusted, as any client can send events to a plugin.
---@param content table
local function on_bot_event(content)
    if content.event == "reply" then
        post_reply(content)
    elseif content.event == "state" then
        last_state = content
        broadcast(content)
    elseif content.event == "spectrum" then
        broadcast(content)
    elseif (content.event == "notice" or content.event == "results") and type(content.to) == "string" then
        send_to(content.to, content)
    end
end

---@param client Client
---@return boolean
local function within_rate_limit(client)
    local second = os.time()
    local counter = action_counts[client.uuid]
    if not counter or counter.second ~= second then
        counter = { second = second, count = 0 }
        action_counts[client.uuid] = counter
    end
    counter.count = counter.count + 1
    return counter.count <= MAX_ACTIONS_PER_SECOND
end

---Hands an action of a modal to the bot as a command. The rights come from the server, not from the client.
---@param content table
---@param client Client
local function on_client_action(content, client)
    local name, argument = content.action, content.argument or ""
    if type(name) ~= "string" or not ACTIONS[name] or type(argument) ~= "string" or #argument > MAX_ARGUMENT_BYTES then
        return
    end
    local bot = find_bot()
    if not bot or not within_rate_limit(client) then
        return
    end
    bot:send_plugin_event({
        event = "command",
        name = name,
        argument = argument,
        author_name = client.display_name or "",
        author_id = client.id,
        author_is_admin = client.is_admin == true,
        listeners = math.max(1, count_listeners()),
        -- The answer goes back to this client only, not to the chat.
        reply_to = client.uuid,
    })
end

---@param content any
---@param client_uuid string
function plugin.on_plugin_event(content, client_uuid)
    local client = router:get_clients()[client_uuid]
    if not client or type(content) ~= "table" then
        return
    end
    if client.id == BOT_ID then
        on_bot_event(content)
    elseif content.event == "hello" then
        -- The interface asks once it is loaded: an event sent at connection could arrive before it.
        send_to(client_uuid, { event = "session", is_admin = client.is_admin == true })
        if last_state then
            send_to(client_uuid, last_state)
        end
    elseif content.event == "action" then
        on_client_action(content, client)
    end
end

---@param client Client
function plugin.on_client_disconnect(client)
    if client.uuid then
        action_counts[client.uuid] = nil
    end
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

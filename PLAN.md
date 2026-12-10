# Plan

## To validate

- [ ] Install `lagoon-plugin/reverb` on a real Lagoon (restart it), check `BOT_ID`, then `!start` and the commands.
- [ ] Nothing plays after the bot starts, until an admin sends `!start`.
- [ ] Card comes back at the next track after an admin cancels the screen picker.
      Not confirmed to be why no stream was seen on 2026-12-08.
- [ ] Chat commands against a real Lagoon.
- [ ] `!queue [page]` in the room.
- [ ] `!list [page]` in the room, with the real library.
- [ ] `!url` with real links, including ogg, webm and m4a.
- [ ] Every track of the real library still plays now that its format is forced from its extension.
- [ ] `!download` through `./run.sh`: the file lands in `music/`.
- [ ] Admin-only commands and both `!help` answers with an admin and a regular account.
- [ ] Against a real Lagoon, from a browser: the bot is heard, sound quality and volume are right.
- [ ] Track card in a browser: it displays well, and an admin can take the screen share over.
- [ ] Covers embedded in formats other than mp3 (flac, m4a, ogg, opus).

## In Lagoon (not this repository)

- [ ] The web interface can send messages (`window.send`) but does not display them.
- [ ] A message of 255 bytes or more closes the sender's connection; ignoring it would be gentler.
- [ ] A client who disconnects between `screen_share` `START` and `produce` still locks the screen
      share for non-admins.
- [ ] The `screen_share` `STOP` request does not check that the sender owns the share.

## Next

One branch each, in this order.

- [ ] `!play <number>` to pick a result of the last `!search`.
- [ ] `!folder <name>` to queue a whole folder or album, within the queue limit.

## Needs `on_plugin_event` in the Lagoon plugin API (bot → plugin)

- [ ] The bot would send its answers as events (`{ event = "reply", lines = [...] }`) and the plugin would
      call `router:send_message`: no more 255-byte limit handled by the bot, and the plugin could
      show the answer to the asker only.
- [ ] Let the plugin tell the bot who is in the room (`on_client_connect` / `on_client_disconnect`), to pause when alone.
- [ ] `!stop` to go back to silence (the counterpart of `!start`).

## Ideas

- [ ] Fade at the end of tracks and on `!skip`; `!playnext` (admin); `!history`; `!sleep <minutes>`.
- [ ] Card: background colors taken from the cover; show that playback is paused.
- [ ] More commands: `!prev`, `!restart`, `!seek`, `!remove`, `!clear`, `!shuffle`, `!loop`, `!card`, `!stop`.
- [ ] Vote to skip; show the next track on the card; web radios.
- [ ] Pause while the bot is alone in the room.
- [ ] Other sources: web radios, YouTube (opt-in, needs `yt-dlp`).

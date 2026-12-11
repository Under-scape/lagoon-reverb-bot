# Plan

## To validate

- [ ] Replies posted by the plugin (`on_plugin_event`), shown under the name Reverb with its logo.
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
- [ ] Interface (branch `feat/player-ui`), on a real Lagoon with the plugin reinstalled and restarted (version 0.3.0):
  - [ ] The mini player shows in the Reverb card (left bar) and follows the track, pause and volume.
  - [ ] The 🎵 modal: queue and pages, pause/skip/volume, move and remove a queued track, search, add a link.
        The modal is not reopened after the user closes it (detected through its DOM, see `ourModalIsOpen`).
  - [ ] A regular account sees no admin button, and `!voteskip` / the vote button skips at half of the listeners.
  - [ ] The spectrum background shows behind the central area, in step with the sound (about 100-300 ms late),
        stays readable over a screen share, and falls to rest on pause.
  - [ ] Selectors (`SELECTORS` in `index.js`) still match this Lagoon version; look at the mobile view too.

## In Lagoon (not this repository)

- [ ] The web interface can send messages (`window.send`) but does not display them.
- [ ] A message of 255 bytes or more closes the sender's connection; ignoring it would be gentler.
- [ ] A client who disconnects between `screen_share` `START` and `produce` still locks the screen
      share for non-admins.
- [ ] The `screen_share` `STOP` request does not check that the sender owns the share.

## Next

- [ ] Spectrum straight from the browser's audio instead of the bot (needs Lagoon to give plugins the audio
      stream: more precise sync, no extra traffic).

One branch each, in this order.

- [ ] `!play <number>` to pick a result of the last `!search`.
- [ ] `!folder <name>` to queue a whole folder or album, within the queue limit.

## Next, with plugin events (both directions now exist)

- [ ] Let the plugin tell the bot who is in the room (`on_client_connect` / `on_client_disconnect`), to pause when alone.
- [ ] `!stop` to go back to silence (the counterpart of `!start`).

## Ideas

- [ ] Fade at the end of tracks and on `!skip`; `!playnext` (admin); `!history`; `!sleep <minutes>`.
- [ ] Card: background colors taken from the cover; show that playback is paused.
- [ ] More commands: `!prev`, `!restart`, `!seek`, `!remove`, `!clear`, `!shuffle`, `!loop`, `!card`, `!stop`.
- [ ] Vote to skip; show the next track on the card; web radios.
- [ ] Pause while the bot is alone in the room.
- [ ] Other sources: web radios, YouTube (opt-in, needs `yt-dlp`).

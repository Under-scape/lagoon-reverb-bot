# Plan

## To validate

- [ ] Against a real Lagoon, from a browser: the bot is heard, sound quality and volume are right.
- [ ] Track card in a browser: it displays well, and an admin can take the screen share over.
- [ ] Covers embedded in formats other than mp3 (flac, m4a, ogg, opus).

## In Lagoon (not this repository)

- [ ] `remove_client` (`server/src/mediasoup/router.rs`) does not clear `client_uuid_screen_share`
      nor notify a `STOP`: a sharer who disconnects locks the screen share for non-admins.
- [ ] The `screen_share` `STOP` request does not check that the sender owns the share.

## Ideas

- [ ] Control playback (skip, pause, volume). Lagoon has no text chat, so this needs another channel.
- [ ] Pause while the bot is alone in the room.
- [ ] Other sources: web radio or URLs.

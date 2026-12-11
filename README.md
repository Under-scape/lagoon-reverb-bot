# Lagoon Reverb Bot

A bot that joins a [Lagoon](https://github.com/thedrewen/lagoon) room and plays music in a loop.

It logs in with a regular Lagoon account, then publishes an audio track with
[mediasoup-client](https://mediasoup.org/), using [`@roamhq/wrtc`](https://github.com/WonderInventions/node-webrtc)
as the WebRTC implementation. ffmpeg decodes the files. The bot never listens, so it shows as deafened.

## Lagoon plugin (required)

The bot does not read the chat itself: a small Lagoon plugin spots the commands, and forwards them to
the bot as plugin events, with the author's admin right as the server knows it. The bot sends its
answers back to the plugin, which posts them in the chat under the name Reverb.
**It must be installed on the Lagoon server, or the bot ignores every command.**

1. Copy `lagoon-plugin/reverb/` into the `plugins/` folder of Lagoon (keep its `static/` folder).
2. If the bot's account is not named `reverb` in Lagoon's `config.yaml`, change `BOT_ID` at the top of `plugin.lua`.
3. Restart Lagoon: plugins are never hot-reloaded. The logs show that the plugin `Reverb` is loaded.

The plugin needs a Lagoon version with plugin events in both directions (`client:send_plugin_event` and the `on_plugin_event` hook), client scripts and modals.

## Interface in Lagoon

The plugin's client script (`static/index.js`) adds, for everyone in the room:

- a **mini player** in the Reverb card of the left bar (current track, pause, skip, vote to skip);
- a **🎵 modal**: now playing, volume, the queue; for admins also pause/skip/volume buttons, move or remove
  a queued track, search the library and add a link;
- a **background** of moving bars following the music, behind the central area, or the whole page on mobile (hidden if the
  browser asks for reduced motion).

What a client asks goes through the plugin to the bot as a command, so the rules are the same as in the
chat: only admins can act, and the modal only picks files the bot listed. The texts are in English or French
after the browser's language. The script finds Lagoon's elements by their CSS classes, so a Lagoon redesign
may need `SELECTORS` in `index.js` updated.

## Chat commands

The bot is silent until an admin sends `!start`. Send these as messages. Anyone in the room can use the ones giving information:

| Command | Action |
|:--|:--|
| `!help` | List the commands you can use |
| `!np` | Current track and time |
| `!queue [page]` | Queued tracks, or what comes next, 10 per page |
| `!list [page]` | Every track of the music folder, 10 per page |
| `!search <words>` | Find tracks by file or folder name |
| `!voteskip` | Vote to skip the track: half of the listeners (rounded up) skip it |
| `!volume` | Show the volume |

The others are for **admins only**:

| Command | Action |
|:--|:--|
| `!start` | Start the music (the bot is silent until then) |
| `!skip` | Next track |
| `!previous` | Play the previous track again (library files only) |
| `!pause`, `!resume` | Pause and resume |
| `!volume <0-100>` | Change the volume until restart |
| `!play <words>` | Queue the first track found (20 at most) |
| `!url <link>` | Queue a track from a link, deleted once played |
| `!download <link>` | Save a track from a link into the music folder |

Links must be `http` or `https` on the default port, lead to a public address (redirections
included) and give an audio file of 50 MB at most, within a minute. The formats are those of
the music folder (see Setup), recognized from the content of the file, not from the link.

`!download` names the file after the link and never replaces an existing track. The track joins the
loop at its next round, and `!play` finds it right away. There is no command to delete it.
A link too long for a chat message (about 245 characters) cannot be used.

## Now playing

The bot announces each track in the chat when it starts (through the plugin).

The bot shows a card of the current track through the room's screen share: the embedded
cover (or a placeholder), the title, artist and album from the tags (the file name without a
title), and the progress.

- the share stays open from one track to the next, so non-admins cannot share while the bot plays;
- if someone else is already sharing, the server refuses and only the music plays;
- an admin can take the screen share over at any time; the bot leaves it to them, and asks again
  on the next track. It also asks again if their share ends without ever showing anything.

Set `COVER_STREAM=false` to turn this off.

The bot's account must have `is_admin: false`: the server lets admins take over shares, so the
bot disables the card for an admin account.

If the bot is killed or loses the connection while sharing, Lagoon keeps the screen share
locked for non-admins until Lagoon restarts or an admin starts and stops a share.

## Setup

1. Create an account for the bot in Lagoon's `config.yaml` and restart Lagoon:

   ```yaml
   users:
     reverb:
       display_name: Reverb
       hash_password: <bcrypt hash of the password>
       # The logo shipped with the plugin (once installed), served by Lagoon
       avatar: /plugins/Reverb/logo.png
       is_admin: false
   ```

2. Install the [Lagoon plugin](#lagoon-plugin-required).
3. Copy `.env.dist` to `.env` and fill it in.
4. Put audio files in `music/` (mp3, ogg, opus, webm, flac, wav, m4a, aac; subfolders allowed).

The bot takes one of the room's `MAX_CONNECTED` places.

## Environment variables

| Name | Description | Default |
|:--|:--|:--|
| `LAGOON_URL` | Address of Lagoon (`http://` or `https://`) | `http://localhost:3030` |
| `LAGOON_ID` | Login of the bot's account | *(required)* |
| `LAGOON_PASSWORD` | Password of the bot's account | *(required)* |
| `MUSIC_DIR` | Folder holding the music | `music` |
| `MUSIC_VOLUME` | Output volume at start (`1` is the original level) | `0.4` |
| `MUSIC_SHUFFLE` | `true` to play in random order | `false` |
| `MUSIC_NORMALIZE` | `false` to keep the original loudness of each track | `true` |
| `COVER_STREAM` | `false` to never use the screen share to show the current track | `true` |
| `BOT_LANGUAGE` | Language of the chat answers: `en` or `fr` | `en` |

## Running

Run the commands from the project root. Node.js 22+ is required on the host to install the dependencies.

### Docker

The image only holds ffmpeg and fonts: the project is mounted on `/app`.

```bash
npm install
./run.sh
docker logs -f lagoon-reverb-bot
```

`run.sh` passes its arguments to `docker run`. For a Lagoon on `localhost`, use `./run.sh --network host`.
The container restarts by itself when the connection drops.

It runs as your user, without capabilities, with limited memory and processes, and can only modify
`music/` in the project. A `MUSIC_DIR` elsewhere must be mounted writable for `!download`. Do not run `run.sh` as root. To get the latest security fixes of ffmpeg, rebuild the
image without cache from time to time: `docker buildx build --pull --no-cache -t lagoon-reverb-bot .`

### Without Docker

Requires `ffmpeg`, and `fontconfig` with a font for the card.

```bash
npm install
npm start
```

## Development

```bash
npm test
npm run typecheck
```

## License

[MIT](LICENSE). The card uses the [Sora](https://github.com/sora-xor/sora-font) font, under the
[SIL Open Font License](assets/fonts/OFL.txt).

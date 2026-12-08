# Lagoon Reverb Bot

A bot that joins a [Lagoon](https://github.com/thedrewen/lagoon) room and plays music in a loop.

It logs in with a regular Lagoon account, then publishes an audio track with
[mediasoup-client](https://mediasoup.org/), using [`@roamhq/wrtc`](https://github.com/WonderInventions/node-webrtc)
as the WebRTC implementation. ffmpeg decodes the files. The bot never listens, so it shows as deafened.

## Chat commands

Anyone in the room can send these as messages:

| Command | Action |
|:--|:--|
| `!help` | List the commands |
| `!np` | Current track and time |
| `!skip` | Next track |
| `!pause`, `!resume` | Pause and resume |
| `!search <words>` | Find tracks by file or folder name |
| `!play <words>` | Queue the first track found (20 at most) |
| `!url <link>` | Queue an MP3 from a link (**admins only** by default) |
| `!queue [page]` | Queued tracks, or what comes next, 5 per page |
| `!volume` | Show the volume |
| `!volume <0-100>` | Change it until restart (**admins only**) |

Links must be `http` or `https` on the default port, lead to a public address (redirections
included) and give an MP3 of 50 MB at most, within a minute. The file is deleted once played.
A link too long for a chat message (about 245 characters) cannot be used.

The Lagoon server must support messages. Its web interface may not display them yet.

## Now playing

The bot shows a card of the current track through the room's screen share: the embedded
cover (or a placeholder), the title, artist and album from the tags (the file name without a
title), and the progress.

- the share stays open from one track to the next, so non-admins cannot share while the bot plays;
- if someone else is already sharing, the server refuses and only the music plays;
- an admin can take the screen share over at any time; the bot leaves it to them, and asks again
  on the next track.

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
       avatar: /assets/lagoon.png
       is_admin: false
   ```

2. Copy `.env.dist` to `.env` and fill it in.
3. Put audio files in `music/` (mp3, ogg, opus, flac, wav, m4a, aac; subfolders allowed).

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
| `LINKS_FOR_ALL` | `true` to let everyone use `!url`, not only admins | `false` |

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

It runs as your user, without capabilities, with limited memory and processes, and cannot modify
the project. Do not run `run.sh` as root. To get the latest security fixes of ffmpeg, rebuild the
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

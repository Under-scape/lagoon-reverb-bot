# Lagoon Reverb Bot

A bot that joins a [Lagoon](https://github.com/thedrewen/lagoon) room and plays music in a loop.

It logs in with a regular Lagoon account, then publishes an audio track with
[mediasoup-client](https://mediasoup.org/), using [`@roamhq/wrtc`](https://github.com/WonderInventions/node-webrtc)
as the WebRTC implementation. ffmpeg decodes the files. The bot never listens, so it shows as deafened.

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
| `MUSIC_VOLUME` | Output volume (`1` is the original level) | `0.4` |
| `MUSIC_SHUFFLE` | `true` to play in random order | `false` |

## Running

Run the commands from the project root. Node.js 22+ is required on the host to install the dependencies.

### Docker

The image only holds ffmpeg: the project is mounted on `/app`.

```bash
npm install
./run.sh
docker logs -f lagoon-reverb-bot
```

`run.sh` passes its arguments to `docker run`. For a Lagoon on `localhost`, use `./run.sh --network host`.
The container restarts by itself when the connection drops.

### Without Docker

Requires `ffmpeg`.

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

[MIT](LICENSE)

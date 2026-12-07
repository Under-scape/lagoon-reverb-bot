#!/bin/bash
# Rebuilds the image and (re)starts the bot. Extra arguments are passed to `docker run`,
# e.g. `./run.sh --network host`.
set -e
cd "$(dirname "$0")"
docker buildx build -t lagoon-reverb-bot .
# Stopped first: killing the bot while it shares would lock Lagoon's screen share.
docker stop lagoon-reverb-bot 2>/dev/null || true
docker rm lagoon-reverb-bot 2>/dev/null || true
docker run -d --init --restart unless-stopped --name lagoon-reverb-bot -v "$(pwd)":/app "$@" lagoon-reverb-bot

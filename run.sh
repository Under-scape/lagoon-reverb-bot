#!/bin/bash
# Rebuilds the image and (re)starts the bot. Extra arguments are passed to `docker run`,
# e.g. `./run.sh --network host`.
set -e
cd "$(dirname "$0")"
docker buildx build -t lagoon-reverb-bot .
# Stopped first: killing the bot while it shares would lock Lagoon's screen share.
docker stop lagoon-reverb-bot 2>/dev/null || true
docker rm lagoon-reverb-bot 2>/dev/null || true
# The bot decodes files from links, so it gets as little as possible: no root, no capabilities,
# and a project it cannot modify, except music/ where !download saves tracks. HOME must be writable
# for the tools' caches.
# Created here, otherwise Docker would create it as root.
mkdir -p music
docker run -d --init --restart unless-stopped --name lagoon-reverb-bot \
  --user "$(id -u):$(id -g)" \
  --cap-drop ALL --security-opt no-new-privileges \
  --memory 1g --pids-limit 512 \
  -e HOME=/tmp \
  -v "$(pwd)":/app:ro \
  -v "$(pwd)/music":/app/music \
  "$@" lagoon-reverb-bot

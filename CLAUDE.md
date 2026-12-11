# CLAUDE.md

## Working rules
### Meta

- These rules apply to all projects. In every project, always copy them into the current project's `CLAUDE.md` ("Working rules" section), then add the project-specific rules (stack, commands, architecture). If the project's `CLAUDE.md` does not exist, create it.

### Git

- `develop` is the main development branch; `main` is for production only.
- One task at a time, on a dedicated branch created from `develop` (`feat/<topic>`, `fix/<topic>`, `chore/<topic>`). Never commit directly to `develop` or `main`.
- Once a task is validated: **squash** merge into `develop` (one commit per task), then delete the branch locally and on the remote.
- Commits follow Conventional Commits (`feat:`, `fix:`, `refactor:`…).

### Process

1. The user gives a task; I create the branch and develop it with tests.
2. The user tests and gives feedback, which I apply on the same branch.
3. Never merge or delete the branch before explicit validation from the user.

### Release

- **Fast-forward** merge of `develop` into `main` (`git merge --ff-only develop`), then a semver tag `vX.Y.Z` on that `main` commit. A tag never points to `develop`.
- Update the project version (`package.json` + `package-lock.json`, `Cargo.toml`…) to match the tag (`X.Y.Z` without `v`).
- Strict semver: `PATCH` for fixes, `MINOR` for backward-compatible features, `MAJOR` for breaking changes.
- Never push, tag or merge without an explicit request from the user.

### Quality

- Add tests with new code; update existing ones when behavior changes.
- Run the project checks before considering a task done.
- Readable code: small functions, explicit names, no clever tricks; comment the "why", not the "what".
- Validate all user input on the server side.
- No new dependency unless necessary.

### Behavior

- Do not hesitate to push back if a request looks risky or inconsistent with the architecture: say so and propose an alternative instead of blindly complying.
- For visual work, do not set up anything complex (headless browsers, system libs): reason from the code, then ask for a screenshot or a validation.
- Keep a `PLAN.md` up to date (what remains to be done, with enough context to resume): tick/remove what is done, add new tasks.

### Language

- Everything written in the repository is in English: technical identifiers, code comments, commit messages, `CLAUDE.md`, `PLAN.md`, READMEs, plans and any other docs.
- Text displayed to the application's end users is in the user's current language (i18n, no hard-coded language).
- Conversation with the user is in the user's native language.

## Project

A music bot for [Lagoon](https://github.com/thedrewen/lagoon), checked out at `../lagoon-concept-app`. Node.js 22, TypeScript run by `tsx` (no build step), ffmpeg, `mediasoup-client` on top of `@roamhq/wrtc`.

`README.md` documents the environment variables (template: `.env.dist`). Keep both in sync.

## Commands

```bash
npm install
npm start
npm test            # node:test through tsx, files in test/
npm run typecheck
./run.sh            # rebuild the Docker image and (re)start the bot
```

The Docker image only holds ffmpeg and fonts: the project is bind-mounted on `/app`, so `node_modules` must exist. `run.sh` mounts it read-only and drops privileges: the bot may only write under `/tmp` and `music/`.

## Architecture

`main.ts`: HTTP login (`api.ts`) → WebSocket (`signaling.ts`) → `auth` → send transport (`producer.ts`) → playback loop (`playlist.ts`, `audio.ts`, `track-info.ts`, `card.ts`, `fonts.ts`, `progress.ts`, `cover-share.ts`).

Chat commands: the Lagoon plugin `lagoon-plugin/reverb/plugin.lua` (to install on Lagoon, a copy lives in the production Lagoon folder `~/prod/lagoon/plugins/reverb`: keep both identical) spots them in the chat and sends them to the bot as `plugin_event`s → `chat.ts` → `commands.ts` → `player.ts` (queue, pause, skip, volume). The bot never reads chat messages. The bot answers with a `reply` plugin event (`{ event = "reply", lines }`): the plugin only trusts it from the bot's account and posts it with `router:send_message`, which has no size limit. The bot sends no chat message itself. Answers are in `i18n.ts`: every language there must have every text.

- Interface: the plugin's `client_script` (`lagoon-plugin/reverb/static/index.js`, bump the plugin `version` whenever it changes) shows a mini player in the `#plugin-Reverb` card, a modal and a spectrum background in `.div-container-center` (desktop) or `.div-container-responsive-page` (mobile). Its `action` events go through the plugin's `ACTIONS` whitelist (rate-limited) and reach the bot as `command` events with `reply_to`: the answer is then a private `notice` / `results` event, never a chat message. The bot sends `state` (on every `Player.onChange`) and `spectrum` (`spectrum.ts`, about 14 per second) events, which the plugin broadcasts. Never change Lagoon (`../lagoon-concept-app`) for this. Track names are escaped in the modal (markdown); the interface only ever uses `textContent`.
- The protocol is defined by Lagoon's `server/src/ws/body.rs`. The server closes the connection on invalid requests, and after 30 s of silence.
- `@roamhq/wrtc` provides the WebRTC globals; the mediasoup handler is forced to `Chrome111`.
- ffmpeg outputs 48 kHz stereo PCM, fed to `RTCAudioSource` in exact 10 ms chunks paced by `audio.ts`.
- The card is drawn once per track by ffmpeg as a raw I420 frame; `progress.ts` redraws only the bar and time in memory, following the audio chunks sent.
- Text uses the static Sora weights in `assets/fonts/` (instanced from Lagoon's `Sora-Variable.ttf` with fontTools), and a system font for non-Latin text.
- The card goes through `screen_share` (`START`, then `produce` video, then `STOP`). On an admin takeover the previous sharer gets no `STOP`, only the admin's `START`. The server accepts `STOP` from anyone, so only send it while owning the share. A `STOP` from someone else means our share is gone (the previous sharer is not told otherwise if the taker publishes nothing).
- The share is kept open across tracks: only the picture changes (`CoverShare.show`). It is released on shutdown or when there is nothing to show.
- Lagoon disconnects whoever sends a chat message of 255 bytes or more (this is why the bot sends none), and echoes messages to their sender.
- Chat input is untrusted: it selects among listed files and is never used as a path. Only events whose `plugin` is `Reverb` (filled in by the server) are obeyed. Admin rights come from the server's `author_is_admin`, passed on by the plugin: every command but the informational ones is for admins only (`ADMIN_COMMANDS` in `commands.ts`). A new command goes in `COMMANDS` of the plugin too, else it is never forwarded.
- `!url` and `!download` (`download.ts`) must never reach private addresses: check every redirect and the address actually connected to. A download is named after its content (`audio-format.ts`). Every track is opened with the format of its extension forced (`ffmpeg-input.ts`): use `inputArgs` for any ffmpeg input.
- The bot plays nothing until an admin sends `!start` (`Player.activate`).
- There is no reconnection logic: the process exits and Docker restarts it.
- Logs use the `scope::event > detail` format. Never log the password or the token.

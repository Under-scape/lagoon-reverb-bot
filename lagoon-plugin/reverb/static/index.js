// Interface of the Reverb bot, loaded by Lagoon in every client (`client_script` in plugin.lua).
// Three parts: a mini player in the plugin's card, a modal (player, queue, search) and a background
// following the music. Everything the user can do is sent to the plugin as an `action`: the bot and
// the plugin check the rights again, so hiding a button here is only a convenience.
//
// Lagoon's own markup is only touched through the selectors below. If a Lagoon update changes them,
// the part that depends on them (the card for the buttons, the central area for the background) is simply not shown.

const PLUGIN = "Reverb";
const MODAL_TITLE = "Reverb";
// The desktop view has a central column, the mobile one is a single page.
const SELECTORS = {
    card: `#plugin-${PLUGIN}`,
    cards: ".div-plugin",
    cardName: ".plugin-header h5",
    center: ".div-container-center, .div-container-responsive-page",
    modal: ".div-container-flex-modal",
    modalTitle: ".div-header-medal h2",
};
const QUEUE_PAGE_SIZE = 10;
const VOLUME_STEP = 10;
// Without a new picture of the spectrum for this long, the bars fall back to rest.
const SPECTRUM_TIMEOUT_MS = 300;
const MOUNT_CHECK_MS = 2000;
// Between two tracks the bot has nothing playing for a moment: do not announce it right away.
const IDLE_DELAY_MS = 800;

const TEXTS = {
    en: {
        player: "Player", add: "Add", nothing: "Nothing is playing.", notStarted: "The music has not been started.", offline: "The bot is not connected.", loading: "Loading",
        paused: "Paused", volume: "Volume", queue: "Queue", emptyQueue: "Nothing queued.", position: "Position in the queue", start: "Start", pause: "Pause",
        resume: "Resume", previousTrack: "Previous", skip: "Skip", voteSkip: "Vote to skip", votes: "votes to skip", previous: "‹", next: "›",
        openPlayer: "Open the player", searchLabel: "Search the library, or paste a link", searchPlaceholder: "Words or https://…",
        submit: "Search / Add the link", results: "Results", noResults: "No track found.", searching: "Searching…", first: "Next", remove: "Remove",
    },
    fr: {
        player: "Lecteur", add: "Ajouter", nothing: "Rien n'est en cours de lecture.", notStarted: "La musique n'est pas lancée.", offline: "Le bot n'est pas connecté.", loading: "Chargement",
        paused: "En pause", volume: "Volume", queue: "File d'attente", emptyQueue: "Rien dans la file d'attente.", position: "Position dans la file", start: "Lancer", pause: "Pause",
        resume: "Reprendre", previousTrack: "Précédent", skip: "Passer", voteSkip: "Voter pour passer", votes: "votes pour passer", previous: "‹", next: "›",
        openPlayer: "Ouvrir le lecteur", searchLabel: "Chercher dans la bibliothèque, ou coller un lien", searchPlaceholder: "Des mots ou https://…",
        submit: "Chercher / Ajouter le lien", results: "Résultats", noResults: "Aucun morceau trouvé.", searching: "Recherche…", first: "Ensuite", remove: "Retirer",
    },
};
const text = TEXTS[navigator.language?.toLowerCase().startsWith("fr") ? "fr" : "en"];

const ui = {
    state: null,
    isAdmin: false,
    view: "player",
    queuePage: 0,
    query: "",
    position: "",
    /** @type {{ name: string, path: string }[] | null} */
    results: null,
    notice: "",
    panel: null,
    canvas: null,
    bars: new Array(24).fill(0),
    targets: new Array(24).fill(0),
    lastSpectrum: 0,
};

// ---- Helpers --------------------------------------------------------------------------------

function act(action, argument = "") {
    Plugin.sendPluginEvent({ event: "action", action, argument: String(argument) });
}

function formatTime(seconds) {
    const total = Math.round(seconds);
    return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

// Track names come from file names and tags, and the modal renders markdown: show them literally.
function escapeMarkdown(value) {
    return value.replace(/[\\`*_{}[\]()#+\-.!|<>~&]/g, "\\$&");
}

function looksLikeLink(value) {
    return /^https?:\/\//i.test(value);
}

function el(tag, className, content) {
    const node = document.createElement(tag);
    if (className) { node.className = className; }
    if (content !== undefined) { node.textContent = content; }
    return node;
}

const ICONS = {
    music: { path: "M9 18V6l10-2v12M9 18a3 3 0 1 1-3-3 3 3 0 0 1 3 3zM19 16a3 3 0 1 1-3-3 3 3 0 0 1 3 3z", outline: true },
    play: { path: "M8 5v14l11-7z" },
    pause: { path: "M7 5h4v14H7zM13 5h4v14h-4z" },
    next: { path: "M6 5l9 7-9 7zM17 5h2v14h-2z" },
    previous: { path: "M18 5l-9 7 9 7zM7 5H5v14h2z" },
};

// Inline SVG: the modal only takes text, but the card is plain DOM.
function icon(name) {
    const { path, outline } = ICONS[name];
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", "16");
    svg.setAttribute("height", "16");
    svg.setAttribute("aria-hidden", "true");
    const shape = document.createElementNS("http://www.w3.org/2000/svg", "path");
    shape.setAttribute("d", path);
    shape.setAttribute("fill", outline ? "none" : "currentColor");
    if (outline) {
        shape.setAttribute("stroke", "currentColor");
        shape.setAttribute("stroke-width", "2");
        shape.setAttribute("stroke-linecap", "round");
        shape.setAttribute("stroke-linejoin", "round");
    }
    svg.append(shape);
    return svg;
}

function button(label, onClick, title) {
    const node = el("button", "reverb-button");
    node.append(label);
    if (title) { node.title = title; }
    node.addEventListener("click", onClick);
    return node;
}

// ---- Mini player ----------------------------------------------------------------------------

function buildPanel() {
    const panel = el("div", "reverb-panel");
    panel.append(el("div", "reverb-title"), el("div", "reverb-meta"), el("div", "reverb-controls"));
    return panel;
}

function renderPanel() {
    const { panel, state } = ui;
    if (!panel) { return; }
    const [title, meta, controls] = panel.children;
    title.textContent = state?.current?.title ?? idleText(state);
    const parts = [];
    if (state?.paused) { parts.push(text.paused); }
    if (state) { parts.push(`${text.volume} ${state.volume}%`); }
    if (state?.skipVotes) { parts.push(`${state.skipVotes} ${text.votes}`); }
    meta.textContent = parts.join(" · ");
    controls.replaceChildren(...panelButtons());
}

// What to say when no track plays.
function idleText(state) {
    if (!state) { return text.offline; }
    if (state.loading) { return `${text.loading}: ${state.loading}`; }
    return state.active ? text.nothing : text.notStarted;
}

function panelButtons() {
    const { state } = ui;
    const buttons = [button(icon("music"), () => openModal("player"), text.openPlayer)];
    if (!state) { return buttons; }
    if (ui.isAdmin && !state.active) { buttons.push(button(withLabel("play", text.start), () => act("start"))); }
    if (ui.isAdmin && state.active) { buttons.push(button(icon("previous"), () => act("previous"), text.previousTrack)); }
    if (ui.isAdmin && state.current) {
        buttons.push(button(icon(state.paused ? "play" : "pause"), () => act(state.paused ? "resume" : "pause"), state.paused ? text.resume : text.pause));
        buttons.push(button(icon("next"), () => act("skip"), text.skip));
    } else if (state.current) {
        buttons.push(button(icon("next"), () => act("voteskip"), text.voteSkip));
    }
    return buttons;
}

function withLabel(name, label) {
    const content = el("span", "reverb-icon-label");
    content.append(icon(name), label);
    return content;
}

// The desktop view gives the card an id, the mobile one does not: it is found by the plugin's name.
function findCard() {
    const byId = document.querySelector(SELECTORS.card);
    if (byId) { return byId; }
    return [...document.querySelectorAll(SELECTORS.cards)].find((card) => card.querySelector(SELECTORS.cardName)?.textContent?.trim() === PLUGIN) ?? null;
}

// The buttons live in the plugin's card and nowhere else: without the card, nothing is shown.
function mountPanel() {
    if (!ui.panel) { ui.panel = buildPanel(); renderPanel(); }
    const card = findCard();
    const target = card?.querySelector(".div-plugin-container-padding") ?? card;
    if (target && ui.panel.parentElement !== target) { target.append(ui.panel); }
}

// ---- Modal ----------------------------------------------------------------------------------

function openModal(view) {
    ui.view = view;
    ui.notice = "";
    ui.results = null;
    renderModal();
}

// The host tells nothing when the user closes the modal: never reopen one that is gone, or another plugin's.
function ourModalIsOpen() {
    return document.querySelector(`${SELECTORS.modal} ${SELECTORS.modalTitle}`)?.textContent?.trim() === MODAL_TITLE;
}

// Lagoon's modal has no class of ours: mark it, to compact its buttons on small screens.
function markModal() {
    const modal = document.querySelector(SELECTORS.modal);
    modal?.classList.toggle("reverb-modal", ourModalIsOpen());
}

function renderModal() {
    const compo = [tabs(), ...(ui.notice ? [{ type: "text", content: `*${escapeMarkdown(ui.notice)}*` }] : [])];
    const modal = ui.view === "add" && ui.isAdmin ? addView(compo) : playerView(compo);
    Plugin.sendModal(MODAL_TITLE, modal);
    // Angular draws the modal a moment later.
    setTimeout(markModal, 50);
}

function refreshModal() {
    if (ourModalIsOpen()) { renderModal(); }
}

function tabs() {
    const tab = (view, label) => ({ type: "button", title: ui.view === view ? `• ${label}` : label, on_click: () => openModal(view) });
    const content = ui.isAdmin ? [tab("player", text.player), tab("add", text.add)] : [tab("player", text.player)];
    return { type: "button_section", content };
}

function playerView(compo) {
    const { state } = ui;
    if (!state) { return { compo: [...compo, { type: "text", content: escapeMarkdown(text.offline) }] }; }
    compo.push({ type: "text", content: nowPlayingText(state) });
    if (ui.isAdmin) { compo.push(adminControls(state)); } else if (state.current) { compo.push(voteControl(state)); }
    compo.push({ type: "text", content: `**${text.queue}**` });
    compo.push(...queueElements(state));
    return { compo };
}

function nowPlayingText(state) {
    if (!state.current) { return escapeMarkdown(idleText(state)); }
    const duration = state.current.duration ? ` (${formatTime(state.current.duration)})` : "";
    const status = state.paused ? ` — ${text.paused}` : "";
    return `**${escapeMarkdown(state.current.title)}**${escapeMarkdown(duration)}${status}\n\n${text.volume}: ${state.volume}%`;
}

function voteControl(state) {
    const label = state.skipVotes ? `${text.voteSkip} (${state.skipVotes})` : text.voteSkip;
    return { type: "button", title: label, on_click: () => act("voteskip") };
}

function adminControls(state) {
    const volume = (delta) => () => act("volume", Math.max(0, Math.min(100, state.volume + delta)));
    const content = [];
    if (!state.active) { content.push({ type: "button", title: text.start, on_click: () => act("start") }); }
    if (state.active) { content.push({ type: "button", title: text.previousTrack, on_click: () => act("previous") }); }
    if (state.current) {
        content.push({ type: "button", title: state.paused ? text.resume : text.pause, on_click: () => act(state.paused ? "resume" : "pause") });
        content.push({ type: "button", title: text.skip, on_click: () => act("skip") });
    }
    content.push({ type: "button", title: `−${VOLUME_STEP}`, on_click: volume(-VOLUME_STEP) });
    content.push({ type: "button", title: `+${VOLUME_STEP}`, on_click: volume(VOLUME_STEP) });
    return { type: "button_section", content };
}

function queueElements(state) {
    if (state.queue.length === 0) { return [{ type: "text", content: escapeMarkdown(text.emptyQueue) }]; }
    const pages = Math.ceil(state.queue.length / QUEUE_PAGE_SIZE);
    ui.queuePage = Math.min(ui.queuePage, pages - 1);
    const first = ui.queuePage * QUEUE_PAGE_SIZE;
    const elements = [queueText(state.queue.slice(first, first + QUEUE_PAGE_SIZE), first)];
    if (pages > 1) { elements.push(pager(pages)); }
    if (ui.isAdmin) { elements.push(...queueActions()); }
    return elements;
}

function queueText(names, offset) {
    return { type: "text", content: names.map((name, index) => `${offset + index + 1}. ${escapeMarkdown(name)}`).join("\n") };
}

// One field and two buttons rather than two buttons per track: a long queue would fill a phone's screen.
function queueActions() {
    const run = (action) => () => {
        if (!/^\d{1,3}$/.test(ui.position)) { return; }
        act(action, ui.position);
        ui.position = "";
    };
    return [
        { type: "input", label: text.position, placeholder: "1", value: ui.position, on_change: (event) => { ui.position = event.target.value.trim(); } },
        { type: "button_section", content: [
            { type: "button", title: text.first, on_click: run("first") },
            { type: "button", title: text.remove, on_click: run("remove") },
        ] },
    ];
}

function pager(pages) {
    const go = (delta) => () => { ui.queuePage = (ui.queuePage + delta + pages) % pages; renderModal(); };
    return {
        type: "button_section",
        content: [
            { type: "button", title: text.previous, on_click: go(-1) },
            { type: "button", title: `${ui.queuePage + 1} / ${pages}` },
            { type: "button", title: text.next, on_click: go(1) },
        ],
    };
}

function addView(compo) {
    compo.push({
        type: "input", label: text.searchLabel, placeholder: text.searchPlaceholder, value: ui.query,
        on_change: (event) => { ui.query = event.target.value.trim(); },
    });
    compo.push(...resultElements());
    return { compo, submit_label: text.submit, on_submit: submitSearch };
}

function submitSearch() {
    if (!ui.query) { return; }
    if (looksLikeLink(ui.query)) {
        act("url", ui.query);
        ui.query = "";
    } else {
        ui.results = [];
        ui.notice = text.searching;
        act("find", ui.query);
    }
    renderModal();
}

function resultElements() {
    if (ui.results === null) { return []; }
    if (ui.results.length === 0 && ui.notice !== text.searching) { return [{ type: "text", content: escapeMarkdown(text.noResults) }]; }
    const rows = ui.results.map((track) => ({ type: "button", title: `+ ${track.name}`, on_click: () => act("playfile", track.path) }));
    return rows.length ? [{ type: "text", content: `**${text.results}**` }, ...rows] : [];
}

// ---- Background -----------------------------------------------------------------------------

const prefersLessMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches === true;

function mountCanvas() {
    if (prefersLessMotion()) { return; }
    const center = document.querySelector(SELECTORS.center);
    if (!center) { return; }
    if (!ui.canvas) { ui.canvas = el("canvas", "reverb-background"); }
    if (ui.canvas.parentElement !== center) {
        // A stacking context of its own keeps the canvas behind the content but above the page.
        center.style.isolation = "isolate";
        // The canvas is placed against this element.
        if (getComputedStyle(center).position === "static") { center.style.position = "relative"; }
        center.prepend(ui.canvas);
    }
}

function onSpectrum(bands) {
    if (!Array.isArray(bands) || bands.length !== ui.targets.length) { return; }
    ui.targets = bands.map((band) => (Number.isFinite(band) ? Math.max(0, Math.min(100, band)) / 100 : 0));
    ui.lastSpectrum = performance.now();
}

function drawBackground(now) {
    requestAnimationFrame(drawBackground);
    const { canvas } = ui;
    if (!canvas?.isConnected) { return; }
    const resting = now - ui.lastSpectrum > SPECTRUM_TIMEOUT_MS || ui.state?.paused;
    ui.bars = ui.bars.map((bar, index) => bar + ((resting ? 0 : ui.targets[index]) - bar) * (resting ? 0.08 : 0.35));
    paintBars(canvas);
}

function paintBars(canvas) {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(canvas.clientWidth * ratio), height = Math.round(canvas.clientHeight * ratio);
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const context = canvas.getContext("2d");
    context.clearRect(0, 0, width, height);
    const slot = width / ui.bars.length;
    const gradient = context.createLinearGradient(0, height, 0, 0);
    gradient.addColorStop(0, "rgba(120, 140, 255, 0.55)");
    gradient.addColorStop(1, "rgba(190, 120, 255, 0.05)");
    context.fillStyle = gradient;
    ui.bars.forEach((bar, index) => {
        const barHeight = bar * height * 0.8;
        context.fillRect(index * slot + slot * 0.15, height - barHeight, slot * 0.7, barHeight);
    });
}

// ---- Styles ---------------------------------------------------------------------------------

const STYLE = `
.reverb-panel { margin-top: 10px; display: flex; flex-direction: column; gap: 6px; }
.reverb-title { font-weight: 600; font-size: 0.9em; overflow-wrap: anywhere; }
.reverb-meta { opacity: 0.7; font-size: 0.85em; }
.reverb-icon-label { display: inline-flex; align-items: center; gap: 6px; }
.reverb-button { display: inline-flex; align-items: center; justify-content: center; }
.reverb-controls { display: flex; flex-wrap: wrap; gap: 6px; }
.reverb-button { cursor: pointer; padding: 4px 10px; border-radius: 8px; border: 1px solid rgba(255, 255, 255, 0.2); background: rgba(255, 255, 255, 0.08); color: inherit; font: inherit; }
.reverb-button:hover { background: rgba(255, 255, 255, 0.18); }
@media (max-width: 1023px) {
  .reverb-modal .div-content-medal { gap: 4px; }
  .reverb-modal .div-content-medal button { padding: 6px 8px !important; min-height: 0 !important; font-size: 12px !important; line-height: 1.2 !important; }
  .reverb-modal .div-content-medal .buttons { flex-wrap: wrap; gap: 4px; }
  .reverb-modal .div-content-medal p { font-size: 13px !important; }
}
.reverb-background { position: absolute; inset: 0; width: 100%; height: 100%; z-index: -1; pointer-events: none; }
`;

// ---- Plugin ---------------------------------------------------------------------------------

function keepMounted() {
    mountPanel();
    markModal();
    mountCanvas();
}

let idleTimer;

function showState(state) {
    ui.state = state;
    renderPanel();
    refreshModal();
}

function applyState(state) {
    clearTimeout(idleTimer);
    const between = state.active && !state.current && !state.loading;
    if (between && ui.state?.current) {
        idleTimer = setTimeout(() => showState(state), IDLE_DELAY_MS);
    } else {
        showState(state);
    }
}

function handleEvent(content) {
    switch (content?.event) {
        case "session": ui.isAdmin = content.is_admin === true; renderPanel(); refreshModal(); break;
        case "state": applyState(content); break;
        case "spectrum": onSpectrum(content.bands); break;
        case "notice": ui.notice = Array.isArray(content.lines) ? content.lines.join(" ") : ""; refreshModal(); break;
        case "results": ui.results = Array.isArray(content.tracks) ? content.tracks : []; ui.notice = ""; refreshModal(); break;
    }
}

export const Plugin = {
    identifier: PLUGIN,
    onEnable() {
        document.head.append(Object.assign(document.createElement("style"), { textContent: STYLE }));
        keepMounted();
        // Angular redraws the page: put the panel and the background back when they are dropped.
        setInterval(keepMounted, MOUNT_CHECK_MS);
        requestAnimationFrame(drawBackground);
        // Asked now rather than sent at connection: the server's event could come before this script is loaded.
        Plugin.sendPluginEvent({ event: "hello" });
    },
    onPluginEvent: handleEvent,
};

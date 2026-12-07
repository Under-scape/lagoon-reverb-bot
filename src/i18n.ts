const en = {
    help: "Commands: !help !np !skip !pause !resume !search <words> !play <words> !queue !volume <0-100> (admins)",
    unknown: "Unknown command, see !help",
    nothingPlaying: "Nothing is playing.",
    nowPlaying: (title: string, time: string) => `Now playing: ${title} (${time})`,
    paused: "Paused.",
    alreadyPaused: "Already paused.",
    resumed: "Resumed.",
    notPaused: "Not paused.",
    skipped: (title: string) => `Skipped: ${title}`,
    missingWords: "Add some words, e.g. !play love",
    noMatch: "No track matches.",
    matches: (count: number) => `${count} track(s) found:`,
    queued: (title: string, position: number) => `Queued #${position}: ${title}`,
    otherMatches: (count: number) => `${count} other(s) match, add words to be precise.`,
    queueFull: "The queue is full.",
    queue: "Queue:",
    upNext: "Up next:",
    emptyQueue: "Nothing queued.",
    volume: (percent: number) => `Volume: ${percent}%`,
    invalidVolume: "The volume goes from 0 to 100.",
    adminOnly: "Only admins can do that.",
};

export type Messages = typeof en;

const fr: Messages = {
    help: "Commandes : !help !np !skip !pause !resume !search <mots> !play <mots> !queue !volume <0-100> (admins)",
    unknown: "Commande inconnue, voir !help",
    nothingPlaying: "Rien n'est en cours de lecture.",
    nowPlaying: (title, time) => `En cours : ${title} (${time})`,
    paused: "En pause.",
    alreadyPaused: "Déjà en pause.",
    resumed: "Reprise.",
    notPaused: "La lecture n'est pas en pause.",
    skipped: (title) => `Morceau passé : ${title}`,
    missingWords: "Ajoute des mots, par exemple !play love",
    noMatch: "Aucun morceau ne correspond.",
    matches: (count) => `${count} morceau(x) trouvé(s) :`,
    queued: (title, position) => `Ajouté en position ${position} : ${title}`,
    otherMatches: (count) => `${count} autre(s) correspondent, précise avec plus de mots.`,
    queueFull: "La file d'attente est pleine.",
    queue: "File d'attente :",
    upNext: "À suivre :",
    emptyQueue: "Rien dans la file d'attente.",
    volume: (percent) => `Volume : ${percent} %`,
    invalidVolume: "Le volume va de 0 à 100.",
    adminOnly: "Réservé aux admins.",
};

export const LANGUAGES = { en, fr };
export type Language = keyof typeof LANGUAGES;

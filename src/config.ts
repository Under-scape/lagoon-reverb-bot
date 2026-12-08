import { Language, LANGUAGES } from "./i18n";

export type Config = {
    url: string;
    id: string;
    password: string;
    musicDir: string;
    volume: number;
    shuffle: boolean;
    normalize: boolean;
    coverStream: boolean;
    language: Language;
    linksForAll: boolean;
};

export function readConfig(env: NodeJS.ProcessEnv): Config {
    return {
        url: readUrl(env.LAGOON_URL || "http://localhost:3030"),
        id: readRequired(env, "LAGOON_ID"),
        password: readRequired(env, "LAGOON_PASSWORD"),
        musicDir: env.MUSIC_DIR || "music",
        volume: readVolume(env.MUSIC_VOLUME || "0.4"),
        shuffle: env.MUSIC_SHUFFLE === "true",
        normalize: env.MUSIC_NORMALIZE !== "false",
        coverStream: env.COVER_STREAM !== "false",
        language: readLanguage(env.BOT_LANGUAGE || "en"),
        linksForAll: env.LINKS_FOR_ALL === "true",
    };
}

function readRequired(env: NodeJS.ProcessEnv, name: string): string {
    const value = env[name];
    if (!value) { throw new Error(`${name} is required.`); }
    return value;
}

function readUrl(value: string): string {
    const url = new URL(value);
    if (url.protocol !== "http:" && url.protocol !== "https:") {
        throw new Error("LAGOON_URL must start with http:// or https://.");
    }
    return url.origin;
}

function readVolume(value: string): number {
    const volume = Number(value);
    if (!Number.isFinite(volume) || volume < 0) { throw new Error("MUSIC_VOLUME must be a positive number."); }
    return volume;
}

function readLanguage(value: string): Language {
    if (!Object.hasOwn(LANGUAGES, value)) {
        throw new Error(`BOT_LANGUAGE must be one of: ${Object.keys(LANGUAGES).join(", ")}.`);
    }
    return value as Language;
}

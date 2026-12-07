import { execFile } from "node:child_process";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const run = promisify(execFile);

// Sora is the font of Lagoon. Static weights, as ffmpeg cannot pick one in a variable font.
const sora = (style: string) => fileURLToPath(new URL(`../assets/fonts/Sora-${style}.ttf`, import.meta.url));

export const SORA_REGULAR = sora("Regular");
const SORA_BOLD = sora("Bold");

/** Returns the font file to write a text with. */
export async function fontFor(text: string, bold: boolean): Promise<string> {
    // Sora only has Latin letters, and ffmpeg does not fall back to another font by itself.
    if (/^[\p{Script=Latin}\p{Script=Common}\p{Script=Inherited}]*$/u.test(text)) {
        return bold ? SORA_BOLD : SORA_REGULAR;
    }
    return systemFont(bold ? "Sans:style=Bold" : "Sans");
}

// The font option of ffmpeg ignores the style, so the file is looked up here.
export async function systemFont(pattern: string): Promise<string> {
    const { stdout } = await run("fc-match", ["--format=%{file}", pattern]);
    return stdout;
}

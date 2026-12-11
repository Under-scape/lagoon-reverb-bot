import { CHANNELS, SAMPLE_RATE } from "./audio";

export const BANDS = 24;
const WINDOW = 1024;
const MIN_HZ = 40;
const MAX_HZ = 16_000;
// Quietest level shown, in dB relative to full scale: below it a band reads 0.
const FLOOR_DB = -70;

/** Keeps the latest mono samples and measures how loud each band of frequencies is. */
export class SpectrumAnalyzer {

    private window = new Float32Array(WINDOW);

    /** Feeds interleaved stereo samples. */
    push(samples: Int16Array) {
        const available = Math.floor(samples.length / CHANNELS);
        const frames = Math.min(available, WINDOW);
        const first = available - frames;
        this.window.copyWithin(0, frames);
        for (let i = 0; i < frames; i++) {
            const left = samples[(first + i) * CHANNELS], right = samples[(first + i) * CHANNELS + 1];
            this.window[WINDOW - frames + i] = (left + right) / 2 / 32768;
        }
    }

    /** One integer from 0 to 100 per band. */
    bands(): number[] {
        const real = Float32Array.from(this.window, (sample, index) => sample * hann(index));
        const imaginary = new Float32Array(WINDOW);
        fft(real, imaginary);
        return bandLevels(real, imaginary);
    }
}

function hann(index: number): number {
    return 0.5 - 0.5 * Math.cos(2 * Math.PI * index / (WINDOW - 1));
}

/** In-place radix-2 FFT. */
export function fft(real: Float32Array, imaginary: Float32Array) {
    const size = real.length;
    for (let i = 1, j = 0; i < size; i++) {
        let bit = size >> 1;
        for (; j & bit; bit >>= 1) { j ^= bit; }
        j ^= bit;
        if (i < j) {
            [real[i], real[j]] = [real[j], real[i]];
            [imaginary[i], imaginary[j]] = [imaginary[j], imaginary[i]];
        }
    }
    for (let length = 2; length <= size; length <<= 1) {
        const angle = -2 * Math.PI / length;
        for (let start = 0; start < size; start += length) {
            for (let k = 0; k < length / 2; k++) {
                const cos = Math.cos(angle * k), sin = Math.sin(angle * k);
                const a = start + k, b = a + length / 2;
                const re = real[b] * cos - imaginary[b] * sin;
                const im = real[b] * sin + imaginary[b] * cos;
                real[b] = real[a] - re; imaginary[b] = imaginary[a] - im;
                real[a] += re; imaginary[a] += im;
            }
        }
    }
}

// Log-spaced bands, like the ear hears: bass would otherwise fit in a single bar.
function bandLevels(real: Float32Array, imaginary: Float32Array): number[] {
    const binHz = SAMPLE_RATE / WINDOW;
    const ratio = (MAX_HZ / MIN_HZ) ** (1 / BANDS);
    return Array.from({ length: BANDS }, (_, band) => {
        const from = Math.max(1, Math.floor(MIN_HZ * ratio ** band / binHz));
        const to = Math.max(from + 1, Math.floor(MIN_HZ * ratio ** (band + 1) / binHz));
        let peak = 0;
        for (let bin = from; bin < to; bin++) { peak = Math.max(peak, Math.hypot(real[bin], imaginary[bin])); }
        // A full-scale sine under a Hann window reads WINDOW / 4.
        const decibels = 20 * Math.log10(peak / (WINDOW / 4) + 1e-9);
        return Math.round(100 * Math.min(1, Math.max(0, (decibels - FLOOR_DB) / -FLOOR_DB)));
    });
}

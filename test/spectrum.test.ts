import { test } from "node:test";
import assert from "node:assert/strict";
import { SAMPLE_RATE } from "../src/audio";
import { BANDS, fft, SpectrumAnalyzer } from "../src/spectrum";

function stereoSine(hertz: number, frames: number, amplitude = 0.8): Int16Array {
    const samples = new Int16Array(frames * 2);
    for (let frame = 0; frame < frames; frame++) {
        samples.fill(Math.round(Math.sin(2 * Math.PI * hertz * frame / SAMPLE_RATE) * amplitude * 32767), frame * 2, frame * 2 + 2);
    }
    return samples;
}

test("finds the frequency of a pure tone in the FFT", () => {
    const size = 64;
    const real = Float32Array.from({ length: size }, (_, i) => Math.sin(2 * Math.PI * 5 * i / size));
    const imaginary = new Float32Array(size);

    fft(real, imaginary);

    const magnitudes = Array.from(real, (value, i) => Math.hypot(value, imaginary[i]!));
    assert.equal(magnitudes.indexOf(Math.max(...magnitudes.slice(0, size / 2))), 5);
});

test("shows silence as zero everywhere", () => {
    const analyzer = new SpectrumAnalyzer();
    analyzer.push(new Int16Array(2048));

    assert.deepEqual(analyzer.bands(), new Array(BANDS).fill(0));
});

test("puts a tone in the band of its pitch, within 0 to 100", () => {
    const analyzer = new SpectrumAnalyzer();
    const bassBefore = analyzer.bands();
    analyzer.push(stereoSine(100, 1024));
    const bass = analyzer.bands();
    analyzer.push(stereoSine(8000, 1024));
    const treble = analyzer.bands();

    assert.equal(bassBefore.every((band) => band === 0), true);
    assert.equal(bass.every((band) => band >= 0 && band <= 100 && Number.isInteger(band)), true);
    assert.ok(bass.indexOf(Math.max(...bass)) < BANDS / 3);
    assert.ok(treble.indexOf(Math.max(...treble)) > BANDS / 2);
});

test("keeps only the latest samples", () => {
    const analyzer = new SpectrumAnalyzer();
    analyzer.push(stereoSine(100, 480));
    analyzer.push(new Int16Array(2 * 4096));

    assert.deepEqual(analyzer.bands(), new Array(BANDS).fill(0));
});

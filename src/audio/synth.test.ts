import { describe, expect, it } from 'vitest';
import { encodeWav, renderNotes, SAMPLE_RATE, SFX, toDataUri } from './synth';

describe('synth', () => {
  it('renders the right number of samples, silent for rests', () => {
    const s = renderNotes([
      { freq: 440, dur: 0.1 },
      { freq: 0, dur: 0.05 },
    ]);
    expect(s.length).toBe(Math.round(0.1 * SAMPLE_RATE) + Math.round(0.05 * SAMPLE_RATE));
    expect(s.slice(Math.round(0.1 * SAMPLE_RATE)).every((x) => x === 0)).toBe(true);
    expect(Math.max(...s)).toBeGreaterThan(1000);
  });

  it('writes a valid WAV header', () => {
    const bytes = encodeWav(new Int16Array(10));
    const text = (a: number, b: number) => String.fromCharCode(...bytes.slice(a, b));
    expect(text(0, 4)).toBe('RIFF');
    expect(text(8, 12)).toBe('WAVE');
    expect(text(36, 40)).toBe('data');
    expect(bytes.length).toBe(44 + 20);
  });

  it('every sound effect encodes to a data URI', () => {
    for (const notes of Object.values(SFX)) {
      expect(toDataUri(encodeWav(renderNotes(notes)))).toMatch(/^data:audio\/wav;base64,UklGR/);
    }
  });
});

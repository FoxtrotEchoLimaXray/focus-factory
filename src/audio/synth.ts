/**
 * Tiny tone synthesizer producing WAV files as data URIs. Placeholder sound
 * effects without shipping audio assets; replace with real files later.
 */

export interface Note {
  /** Hz; 0 = silence. */
  freq: number;
  /** Seconds. */
  dur: number;
}

export const SAMPLE_RATE = 22050;

/** Render notes back to back as 16-bit mono PCM samples. */
export function renderNotes(notes: Note[], sampleRate = SAMPLE_RATE): Int16Array {
  const total = notes.reduce((n, note) => n + Math.round(note.dur * sampleRate), 0);
  const out = new Int16Array(total);
  let i = 0;
  for (const { freq, dur } of notes) {
    const len = Math.round(dur * sampleRate);
    const attack = Math.min(len, Math.round(0.005 * sampleRate));
    for (let k = 0; k < len; k++, i++) {
      if (freq === 0) continue;
      const t = k / sampleRate;
      // quick attack, exponential decay: a soft "blip"
      const env = (k < attack ? k / attack : 1) * Math.exp((-4 * k) / len);
      // sine plus a little 2nd harmonic for a chiptune-ish tone
      const s = Math.sin(2 * Math.PI * freq * t) * 0.8 + Math.sin(4 * Math.PI * freq * t) * 0.2;
      out[i] = Math.round(s * env * 0.6 * 32767);
    }
  }
  return out;
}

/** Wrap PCM samples in a WAV container. */
export function encodeWav(samples: Int16Array, sampleRate = SAMPLE_RATE): Uint8Array {
  const dataBytes = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataBytes);
  const v = new DataView(buf);
  const str = (off: number, s: string) => {
    for (let k = 0; k < s.length; k++) v.setUint8(off + k, s.charCodeAt(k));
  };
  str(0, 'RIFF');
  v.setUint32(4, 36 + dataBytes, true);
  str(8, 'WAVE');
  str(12, 'fmt ');
  v.setUint32(16, 16, true); // fmt chunk size
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, 1, true); // mono
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true); // byte rate
  v.setUint16(32, 2, true); // block align
  v.setUint16(34, 16, true); // bits per sample
  str(36, 'data');
  v.setUint32(40, dataBytes, true);
  for (let k = 0; k < samples.length; k++) v.setInt16(44 + k * 2, samples[k], true);
  return new Uint8Array(buf);
}

export function toDataUri(bytes: Uint8Array): string {
  let bin = '';
  for (let k = 0; k < bytes.length; k += 0x8000) {
    bin += String.fromCharCode(...bytes.subarray(k, k + 0x8000));
  }
  return `data:audio/wav;base64,${btoa(bin)}`;
}

export const SFX = {
  focusDone: [
    { freq: 523, dur: 0.12 },
    { freq: 659, dur: 0.12 },
    { freq: 784, dur: 0.35 },
  ],
  breakDone: [
    { freq: 784, dur: 0.12 },
    { freq: 659, dur: 0.12 },
    { freq: 523, dur: 0.35 },
  ],
  start: [{ freq: 880, dur: 0.06 }],
  build: [
    { freq: 330, dur: 0.06 },
    { freq: 494, dur: 0.09 },
  ],
  error: [
    { freq: 196, dur: 0.1 },
    { freq: 0, dur: 0.03 },
    { freq: 185, dur: 0.14 },
  ],
} satisfies Record<string, Note[]>;

export type SfxName = keyof typeof SFX;

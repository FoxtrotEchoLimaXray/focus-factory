import { Howl } from 'howler';
import type { Prefs } from '../sim/world';
import { encodeWav, renderNotes, SFX, toDataUri, type SfxName } from './synth';

/** Plays the placeholder effects. Howler unlocks audio on the first user tap. */
export class SoundPlayer {
  private readonly howls = new Map<SfxName, Howl>();

  play(name: SfxName, prefs: Prefs): void {
    if (!prefs.sound || prefs.volume <= 0) return;
    let howl = this.howls.get(name);
    if (!howl) {
      howl = new Howl({ src: [toDataUri(encodeWav(renderNotes(SFX[name])))], format: ['wav'] });
      this.howls.set(name, howl);
    }
    howl.volume(prefs.volume);
    howl.play();
  }
}

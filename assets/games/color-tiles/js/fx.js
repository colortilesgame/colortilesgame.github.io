// Sound and haptics. Both are off the critical path: the AudioContext is created lazily on the first
// sound that is actually played (always inside a user gesture), and nothing loads at startup.
// Rencana 8.5: sound defaults to off; vibration is 10 ms for a hit and 30 ms for a miss.

const TONES = {
  hit: [[660, 0.06], [880, 0.08]],
  miss: [[180, 0.14]],
  clear: [[523, 0.07], [659, 0.07], [784, 0.12]],
  end: [[440, 0.1], [330, 0.1], [262, 0.18]],
};

export function createFx({ sound, haptic }) {
  let ctx = null;
  let broken = false;
  const fx = {
    sound,
    haptic,

    /** kind: 'hit' | 'miss' | 'clear' | 'end' */
    play(kind) {
      if (!fx.sound || broken) return;
      try {
        if (!ctx) {
          const Ctor = window.AudioContext || window.webkitAudioContext;
          if (!Ctor) { broken = true; return; }
          ctx = new Ctor();
        }
        if (ctx.state === 'suspended') ctx.resume();
        let at = ctx.currentTime;
        for (const [freq, length] of TONES[kind]) {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = kind === 'miss' ? 'square' : 'sine';
          osc.frequency.value = freq;
          gain.gain.setValueAtTime(0.0001, at);
          gain.gain.exponentialRampToValueAtTime(0.12, at + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
          osc.connect(gain).connect(ctx.destination);
          osc.start(at);
          osc.stop(at + length + 0.02);
          at += length;
        }
      } catch {
        broken = true;
      }
    },

    /** kind: 'hit' | 'miss' */
    buzz(kind) {
      if (!fx.haptic || typeof navigator.vibrate !== 'function') return;
      try { navigator.vibrate(kind === 'miss' ? 30 : 10); } catch { /* not allowed here */ }
    },
  };
  return fx;
}

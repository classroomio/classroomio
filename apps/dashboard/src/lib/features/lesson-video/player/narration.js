/**
 * Narration clocks. The player timeline is driven by the voice: each driver advances the beat-local
 * time so strokes follow the words actually being spoken.
 */

/** Recorded/cloud TTS: one audio clip per say with word timestamps. The audio element is the master clock. */
export class AudioDriver {
  constructor() {
    this.log = [];
    this.kind = 'audio';
    this.cur = null;
    this.starting = false;
    this.blocked = false;
  }

  clipFor(beat) {
    if (!beat.audio) return null;

    if (!beat.audio.el) {
      const el = new Audio(beat.audio.url);
      el.preload = 'auto';
      el.addEventListener('playing', () => {
        if (this.cur === el) this.starting = false;
      });
      beat.audio.el = el;
    }
    return beat.audio.el;
  }

  preload(beat) {
    if (beat) this.clipFor(beat);
  }

  drive(beat, local, dt) {
    const clip = beat.kind === 'say' ? this.clipFor(beat) : null;
    if (!clip || local >= beat.narrDur - 0.03) {
      this.stop();
      return local + dt;
    }
    if (this.cur !== clip) {
      this.stop();
      this.cur = clip;
      this.log.push({ line: beat.src, wall: Date.now(), offset: local });
      this.start(clip, local);
      return local + dt;
    }
    if (clip.paused || this.starting) {
      if (clip.paused && !this.starting && !clip.ended) this.start(clip, local);
      return local + dt;
    }
    const t = clip.currentTime;
    if (Math.abs(t - local) > 0.35) return local + dt;

    return Math.max(local, t);
  }

  start(clip, local) {
    this.starting = true;
    try {
      clip.currentTime = Math.max(0, local);
    } catch {}
    const p = clip.play();
    if (p && p.catch)
      p.catch(() => {
        this.starting = false;
        this.blocked = true;
      });
  }

  stop() {
    if (this.cur) {
      this.cur.pause();
      this.cur = null;
      this.log.push({ stop: Date.now() });
    }
    this.starting = false;
  }

  pause() {
    this.stop();
  }

  seek() {
    this.stop();
  }
}

/** Browser speechSynthesis fallback: words are estimated, then corrected by boundary events when the voice sends them. */
export class SpeechDriver {
  constructor(onWord) {
    this.kind = 'speech';
    this.onWord = onWord;
    this.beat = null;
    this.speaking = false;
    this.boundaries = false;
    this.lastWord = -1;
    this.holdSince = 0;
    this.available = typeof speechSynthesis !== 'undefined';
    this.voice = null;
    if (this.available) {
      const pick = () => {
        const voices = speechSynthesis.getVoices();
        this.voice =
          voices.find((v) => /en[-_]US/i.test(v.lang) && /natural|google|samantha|aria|jenny/i.test(v.name)) ||
          voices.find((v) => /^en/i.test(v.lang)) ||
          voices[0] ||
          null;
      };
      pick();
      speechSynthesis.addEventListener?.('voiceschanged', pick);
    }
  }

  get hasVoice() {
    return this.available && speechSynthesis.getVoices().length > 0;
  }

  preload() {}

  speakFrom(beat, local) {
    speechSynthesis.cancel();
    const words = beat.words;
    let j = words.findIndex((w) => w.t1 > local);
    if (j < 0) {
      this.speaking = false;
      return;
    }

    const offset = words[j].cs;
    const u = new SpeechSynthesisUtterance(beat.text.slice(offset));
    if (this.voice) u.voice = this.voice;
    u.lang = this.voice?.lang || 'en-US';
    u.rate = 1;
    u.onboundary = (e) => {
      if (e.name && e.name !== 'word') return;
      if (this.beat !== beat) return;

      const ci = e.charIndex + offset;
      let wi = words.findIndex((w) => w.cs <= ci && ci < w.ce + 1);
      if (wi < 0) wi = words.findIndex((w) => w.cs >= ci);
      if (wi < 0) return;

      this.boundaries = true;
      this.lastWord = wi;
      this.onWord(beat, words[wi].t0);
    };
    u.onend = () => {
      if (this.beat === beat) this.speaking = false;
    };
    u.onerror = () => {
      if (this.beat === beat) this.speaking = false;
    };
    this.speaking = true;
    this.lastWord = j - 1;
    this.boundaries = false;
    this.holdSince = 0;
    speechSynthesis.speak(u);
  }

  drive(beat, local, dt, now) {
    if (!this.available || beat.kind !== 'say') {
      if (this.beat && this.beat !== beat) this.stop();
      return local + dt;
    }
    if (this.beat !== beat) {
      this.beat = beat;
      this.speakFrom(beat, local);
      return local + dt;
    }
    let next = local + dt;
    if (this.speaking && this.boundaries) {
      const upcoming = beat.words[this.lastWord + 1];
      if (upcoming && next > upcoming.t0 + 0.3) next = Math.max(local, upcoming.t0 + 0.3);
    }
    if (this.speaking && next >= beat.narrDur - 0.05) {
      if (!this.holdSince) this.holdSince = now;
      if (now - this.holdSince < 3000) next = Math.min(next, beat.narrDur - 0.05);
    }
    return next;
  }

  stop() {
    if (this.available) speechSynthesis.cancel();
    this.speaking = false;
    this.beat = null;
  }

  pause() {
    this.stop();
  }

  seek() {
    this.stop();
  }
}

import { ScriptModel, estimateWords, scheduleBeat, timedWords } from './model.js';
import { SceneBuilder, H, W } from './layout.js';
import { Board, THEMES } from './render.js';
import { AudioDriver, SpeechDriver } from './narration.js';

const WIPE = 0.6;

function easeInOut(t) {
  return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;
}

function base64ToUrl(base64, mimeType) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);

  return URL.createObjectURL(new Blob([bytes], { type: mimeType }));
}

/**
 * Plays a streamed scene script on a board, driven by the narration clock.
 *
 * Lines arrive from the server as each step closes and clips arrive right after their
 * `say`, so playback starts on the first complete beat and later scenes are scheduled
 * as they land. The audio clip is the clock; the browser voice is the fallback.
 */
export class LessonVideoEngine {
  constructor({ svg, theme = 'chalk', onState = () => {} }) {
    this.board = new Board(svg);
    this.themeKey = THEMES[theme] ? theme : 'chalk';
    this.theme = THEMES[this.themeKey];
    this.onState = onState;
    this.model = null;
    this.builders = [];
    this.elements = new Map();
    this.clips = new Map();
    this.clipUrls = new Map();
    this.audioDriver = new AudioDriver();
    this.speechDriver = new SpeechDriver((beat, wordTime) => {
      if (this.phase !== 'playing') return;

      const target = beat.start + wordTime;
      if (target > this.time && target - this.time < 1.5) this.time = target;
    });
    this.driver = this.audioDriver;
    this.time = 0;
    this.phase = 'idle';
    this.lastTip = null;
    this.lastNow = 0;
    this.raf = 0;
    this.captionState = { text: '', words: [], index: -1 };
    this.board.setTheme(this.theme);
    this.tick = this.tick.bind(this);
  }

  reset() {
    this.stopClock();
    this.model = null;
    this.builders = [];
    this.elements.clear();
    this.clips.clear();
    for (const url of this.clipUrls.values()) URL.revokeObjectURL(url);
    this.clipUrls.clear();
    this.time = 0;
    this.phase = 'idle';
    this.lastTip = null;
    this.captionState = { text: '', words: [], index: -1 };
    this.driver.stop();
    this.board.setTheme(this.theme);
  }

  setTheme(key) {
    if (!THEMES[key]) return;

    this.themeKey = key;
    this.theme = THEMES[key];
    this.board.setTheme(this.theme);
    if (this.model) this.rebuildAll();
    this.emit();
  }

  setVoice(kind) {
    this.driver.stop();
    this.driver = kind === 'speech' ? this.speechDriver : this.audioDriver;
    this.emit();
  }

  begin() {
    this.reset();
    this.model = new ScriptModel();
    this.phase = 'buffering';
    this.startClock();
    this.emit();
  }

  ingestLine(line) {
    if (!this.model) return;

    const entry = this.model.ingest(JSON.stringify(line));
    this.integrate(entry);
    this.refresh();
  }

  addClip(clip) {
    this.clips.set(clip.segmentIndex, clip);
    this.refresh();
  }

  finish() {
    if (!this.model) return;

    this.model.closeBeat();
    this.model.done = true;
    this.refresh();
  }

  get duration() {
    return this.readyEnd();
  }

  play() {
    if (!this.model) return;

    if (this.phase === 'ended') this.seek(0);
    this.phase = 'playing';
    this.emit();
  }

  pause() {
    if (this.phase === 'playing') this.phase = 'paused';
    this.driver.pause();
    this.emit();
  }

  toggle() {
    if (this.phase === 'playing') this.pause();
    else this.play();
  }

  seek(time) {
    this.driver.seek();
    this.time = Math.max(0, Math.min(time, this.readyEnd()));
    if (this.phase === 'ended' && this.time < this.readyEnd()) this.phase = 'paused';
    this.rebuildAll();
    this.emit();
  }

  destroy() {
    this.stopClock();
    this.driver.stop();
    if (this.speechDriver.available) speechSynthesis.cancel();
    for (const url of this.clipUrls.values()) URL.revokeObjectURL(url);
    this.clipUrls.clear();
  }

  startClock() {
    if (this.raf) return;

    this.lastNow = 0;
    this.raf = requestAnimationFrame(this.tick);
  }

  stopClock() {
    if (this.raf) cancelAnimationFrame(this.raf);
    this.raf = 0;
  }

  tick(now) {
    this.raf = requestAnimationFrame(this.tick);
    const dt = Math.min(0.1, (now - (this.lastNow || now)) / 1000);
    this.lastNow = now;

    const end = this.readyEnd();
    if (this.phase === 'buffering' && end > this.time + 0.02) this.phase = 'playing';

    if (this.phase === 'playing') {
      const beatIndex = this.beatAt(this.time);
      if (beatIndex >= 0) {
        const beat = this.model.beats[beatIndex];
        const local = this.driver.drive(beat, this.time - beat.start, dt, now);
        this.time = beat.start + local;
        const next = this.model.beats[beatIndex + 1];
        if (next && next.ready) this.driver.preload(next);
      }
      if (this.time >= end) {
        this.time = end;
        this.driver.stop();
        this.phase = this.allReady() ? 'ended' : 'buffering';
      }
    }

    this.paint(now);
  }

  builderFor(scene) {
    if (!this.builders[scene.idx]) {
      const builder = new SceneBuilder(scene, this.theme);
      this.builders[scene.idx] = builder;
      for (const chrome of builder.chrome) {
        chrome.beat = scene.firstBeat;
        this.board.mount(scene, chrome);
      }
    }

    return this.builders[scene.idx];
  }

  integrate(entry) {
    const obj = entry.obj;
    if (entry.status === 'rejected' || !obj) return;

    if (obj.t === 'scene' || obj.t === 'clear') {
      this.builderFor(this.model.scene);
      return;
    }

    if (obj.t === 'say' || !('_beat' in obj)) return;

    const beat = this.model.beats[obj._beat];
    try {
      const element = this.builderFor(beat.scene).add(obj);
      element.beat = obj._beat;
      this.elements.set(obj.id, element);
      this.board.mount(beat.scene, element);
    } catch (error) {
      this.model.dropOp(obj, `layout: ${error.message}`);
    }
  }

  clipFor(beat) {
    if (beat.kind !== 'say' || beat.lineIdx == null) return null;

    const saysBefore = this.model.lines
      .slice(0, beat.lineIdx + 1)
      .filter((line) => line.obj && line.obj.t === 'say').length;

    return this.clips.get(saysBefore - 1) ?? null;
  }

  audioFor(clip) {
    if (!this.clipUrls.has(clip.segmentIndex)) {
      this.clipUrls.set(clip.segmentIndex, base64ToUrl(clip.audioBase64, clip.mimeType));
    }

    return this.clipUrls.get(clip.segmentIndex);
  }

  narrationFor(beat) {
    const clip = this.clipFor(beat);
    if (clip && clip.words && clip.words.length > 0) {
      const words = timedWords(
        beat.text,
        clip.words.map((word) => [word.cs, word.ce, word.t0 / 1000, word.t1 / 1000])
      );

      beat.audio = { url: this.audioFor(clip), dur: clip.durationMs / 1000 };

      return { words, dur: clip.durationMs / 1000 };
    }

    beat.audio = null;

    return estimateWords(beat.text);
  }

  ensureDrawing(beat) {
    if (beat.kind !== 'say' || beat.ops.length || beat.autoFilled) return;

    beat.autoFilled = true;
    const builder = this.builders[beat.scene.idx];
    const last = builder?.list.filter((element) => element.kind === 'write').at(-1);
    if (!last) return;

    const op = { t: 'highlight', id: `_auto${beat.i}`, target: last.id, _beat: beat.i, _auto: true };
    beat.ops.push(op);
    beat.scene.ops.push(op);
    this.integrate({ obj: op, status: 'ok' });
  }

  refresh() {
    if (!this.model) return;

    let previous = null;
    const playing = this.phase === 'playing' || this.phase === 'paused' || this.phase === 'ended';

    for (const beat of this.model.beats) {
      if (!beat.ready) {
        if (beat.kind === 'scene' && !beat.closed) break;
        if (beat.kind === 'say') {
          beat.narr = this.narrationFor(beat);
          if (!beat.narr) break;
        }
        if (beat.closed) this.ensureDrawing(beat);
        this.scheduleInto(beat, playing && this.time >= beat.start ? this.time - beat.start : -1);
        beat.ready = true;
      } else if (beat.ops.length !== beat.opCount || beat.closed !== beat.wasClosed) {
        if (beat.closed) this.ensureDrawing(beat);
        this.scheduleInto(beat, playing && this.time >= beat.start ? this.time - beat.start : -1);
      }

      beat.start = previous ? previous.start + previous.dur : 0;
      previous = beat;
    }

    if (this.phase === 'idle' && this.model.beats.length > 0) this.startClock();
    this.emit();
  }

  scheduleInto(beat, keepBefore) {
    scheduleBeat(beat, this.elements, beat.narr, beat.i === 0, keepBefore);
    beat.opCount = beat.ops.length;
    beat.wasClosed = beat.closed;
    for (const item of beat.items) item.el.item = item;
  }

  rebuildAll() {
    this.board.setTheme(this.theme);
    this.elements.clear();
    this.builders = [];
    this.lastTip = null;
    if (!this.model) return;

    for (const scene of this.model.scenes) {
      this.builderFor(scene);
      for (const op of [...scene.ops]) this.integrate({ obj: op, status: 'ok' });
    }

    let previous = null;
    for (const beat of this.model.beats) {
      if (!beat.ready) break;

      if (beat.kind === 'say') beat.narr = this.narrationFor(beat);
      beat.items = [];
      this.scheduleInto(beat, -1);
      beat.start = previous ? previous.start + previous.dur : 0;
      previous = beat;
    }
  }

  readyEnd() {
    if (!this.model) return 0;

    let end = 0;
    for (const beat of this.model.beats) {
      if (!beat.ready) break;
      end = beat.start + beat.dur;
    }

    return end;
  }

  allReady() {
    return Boolean(this.model) && this.model.done && this.model.beats.every((beat) => beat.ready);
  }

  beatAt(time) {
    if (!this.model) return -1;

    let index = -1;
    for (const beat of this.model.beats) {
      if (!beat.ready || beat.start > time) break;
      index = beat.i;
    }

    return index;
  }

  paint(now) {
    const beatIndex = this.beatAt(this.time);
    const beats = this.model?.beats ?? [];
    const beat = beats[beatIndex];
    const local = beat ? this.time - beat.start : 0;
    const outgoing =
      beat && beat.kind === 'scene' && beatIndex > 0 && local < WIPE && beats[beatIndex - 1].scene !== beat.scene
        ? beats[beatIndex - 1].scene
        : null;

    for (const scene of this.model?.scenes ?? [])
      this.board.showScene(scene, scene === beat?.scene || scene === outgoing);

    if (beatIndex < 0) {
      this.board.setPen(null);
      this.board.setWipe(null);
      this.updateCaption(null, 0);
      this.emit(now);

      return;
    }

    const scene = beat.scene;
    if (outgoing) {
      this.paintScene(outgoing, beatIndex - 1, Infinity);
      this.board.setWipe(outgoing, (local / WIPE) * (W + 120) - 60);
    } else {
      this.board.setWipe(null);
    }

    const tip = this.paintScene(scene, beatIndex, local);
    const cameraY = this.board.sceneNode(scene).camY;
    if (tip) {
      this.lastTip = { pos: tip, at: this.time };
      this.board.setPen(tip, cameraY);
    } else if (this.lastTip && this.time - this.lastTip.at < 0.7 && this.time >= this.lastTip.at) {
      this.board.setPen([this.lastTip.pos[0] + 6, this.lastTip.pos[1] - 4, true], cameraY);
    } else {
      this.board.setPen(null);
    }

    this.updateCaption(beat, local);
    this.emit(now);
  }

  paintScene(scene, beatIndex, local) {
    const builder = this.builders[scene.idx];
    if (!builder) return null;

    let tip = null;
    let camera = 0;
    for (const element of builder.list) {
      let fraction = 0;
      if (element.beat < beatIndex) fraction = 1;
      else if (element.beat === beatIndex && element.item) {
        fraction = Math.min(1, Math.max(0, (local - element.item.s) / (element.item.e - element.item.s)));
      }
      if (local === Infinity && element.beat <= beatIndex) fraction = 1;

      const touch = this.board.setProgress(element, fraction);
      if (touch && fraction < 1) tip = touch;
      if (fraction > 0 && element.item) {
        const needed = Math.max(0, element.bbox.y1 - (H - 120));
        if (needed > 0) {
          const since = element.beat < beatIndex ? 10 : local - element.item.s;
          camera = Math.max(camera, needed * easeInOut(Math.min(1, Math.max(0, since / 0.7))));
        }
      }
    }

    this.board.setCamera(scene, camera);

    return tip;
  }

  updateCaption(beat, local) {
    if (!beat || beat.kind !== 'say') {
      this.captionState = { text: '', words: [], index: -1 };
      return;
    }

    let index = -1;
    for (let i = 0; i < beat.words.length; i += 1) {
      if (beat.words[i].t0 <= local) index = i;
    }

    this.captionState = { text: beat.text, words: beat.words, index };
  }

  emit(now = 0) {
    this.onState({
      phase: this.phase,
      time: this.time,
      duration: this.readyEnd(),
      done: this.allReady(),
      theme: this.themeKey,
      voice: this.driver === this.speechDriver ? 'speech' : 'audio',
      caption: this.captionState,
      now
    });
  }
}

// @ts-check
// Sonidos del juego sintetizados con Web Audio (sin archivos ni música con derechos de autor).
// Interruptor general por dispositivo, encendido por defecto. Si el anfitrión deja audios propios en
// public/audio/ y los nombra en public/audio/sounds.json, se usan esos en lugar de los sintetizados.

const KEY = 'bingoLlatas.sound';
const MANIFEST = '/audio/sounds.json';
/** Nombres de los sonidos (también las claves de sounds.json). */
export const SOUND_NAMES = /** @type {const} */ (['spin', 'drop', 'bingo', 'valid', 'falso', 'fanfare']);
/** Solo archivos sencillos dentro de /audio/ (nada de rutas ni otros sitios). */
const FILE_RE = /^[\w-]+\.(mp3|ogg|wav|m4a|webm)$/i;

/** @typedef {typeof SOUND_NAMES[number]} SoundName */

export function createSound() {
  let enabled = true;
  try {
    enabled = localStorage.getItem(KEY) !== 'off';
  } catch {
    // sin almacenamiento: encendido
  }
  /** @type {AudioContext | null} */
  let ctx = null;
  /** @type {GainNode | null} */
  let master = null;
  /** @type {AudioBuffer | null} */
  let noise = null;
  /** @type {Partial<Record<SoundName, string>>} */
  let files = {};
  /** @type {Partial<Record<SoundName, AudioBuffer>>} */
  const buffers = {};

  // Audios propios (opcional). Si el archivo no existe o falla, se queda el sintetizado.
  fetch(MANIFEST)
    .then((r) => (r.ok ? r.json() : {}))
    .then((m) => {
      for (const name of SOUND_NAMES) {
        const f = m?.[name];
        if (typeof f === 'string' && FILE_RE.test(f)) files[name] = `/audio/${f}`;
      }
      if (ctx) loadFiles();
    })
    .catch(() => {});

  function loadFiles() {
    for (const [name, url] of Object.entries(files)) {
      if (buffers[/** @type {SoundName} */ (name)]) continue;
      fetch(url)
        .then((r) => (r.ok ? r.arrayBuffer() : Promise.reject()))
        .then((data) => ctx?.decodeAudioData(data))
        .then((buf) => {
          if (buf) buffers[/** @type {SoundName} */ (name)] = buf;
        })
        .catch(() => {});
    }
  }

  // Los navegadores exigen un gesto del usuario antes de sonar: se "desbloquea" con el primer toque.
  function unlock() {
    if (!ctx) {
      const AC = window.AudioContext ?? /** @type {any} */ (window).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      noise = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.1), ctx.sampleRate);
      const data = noise.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      loadFiles();
    }
    if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  }
  for (const ev of ['pointerdown', 'keydown', 'touchend']) window.addEventListener(ev, unlock, { passive: true });

  /** @returns {[AudioContext, GainNode] | null} */
  function ready() {
    if (!enabled || !ctx || !master || ctx.state !== 'running') return null;
    return [ctx, master];
  }

  /**
   * Nota con envolvente sencilla.
   * @param {AudioContext} ac @param {AudioNode} out
   * @param {{ freq: number, at: number, dur: number, type?: OscillatorType, gain?: number, to?: number, attack?: number }} n
   */
  function tone(ac, out, { freq, at, dur, type = 'sine', gain = 0.3, to, attack = 0.01 }) {
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, at);
    if (to) o.frequency.exponentialRampToValueAtTime(to, at + dur);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(gain, at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
    o.connect(g).connect(out);
    o.start(at);
    o.stop(at + dur + 0.05);
  }

  /** @param {AudioContext} ac @param {AudioNode} out @param {number} at @param {number} [gain] */
  function click(ac, out, at, gain = 0.25) {
    if (!noise) return;
    const src = ac.createBufferSource();
    src.buffer = noise;
    const bp = ac.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200 + Math.random() * 1500;
    bp.Q.value = 3;
    const g = ac.createGain();
    g.gain.setValueAtTime(gain, at);
    g.gain.exponentialRampToValueAtTime(0.0001, at + 0.04);
    src.connect(bp).connect(g).connect(out);
    src.start(at, Math.random() * 0.05, 0.05);
  }

  /** @param {SoundName} name @param {number} [maxMs] */
  function playFile(name, maxMs) {
    const r = ready();
    const buf = buffers[name];
    if (!r || !buf) return false;
    const [ac, out] = r;
    const src = ac.createBufferSource();
    src.buffer = buf;
    src.connect(out);
    src.start();
    if (maxMs) src.stop(ac.currentTime + maxMs / 1000);
    return true;
  }

  /** Sintetizadores: cada uno recibe el contexto, la salida y el momento de empezar. */
  const synth = {
    /** Bolitas chocando dentro de la jaula, cada vez más despacio. @param {number} ms */
    spin(ac, out, t0, ms = 2500) {
      let t = 0;
      let gap = 0.035;
      while (t < ms / 1000 - 0.1) {
        click(ac, out, t0 + t, 0.18 + Math.random() * 0.12);
        t += gap * (0.7 + Math.random() * 0.6);
        gap *= 1.045;
      }
    },
    /** La bola cae ("toc") y suena un adorno de cristal. */
    drop(ac, out, t0) {
      tone(ac, out, { freq: 160, to: 70, at: t0, dur: 0.18, gain: 0.5 });
      tone(ac, out, { freq: 1568, at: t0 + 0.06, dur: 0.9, gain: 0.18 });
      tone(ac, out, { freq: 2352, at: t0 + 0.06, dur: 0.6, gain: 0.08 });
    },
    /** Campana de mano, tres toques. */
    bingo(ac, out, t0) {
      for (const k of [0, 0.22, 0.44]) {
        for (const [ratio, g] of [[1, 0.28], [2.76, 0.1], [5.4, 0.05]]) {
          tone(ac, out, { freq: 880 * ratio, at: t0 + k, dur: 1.1, gain: g, attack: 0.003 });
        }
      }
    },
    /** Dos notas que suben. */
    valid(ac, out, t0) {
      tone(ac, out, { freq: 1047, at: t0, dur: 0.25, type: 'triangle', gain: 0.25 });
      tone(ac, out, { freq: 1568, at: t0 + 0.14, dur: 0.45, type: 'triangle', gain: 0.25 });
    },
    /** "Wa-wa" suave (bingo falso). */
    falso(ac, out, t0) {
      tone(ac, out, { freq: 392, to: 349, at: t0, dur: 0.35, type: 'triangle', gain: 0.25 });
      tone(ac, out, { freq: 330, to: 262, at: t0 + 0.38, dur: 0.6, type: 'triangle', gain: 0.25 });
    },
    /** Fanfarria de ganador: arpegio y acorde final. */
    fanfare(ac, out, t0) {
      const lp = ac.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 2600;
      lp.connect(out);
      const notes = [392, 523, 659, 784];
      notes.forEach((f, i) => tone(ac, lp, { freq: f, at: t0 + i * 0.13, dur: 0.2, type: 'sawtooth', gain: 0.12 }));
      for (const f of [523, 659, 784, 1047]) tone(ac, lp, { freq: f, at: t0 + 0.55, dur: 1.4, type: 'sawtooth', gain: 0.08, attack: 0.03 });
    },
  };

  /** @param {SoundName} name @param {number} [arg] */
  function play(name, arg) {
    if (playFile(name, name === 'spin' ? arg : undefined)) return;
    const r = ready();
    if (!r) return;
    const [ac, out] = r;
    /** @type {any} */ (synth)[name](ac, out, ac.currentTime + 0.02, arg);
  }

  return {
    get enabled() {
      return enabled;
    },
    /** @param {boolean} on */
    setEnabled(on) {
      enabled = on;
      try {
        localStorage.setItem(KEY, on ? 'on' : 'off');
      } catch {
        // sin almacenamiento: vale para esta visita
      }
      if (on) {
        unlock();
        // Pequeña confirmación al encender.
        setTimeout(() => play('valid'), 50);
      }
    },
    /** @param {number} ms */
    spin: (ms) => play('spin', ms),
    drop: () => play('drop'),
    bingo: () => play('bingo'),
    valid: () => play('valid'),
    falso: () => play('falso'),
    fanfare: () => play('fanfare'),
  };
}

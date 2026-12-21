// @ts-check
// Voz sintética opcional (speechSynthesis). Preferencia de cada dispositivo; apagada por defecto.
// El anfitrión canta en la videollamada: esto es solo una ayuda.
import { es } from '../i18n/es.js';
import { WILD_BALL, letterFor } from '../shared/constants.js';

const KEY = 'bingoLlatas.voice';

export function createVoice() {
  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  let enabled = false;
  try {
    enabled = supported && localStorage.getItem(KEY) === 'on';
  } catch {
    // sin almacenamiento: queda apagada
  }

  /** Voz en español si el dispositivo tiene alguna. */
  function pickVoice() {
    const voices = speechSynthesis.getVoices();
    return (
      voices.find((v) => v.lang.toLowerCase() === 'es-ve') ??
      voices.find((v) => v.lang.toLowerCase().startsWith('es-4')) ?? // es-419: español de Latinoamérica
      voices.find((v) => v.lang.toLowerCase().startsWith('es')) ??
      null
    );
  }

  /** @param {string} text */
  function say(text) {
    if (!supported) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const v = pickVoice();
    if (v) u.voice = v;
    u.lang = v?.lang ?? 'es-ES';
    u.rate = 0.95;
    speechSynthesis.speak(u);
  }

  return {
    supported,
    get enabled() {
      return enabled;
    },
    /** Se llama desde un clic (los navegadores exigen un gesto del usuario para hablar). @param {boolean} on */
    setEnabled(on) {
      enabled = supported && on;
      try {
        localStorage.setItem(KEY, enabled ? 'on' : 'off');
      } catch {
        // ignorar
      }
      if (enabled) say(es.voice.enabled);
      else if (supported) speechSynthesis.cancel();
    },
    /** @param {number} ball */
    speakBall(ball) {
      if (!enabled) return;
      if (ball === WILD_BALL) return say(es.voice.wild);
      const letter = letterFor(ball);
      say(es.voice.ball(/** @type {Record<string, string>} */ (es.voice.letters)[letter] ?? letter, ball));
    },
  };
}

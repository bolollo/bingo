// @ts-check
// Mantiene la pantalla encendida mientras la página está visible (Screen Wake Lock API).
// Donde no existe (navegadores antiguos) no hace nada. El navegador la suelta al ocultar la página,
// así que se vuelve a pedir al volver.

/** @type {WakeLockSentinel | null} */
let sentinel = null;
let wanted = false;

async function request() {
  if (!wanted || sentinel || document.visibilityState !== 'visible' || !('wakeLock' in navigator)) return;
  try {
    sentinel = await navigator.wakeLock.request('screen');
    sentinel.addEventListener('release', () => (sentinel = null));
  } catch {
    // denegado (batería baja, permisos): la pantalla se apagará como siempre
  }
}

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') request();
});

/** @param {boolean} on true mientras se está en una sala */
export function keepScreenOn(on) {
  wanted = on;
  if (on) request();
  else if (sentinel) {
    sentinel.release().catch(() => {});
    sentinel = null;
  }
}

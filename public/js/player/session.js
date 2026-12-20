// @ts-check
// Sesión del jugador guardada en el navegador (una por sala), para reconectar al recargar.
const PREFIX = 'bingoLlatas.session.';
const LAST_ROOM = 'bingoLlatas.lastRoom';

/** @typedef {{ token: string, name: string }} Session */

/** @param {string} code @returns {Session | null} */
export function loadSession(code) {
  try {
    const s = JSON.parse(localStorage.getItem(PREFIX + code) ?? 'null');
    return s && typeof s.token === 'string' && typeof s.name === 'string' ? s : null;
  } catch {
    return null;
  }
}

/** @param {string} code @param {Session} session */
export function saveSession(code, session) {
  try {
    localStorage.setItem(PREFIX + code, JSON.stringify(session));
    localStorage.setItem(LAST_ROOM, code);
  } catch {
    // modo privado sin almacenamiento: se juega igual, pero sin reconexión tras recargar
  }
}

/** @param {string} code */
export function clearSession(code) {
  try {
    localStorage.removeItem(PREFIX + code);
    if (localStorage.getItem(LAST_ROOM) === code) localStorage.removeItem(LAST_ROOM);
  } catch {
    // nada que limpiar
  }
}

export function lastRoom() {
  try {
    return localStorage.getItem(LAST_ROOM) ?? '';
  } catch {
    return '';
  }
}

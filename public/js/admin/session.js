// @ts-check
// Sesión del anfitrión en sessionStorage: sobrevive a recargar la pestaña, no a cerrarla del todo.
const TOKEN_KEY = 'bingoLlatas.admin';
const ROOM_KEY = 'bingoLlatas.adminRoom';

/** @returns {{ token: string, exp: number } | null} */
export function loadAdmin() {
  try {
    const s = JSON.parse(sessionStorage.getItem(TOKEN_KEY) ?? 'null');
    if (!s || typeof s.token !== 'string' || typeof s.exp !== 'number' || s.exp <= Date.now()) return null;
    return s;
  } catch {
    return null;
  }
}

/** @param {{ token: string, exp: number }} s */
export function saveAdmin(s) {
  try {
    sessionStorage.setItem(TOKEN_KEY, JSON.stringify(s));
  } catch {
    // sin almacenamiento: la sesión dura lo que dure la página
  }
}

export function clearAdmin() {
  try {
    sessionStorage.removeItem(TOKEN_KEY);
    sessionStorage.removeItem(ROOM_KEY);
  } catch {
    // nada que limpiar
  }
}

export function loadAdminRoom() {
  try {
    return sessionStorage.getItem(ROOM_KEY) ?? '';
  } catch {
    return '';
  }
}

/** @param {string} code */
export function saveAdminRoom(code) {
  try {
    if (code) sessionStorage.setItem(ROOM_KEY, code);
    else sessionStorage.removeItem(ROOM_KEY);
  } catch {
    // ignorar
  }
}

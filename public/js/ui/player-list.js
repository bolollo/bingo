// @ts-check
// Lista de jugadores (conectados primero). Solo textContent: los nombres son datos de usuario.
import { es } from '../i18n/es.js';

/** @typedef {{ id: string, name: string, isHost: boolean, connected: boolean, cardCount: number }} PublicPlayer */

/**
 * @param {HTMLElement} list    <ul> donde pintar
 * @param {HTMLElement} counter  elemento para "N de M conectados"
 * @param {PublicPlayer[]} players
 * @param {{ meId?: string | null, onKick?: (p: PublicPlayer) => void }} [opts]
 */
export function renderPlayerList(list, counter, players, { meId = null, onKick } = {}) {
  const on = players.filter((p) => p.connected).length;
  counter.textContent = es.lobby.playersCount(on, players.length);
  const sorted = [...players].sort((a, b) => Number(b.connected) - Number(a.connected));

  list.replaceChildren(
    ...sorted.map((p) => {
      const li = document.createElement('li');
      li.className = 'player';
      li.dataset.connected = String(p.connected);
      if (p.id === meId) li.dataset.me = 'true';

      const dot = document.createElement('span');
      dot.className = 'player__dot';
      dot.title = p.connected ? es.lobby.connected : es.lobby.disconnected;

      const name = document.createElement('span');
      name.className = 'player__name';
      name.textContent = (p.isHost ? '👑 ' : '') + p.name;

      const sr = document.createElement('span');
      sr.className = 'visually-hidden';
      sr.textContent = `${p.isHost ? es.lobby.host + ', ' : ''}${p.connected ? es.lobby.connected : es.lobby.disconnected}`;

      li.append(dot, name, sr);
      if (p.cardCount > 0) {
        const cards = document.createElement('span');
        cards.className = 'player__cards';
        cards.textContent = es.lobby.cardCount(p.cardCount);
        cards.title = es.lobby.cardCountLabel(p.cardCount);
        cards.setAttribute('aria-label', es.lobby.cardCountLabel(p.cardCount));
        li.append(cards);
      }
      if (p.id === meId) {
        const you = document.createElement('span');
        you.className = 'player__tag';
        you.textContent = es.lobby.you;
        li.append(you);
      }
      if (onKick && !p.isHost) {
        const kick = document.createElement('button');
        kick.type = 'button';
        kick.className = 'btn btn--small btn--ghost player__action';
        kick.textContent = es.admin.kick;
        kick.setAttribute('aria-label', es.admin.kickLabel(p.name));
        kick.addEventListener('click', () => onKick(p));
        li.append(kick);
      }
      return li;
    })
  );
}

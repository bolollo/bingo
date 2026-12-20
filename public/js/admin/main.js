// @ts-check
// PROVISIONAL (Fase 1): crear salas de prueba. En la Fase 2 se convierte en el panel con login.
import { es } from '../i18n/es.js';
import { applyI18n } from '../ui/i18n-dom.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

const createBtn = /** @type {HTMLButtonElement} */ ($('create-btn'));
const errorEl = $('create-error');
const created = $('created');
const codeEl = $('created-code');
const linkInput = /** @type {HTMLInputElement} */ ($('created-link'));
const copyBtn = $('copy-btn');
const openLink = /** @type {HTMLAnchorElement} */ ($('open-link'));

applyI18n(es);

createBtn.addEventListener('click', async () => {
  createBtn.disabled = true;
  createBtn.textContent = es.devAdmin.creating;
  errorEl.textContent = '';
  try {
    const res = await fetch('/api/dev/room', { method: 'POST' });
    if (res.status === 404) throw new Error(es.devAdmin.disabled);
    const data = await res.json();
    if (!res.ok || !data.ok) throw new Error(es.devAdmin.failed);
    const link = `${location.origin}/?sala=${data.code}`;
    codeEl.textContent = data.code;
    linkInput.value = link;
    openLink.href = link;
    created.hidden = false;
  } catch (e) {
    errorEl.textContent = e instanceof Error && e.message ? e.message : es.devAdmin.failed;
  } finally {
    createBtn.disabled = false;
    createBtn.textContent = es.devAdmin.create;
  }
});

copyBtn.addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(linkInput.value);
  } catch {
    linkInput.select(); // sin permiso de portapapeles: al menos dejarlo seleccionado
  }
  copyBtn.textContent = es.devAdmin.copied;
  setTimeout(() => (copyBtn.textContent = es.devAdmin.copy), 1500);
});

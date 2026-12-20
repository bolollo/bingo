// @ts-check
import { es } from '../i18n/es.js';

/** @param {string} id */
const $ = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

$('subtitle').textContent = es.tagline;
$('coming-soon').textContent = es.comingSoon;
$('footer').textContent = es.footer;

const status = $('health');
const statusText = $('health-text');
statusText.textContent = es.health.checking;

fetch('/api/health', { cache: 'no-store' })
  .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
  .then((data) => {
    if (!data.ok) throw new Error('health');
    status.dataset.state = 'ok';
    statusText.textContent = es.health.ok;
  })
  .catch(() => {
    status.dataset.state = 'error';
    statusText.textContent = es.health.error;
  });

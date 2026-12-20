// @ts-check
// Rellena los elementos con data-i18n="ruta.de.texto" usando el diccionario.

/**
 * @param {Record<string, any>} dict
 * @param {ParentNode} [root]
 */
export function applyI18n(dict, root = document) {
  for (const el of root.querySelectorAll('[data-i18n]')) {
    const path = /** @type {HTMLElement} */ (el).dataset.i18n ?? '';
    const value = path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), dict);
    if (typeof value === 'string') el.textContent = value;
  }
}

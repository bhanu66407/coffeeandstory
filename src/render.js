import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const escapeHtml = (value) => String(value).replace(/[&<>"']/g, (c) => ESCAPES[c]);

const lookup = (data, path) => path.split('.').reduce((value, key) => value?.[key], data);

/**
 * Tiny template renderer for the files in views/:
 *   {{> name}}            another file from views/ (include the extension for art, e.g. art/hero.svg)
 *   {{{ name }}}          trusted HTML passed in `html`
 *   {{ cafe.city | CITY }}  a detail from content/site.json, escaped. Shows [CITY] highlighted until it is filled in.
 */
export function render(viewsDir, name, data, html = {}) {
  const file = /\.\w+$/.test(name) ? name : `${name}.html`;
  return readFileSync(join(viewsDir, file), 'utf8')
    .replace(/\{\{>\s*([\w./-]+)\s*\}\}|\{\{\{\s*(\w+)\s*\}\}\}|\{\{\s*([\w.]+)\s*\|\s*([^}]+?)\s*\}\}/g,
      (_, partial, raw, path, label) => {
        if (partial) return render(viewsDir, partial, data, html).trimEnd();
        if (raw) {
          if (!(raw in html)) throw new Error(`${file} needs {{{${raw}}}}, which was not passed in`);
          return html[raw];
        }
        const value = lookup(data, path);
        if (value === undefined) throw new Error(`${file} uses ${path}, which is not in content/site.json`);
        return value === '' ? `<mark class="todo">[${escapeHtml(label)}]</mark>` : escapeHtml(value);
      });
}

/** Paths of the details in site.json that are still empty. */
export function missingDetails(data, prefix = '') {
  return Object.entries(data).flatMap(([key, value]) => {
    if (value === '') return [prefix + key];
    return value && typeof value === 'object' ? missingDetails(value, `${prefix}${key}.`) : [];
  });
}

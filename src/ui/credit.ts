import type { Credit } from '../library/catalog';

const link = (text: string, href?: string) => {
  if (!href) return document.createTextNode(text);
  const a = document.createElement('a');
  a.href = href;
  a.target = '_blank';
  a.rel = 'noopener';
  a.textContent = text;
  return a;
};

/** "Image de {author}, sur {site} ({licence})", with links; built from data, never as HTML. */
export function creditLine(c: Credit): HTMLElement {
  const p = document.createElement('p');
  p.className = 'credit';
  p.append('Image de ', link(c.author, c.authorUrl), ', sur ', link(c.source, c.sourceUrl));
  if (c.license) p.append(` (${c.license})`);
  return p;
}

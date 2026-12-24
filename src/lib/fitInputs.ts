// A long name (or hint) in a one-line box: the letters get a little smaller instead of running out of the box.
// Never under 16px: an iPhone zooms the page when a smaller box is tapped. A longer text scrolls with the cursor.
const SMALLEST = 16;
const TEXT = 'input.input:is(:not([type]), [type="search"], [type="text"], [type="email"], [type="tel"], [type="number"])';

const pen = document.createElement('canvas').getContext('2d');

function fit(e: HTMLInputElement) {
  e.style.fontSize = '';
  if (!e.value && e.placeholder && pen) {
    const css = getComputedStyle(e), size = parseFloat(css.fontSize);
    // a search box also keeps room for its own clear button
    const room = e.offsetWidth - parseFloat(css.paddingLeft) - parseFloat(css.paddingRight) - (e.type === 'search' ? size * 1.2 : 0);
    pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const wide = pen.measureText(e.placeholder).width;
    if (room > 0) e.style.setProperty('--hint', wide > room ? `${Math.max(SMALLEST, Math.floor((size * room) / wide))}px` : '1em');
  }
  if (!e.value || e.scrollWidth <= e.clientWidth) return;
  const size = parseFloat(getComputedStyle(e).fontSize);
  for (let s = Math.floor(size); s >= SMALLEST && e.scrollWidth > e.clientWidth; s--) e.style.fontSize = `${s}px`;
}

document.addEventListener('input', (ev) => { const e = ev.target; if (e instanceof HTMLInputElement && e.matches(TEXT)) fit(e); });
// Boxes that open with a value already in them.
new MutationObserver((changes) => {
  const seen = new Set<HTMLInputElement>();
  for (const c of changes) for (const n of c.addedNodes) if (n instanceof HTMLElement) {
    if (n.matches(TEXT)) seen.add(n as HTMLInputElement);
    n.querySelectorAll<HTMLInputElement>(TEXT).forEach((e) => seen.add(e));
  }
  if (seen.size) requestAnimationFrame(() => seen.forEach((e) => e.isConnected && fit(e)));
}).observe(document.documentElement, { childList: true, subtree: true });
// The letters may arrive after the page, and the screen can turn.
const all = () => document.querySelectorAll<HTMLInputElement>(TEXT).forEach(fit);
void document.fonts?.ready.then(all);
window.addEventListener('resize', all);

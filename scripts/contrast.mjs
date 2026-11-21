const channel = (v) => {
  const s = v / 255;
  return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};

const luminance = ([r, g, b]) => 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);

/** Rasio kontras WCAG 2.x antara dua warna RGB (0-255). */
export function contrastRatio(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const squash = (s) => s.replace(/\s+/g, ' ').trim();

/** Membaca `--nama: r g b;` dari blok `selector { ... }` pertama yang selektornya sama persis. */
export function parseTokenBlock(css, selector) {
  const want = squash(selector);
  const blocks = /([^{}]+)\{([^{}]*)\}/g;
  for (const m of css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(blocks)) {
    // Selektor = teks setelah pernyataan terakhir (`;`) di depan `{`, mis. `@tailwind base;`.
    if (squash(m[1].slice(m[1].lastIndexOf(';') + 1)) !== want) continue;
    const tokens = {};
    for (const t of m[2].matchAll(/--([\w-]+):\s*(\d+)\s+(\d+)\s+(\d+)\s*;/g)) {
      tokens[t[1]] = [Number(t[2]), Number(t[3]), Number(t[4])];
    }
    return tokens;
  }
  return {};
}

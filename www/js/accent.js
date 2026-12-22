// The app colour: whatever colour the user picks is adjusted per theme so that text on it and
// the colour itself on the page stay readable (WCAG contrast 4.5:1).

export const ACCENTS = ['#2E6B5C', '#2A6FDB', '#7C4DCC', '#D9622B', '#C2417A', '#0F8B8D'];
const LIGHT_SURFACE = '#FFFFFF';
const DARK_SURFACE = '#1B2330';

const toRgb = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const lin = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const luminance = hex => { const [r, g, b] = toRgb(hex).map(lin); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
export function contrast(a, b) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

function toHsl(hex) {
  const [r, g, b] = toRgb(hex).map(v => v / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}

function fromHsl(h, s, l) {
  const k = n => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = n => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return '#' + [f(0), f(8), f(4)].map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('').toUpperCase();
}

/** Step the lightness until `against` reads at 4.5:1 or better. `dir` is -1 (darker) or 1 (lighter). */
function settle(hex, against, dir) {
  const [h, s, l0] = toHsl(hex);
  let color = hex;
  let l = l0;
  for (let i = 0; i < 80 && contrast(color, against) < 4.5; i++) {
    l = Math.min(1, Math.max(0, l + dir * 0.015));
    color = fromHsl(h, s, l);
  }
  return color;
}

const textOn = bg => (contrast(bg, '#FFFFFF') >= contrast(bg, '#0B1016') ? '#FFFFFF' : '#0B1016');

/** {light: {paid, on}, dark: {paid, on}} for one picked colour. */
export function accentVars(hex) {
  const light = settle(hex, LIGHT_SURFACE, -1);
  const dark = settle(hex, DARK_SURFACE, 1);
  return { light: { paid: light, on: textOn(light) }, dark: { paid: dark, on: textOn(dark) } };
}

/** CSS that overrides the app colour; empty for the built-in green. */
export function accentCss(hex) {
  if (!hex || hex.toUpperCase() === ACCENTS[0]) return '';
  const v = accentVars(hex);
  return `:root{--paid:${v.light.paid};--on-paid:${v.light.on}}:root[data-theme=dark]{--paid:${v.dark.paid};--on-paid:${v.dark.on}}`;
}

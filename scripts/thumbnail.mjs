// Draws the social preview image (public/thumbnail.svg), then render the PNG that link previews use:
//   node scripts/thumbnail.mjs
//   chromium --headless --hide-scrollbars --virtual-time-budget=5000 --window-size=1280,640 \
//     --screenshot=public/thumbnail.png "file://$PWD/public/thumbnail.svg"
import { writeFileSync } from 'node:fs';

const W = 1280, H = 640, R = 52;
const HW = Math.sqrt(3) * R, STEP = 1.5 * R;
const X0 = 110, Y0 = 164;
const center = (c, r) => [X0 + c * HW + (r % 2 ? HW / 2 : 0), Y0 + r * STEP];
const hexPts = (x, y, rad) =>
  Array.from({ length: 6 }, (_, i) => {
    const a = (Math.PI / 180) * (60 * i - 30);
    return `${(x + rad * Math.cos(a)).toFixed(1)},${(y + rad * Math.sin(a)).toFixed(1)}`;
  }).join(' ');

// Faint grid over the whole image.
let grid = '';
for (let r = -3; r <= 6; r++) for (let c = -2; c <= 13; c++) {
  const [x, y] = center(c, r);
  grid += `<polygon points="${hexPts(x, y, R - 3)}"/>`;
}

// The path: battery → resistor → LED → capacitor → chip, rising to the right.
const path = [
  ['battery', 6, 4], ['resistor', 7, 2], ['led', 9, 2], ['capacitor', 10, 0], ['chip', 12, 0],
];

const ICON = {
  battery: `<rect x="-30" y="-17" width="56" height="34" rx="5" fill="#1e1d1a" stroke="#b9b9b9" stroke-width="2"/>
    <rect x="-30" y="-17" width="20" height="34" rx="5" fill="#c8a23a"/><rect x="-14" y="-17" width="4" height="34" fill="#c8a23a"/>
    <rect x="26" y="-7" width="6" height="14" rx="2" fill="#b9b9b9"/>
    <path d="M6 0h12M12 -6v12" stroke="#f4efe6" stroke-width="3" stroke-linecap="round"/>`,
  resistor: `<path d="M-44 0H44" stroke="#b9b9b9" stroke-width="4" stroke-linecap="round"/>
    <rect x="-24" y="-11" width="48" height="22" rx="10" fill="#d9c49a"/>
    <rect x="-15" y="-11" width="5" height="22" fill="#7a4a1e"/><rect x="-5" y="-11" width="5" height="22" fill="#1e1d1a"/>
    <rect x="5" y="-11" width="5" height="22" fill="#c62b1f"/><rect x="15" y="-11" width="4" height="22" fill="#c8a23a"/>`,
  led: `<circle r="58" fill="url(#glow)"/>
    <path d="M-6 14V42M7 14V36" stroke="#b9b9b9" stroke-width="4" stroke-linecap="round"/>
    <path d="M-17 16V-6a17 17 0 0 1 34 0V16z" fill="#ff5a4a"/><rect x="-21" y="12" width="42" height="7" rx="2" fill="#e0402e"/>
    <path d="M-9 -8a9 9 0 0 1 7 -9" stroke="#ffd8cf" stroke-width="4" fill="none" stroke-linecap="round"/>`,
  capacitor: `<path d="M-7 22V42M7 22V42" stroke="#b9b9b9" stroke-width="4" stroke-linecap="round"/>
    <rect x="-18" y="-30" width="36" height="54" rx="6" fill="#2c5bd3"/><rect x="6" y="-30" width="8" height="54" fill="#9db4f0"/>
    <path d="M7 -16h6M7 -4h6M7 8h6" stroke="#2c5bd3" stroke-width="3"/><ellipse cy="-30" rx="18" ry="3" fill="#b9b9b9"/>`,
  chip: `${[-18, -6, 6, 18].map((p) => `<rect x="${p - 3}" y="-38" width="6" height="10" fill="#b9b9b9"/><rect x="${p - 3}" y="28" width="6" height="10" fill="#b9b9b9"/><rect x="-38" y="${p - 3}" width="10" height="6" fill="#b9b9b9"/><rect x="28" y="${p - 3}" width="10" height="6" fill="#b9b9b9"/>`).join('')}
    <rect x="-29" y="-29" width="58" height="58" rx="4" fill="#1e1d1a" stroke="#5a524a" stroke-width="2"/>
    <circle cx="-17" cy="-17" r="4" fill="#5a524a"/>
    <text y="7" text-anchor="middle" font-family="IBM Plex Mono, monospace" font-weight="600" font-size="17" fill="#c8a23a">MCU</text>`,
};

// Copper traces between neighbours on the path, with pads at each end.
let traces = '';
for (let i = 0; i < path.length - 1; i++) {
  const [x1, y1] = center(path[i][1], path[i][2]);
  const [x2, y2] = center(path[i + 1][1], path[i + 1][2]);
  const len = Math.hypot(x2 - x1, y2 - y1), nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
  for (const off of [-11, 11]) {
    const a = [x1 + nx * off, y1 + ny * off], b = [x2 + nx * off, y2 + ny * off];
    traces += `<path d="M${a[0].toFixed(1)} ${a[1].toFixed(1)}L${b[0].toFixed(1)} ${b[1].toFixed(1)}"/>`;
  }
}

let cells = '';
for (const [kind, c, r] of path) {
  const [x, y] = center(c, r);
  cells += `<g transform="translate(${x.toFixed(1)} ${y.toFixed(1)})">
  <polygon points="${hexPts(0, 0, R - 4)}" fill="#3a332d" stroke="#c8a23a" stroke-width="3.5"/>
  <g transform="scale(0.8)">${ICON[kind]}</g></g>`;
}

const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
<defs>
  <style>@import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Sans:wght@500;700&amp;family=IBM+Plex+Mono:wght@600&amp;display=block');</style>
  <radialGradient id="bg" cx="0.72" cy="0.45" r="0.8"><stop offset="0" stop-color="#3a322b"/><stop offset="1" stop-color="#1f1c19"/></radialGradient>
  <radialGradient id="glow"><stop offset="0" stop-color="#ff5a4a" stop-opacity="0.75"/><stop offset="1" stop-color="#ff5a4a" stop-opacity="0"/></radialGradient>
  <linearGradient id="fade" x1="0" x2="1"><stop offset="0.05" stop-color="#fff" stop-opacity="0.15"/><stop offset="0.55" stop-color="#fff" stop-opacity="1"/></linearGradient>
  <mask id="gridMask"><rect width="${W}" height="${H}" fill="url(#fade)"/></mask>
</defs>
<rect width="${W}" height="${H}" fill="url(#bg)"/>
<g mask="url(#gridMask)" fill="none" stroke="#5a524a" stroke-width="2" opacity="0.55">${grid}</g>
<g stroke="#c8a23a" stroke-width="5" stroke-linecap="round" opacity="0.85">${traces}</g>
${cells}
<g font-family="IBM Plex Sans, sans-serif">
  <text x="84" y="292" font-size="92" font-weight="700" fill="#f4efe6" letter-spacing="-2">Embedded</text>
  <text x="84" y="390" font-size="92" font-weight="700" fill="#c8a23a" letter-spacing="-2">Path</text>
  <text x="88" y="452" font-size="28" font-weight="500" fill="#cfc6b8">Learn electronics, one hex at a time</text>
</g>
</svg>
`;
writeFileSync(new URL('../public/thumbnail.svg', import.meta.url), svg);

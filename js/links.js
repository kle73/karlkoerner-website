// Why links that shrink create a backlog, and how gaps remove it again.
// Link lengths come from the Iridium orbits. A cell in a queue stands for
// about 1,000 packets: 46.3 km of link at 80 Gbit/s and 1,544 bytes.
import { setup, loop, clamp, ease } from './common.js';
import { STEP, ORBITS, position, linkLength } from './orbits.js';

const DEG = 180 / Math.PI;
const CELL = 46.3;            // km
const SPACING = 310;          // km between two drawn packets
const CYCLE = 24;             // seconds
const SHRINK = 0.56, MOVED = 0.68;  // ends of the first two steps
const LINKS = ORBITS.length - 1;
const CENTER = 56.3;          // longitude in the middle of the six orbits

// The ring is handed over as soon as every link is longer one position back.
const END = (() => {
  for (let a = 1; a < 40; a += 0.05) {
    if (ORBITS.slice(1).every((_, i) => linkLength(i, a) <= linkLength(i, a - STEP))) return a;
  }
  return 23.2;
})();
const START = END - STEP;
const LONGEST = Array.from({ length: LINKS }, (_, i) => {
  let m = 0;
  for (let a = START; a <= END; a += 0.2) m = Math.max(m, linkLength(i, a));
  return m;
});
const FULL = LONGEST.map((m, i) => Math.round((m - linkLength(i, END)) / CELL));
const GAPS = LONGEST.map((_, i) => Math.round((linkLength(i, START) - linkLength(i, END)) / CELL));
const REST = FULL.map((f, i) => Math.max(0, f - GAPS[i]));

function links(canvas) {
  const figure = canvas.closest('figure');
  const slider = figure?.querySelector('[data-scrub]');
  const steps = figure ? [...figure.querySelectorAll('[data-step]')] : [];
  let t = slider ? 0.02 : 0.36, flow = 0;
  const view = setup(canvas, draw);
  const { ctx, c } = view;

  // Map projection: meridians meet towards the pole, as the orbits do.
  function at(o, deg) {
    const [x, y, z] = position(o, deg);
    const lat = Math.asin(z) * DEG;
    let lon = Math.atan2(y, x) * DEG - CENTER;
    if (lon < -180) lon += 360;
    if (lon > 180) lon -= 360;
    return [view.w * (0.5 + lon * Math.cos(lat / DEG) / 186), view.h * (0.62 - lat / 112)];
  }
  function disc(p, r, fill, stroke, width) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], r, 0, 7);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }
  const mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k];

  function draw(dt) {
    if (!view.w) return;
    t = (t + dt / CYCLE) % 1;
    flow = (flow + dt * 900) % SPACING;
    const s = clamp(view.w / 640, 0.62, 1.5);
    const drift = clamp(t / SHRINK);
    const base = START + STEP * drift;
    // Satellites of the old row that have handed over, from right to left.
    const wave = clamp((t - SHRINK) / (MOVED - SHRINK)) * ORBITS.length;
    const moved = (o) => wave >= ORBITS.length - o;
    const travel = clamp((t - MOVED) / (0.985 - MOVED));
    const sat = (o, row) => at(o, base + ORBITS[o][1] + row * STEP);

    ctx.clearRect(0, 0, view.w, view.h);
    ctx.lineCap = 'round';

    // Orbits
    ORBITS.forEach((_, o) => {
      ctx.beginPath();
      for (let a = -62; a <= 90; a += 4) ctx.lineTo(...at(o, a));
      ctx.strokeStyle = c.orbit;
      ctx.lineWidth = 1.25 * s;
      ctx.stroke();
    });

    // The stream in the orbits: up to the crossing satellite, and on from it
    ctx.globalAlpha = 0.55;
    ORBITS.forEach((_, o) => {
      for (let d = -8; d < 34; d++) {
        const a = base + ORBITS[o][1] + ((d * SPACING + flow) / 4030 - 1) * STEP;
        disc(at(o, a), 1.5 * s, c.mute);
      }
    });
    ctx.globalAlpha = 1;

    // Links of the ring row
    const row = (o) => (moved(o) ? -1 : 0);
    for (let i = 0; i < LINKS; i++) {
      const k = row(i + 1) === row(i) ? row(i) : 0;
      const a = sat(i, k), b = sat(i + 1, k);
      const length = linkLength(i, base + k * STEP);
      ctx.beginPath();
      ctx.moveTo(...a);
      ctx.lineTo(...b);
      ctx.strokeStyle = c.signal;
      ctx.globalAlpha = 0.28;
      ctx.lineWidth = 7 * s;
      ctx.stroke();
      ctx.globalAlpha = 1;
      for (let d = flow; d < length; d += SPACING) disc(mix(a, b, d / length), 2.5 * s, c.signal);
      if (view.w > 560) {
        const m = mix(a, b, 0.5);
        ctx.fillStyle = c.mute;
        ctx.font = `500 ${Math.round(12.5 * Math.min(s, 1.1))}px Archivo, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(`${(Math.round(length / 10) * 10).toLocaleString('en')} km`, m[0] + (i ? 0 : 16 * s), m[1] + 23 * s);
      }
    }

    // Satellites
    ORBITS.forEach((_, o) => {
      for (let k = -2; k <= 3; k++) {
        // Beyond the pole the satellites fly south again.
        if (base + ORBITS[o][1] + k * STEP > 88) continue;
        const ring = k === row(o);
        disc(sat(o, k), (ring ? 7.5 : 4.4) * s, ring ? c.signal : c.mute);
      }
    });

    // Gaps: opened by the longer links, they ride with the stream to the queue
    const left = FULL.slice();
    if (travel > 0) {
      for (let i = 0; i < LINKS; i++) {
        const path = [sat(i, -1), sat(i + 1, -1), sat(i + 1, 0)];
        for (let g = 0; g < GAPS[i]; g++) {
          const begin = 0.64 * g / Math.max(...GAPS);
          const q = (travel - begin) / 0.34;
          if (q >= 1) left[i]--;
          else if (q > 0) {
            const p = q < 0.66 ? mix(path[0], path[1], q / 0.66) : mix(path[1], path[2], (q - 0.66) / 0.34);
            disc(p, 4.2 * s, c.bg, c.ink, 2 * s);
          }
        }
      }
    }

    // Queues, stacked beside the satellite that receives from the link
    const stack = (o, k, count, alpha = 1) => {
      if (count < 0.05) return;
      const [x, y] = sat(o, k);
      const w = 13 * s, h = 4.1 * s, gap = 1.3 * s;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = c.signal;
      for (let n = 0; n < Math.ceil(count); n++) {
        const size = Math.min(1, count - n);
        ctx.fillRect(x + 10 * s, y - 7 * s - n * (h + gap) - h * size, w, h * size);
      }
      ctx.globalAlpha = 1;
    };
    for (let i = 0; i < LINKS; i++) {
      if (t < SHRINK) {
        // Measured from the longest the link has been in this period.
        let longest = 0;
        for (let a = START; a <= base; a += 1) longest = Math.max(longest, linkLength(i, a));
        stack(i + 1, 0, Math.max(0, longest - linkLength(i, base)) / CELL);
        if (REST[i]) stack(i + 1, 1, REST[i] * (1 - clamp(t / 0.16)));
      } else {
        stack(i + 1, 0, Math.max(0, left[i]));
      }
    }

    if (slider && document.activeElement !== slider) slider.value = Math.round(t * 1000);
    else if (slider && dt) slider.value = Math.round(t * 1000);
    const now = t < SHRINK ? 0 : t < MOVED ? 1 : 2;
    steps.forEach((el, i) => { if (i === now) el.setAttribute('aria-current', 'step'); else el.removeAttribute('aria-current'); });
  }

  const player = loop(canvas, draw);
  slider?.addEventListener('input', () => { player.pause(); t = Math.min(slider.value / 1000, 0.999); draw(0); });
  steps.forEach((el, i) => el.querySelector('button').addEventListener('click', () => {
    t = [0.02, SHRINK, MOVED][i];
    draw(0);
    if (!matchMedia('(prefers-reduced-motion: reduce)').matches) player.play();
  }));
}

document.querySelectorAll('[data-links]').forEach(links);

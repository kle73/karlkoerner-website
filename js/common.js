// Shared by the drawings: theme colours, canvas sizing and the animation loop.

const NAMES = {
  bg: '--bg', ink: '--ink', mute: '--mute', rule: '--rule', plate: '--plate', signal: '--signal',
  onSignal: '--on-signal', orbit: '--orbit', orbitFront: '--orbit-front',
  earth: '--earth', lit: '--earth-lit', grid: '--earth-grid', land: '--land', onEarth: '--on-earth',
};

export const mod = (a, n) => ((a % n) + n) % n;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
export const ease = (x) => { const t = clamp(x); return t * t * (3 - 2 * t); };

// Keeps a canvas sharp at any size and in both colour schemes.
export function setup(canvas, redraw) {
  const ctx = canvas.getContext('2d');
  const view = { ctx, w: 0, h: 0, c: {} };
  const colors = () => {
    const s = getComputedStyle(document.documentElement);
    for (const [key, name] of Object.entries(NAMES)) view.c[key] = s.getPropertyValue(name).trim();
  };
  new ResizeObserver(() => {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    view.w = canvas.clientWidth;
    view.h = canvas.clientHeight;
    canvas.width = Math.round(view.w * ratio);
    canvas.height = Math.round(view.h * ratio);
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    colors();
    redraw(0);
  }).observe(canvas);
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { colors(); redraw(0); });
  document.fonts?.ready.then(() => view.w && redraw(0));
  return view;
}

// Calls draw(seconds since the last frame) while the element is on screen and
// not paused. The figure's [data-pause] button controls it.
export function loop(el, draw) {
  const still = matchMedia('(prefers-reduced-motion: reduce)');
  const button = el.closest('figure')?.querySelector('[data-pause]');
  let paused = still.matches, visible = false, last = 0, id = 0;
  const frame = (now) => {
    draw(clamp((now - last) / 1000, 0, 0.05));
    last = now;
    id = requestAnimationFrame(frame);
  };
  const update = () => {
    cancelAnimationFrame(id);
    if (!paused && visible) { last = performance.now(); id = requestAnimationFrame(frame); }
    if (button) button.textContent = paused ? 'Play' : 'Pause';
  };
  const set = (value) => { paused = value; update(); };
  if (button) {
    button.hidden = false;
    button.addEventListener('click', () => set(!paused));
  }
  still.addEventListener('change', () => set(still.matches));
  new IntersectionObserver((e) => { visible = e[e.length - 1].isIntersecting; update(); }).observe(el);
  update();
  return { pause: () => set(true), play: () => set(false) };
}

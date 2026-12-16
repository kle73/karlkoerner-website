// The globe on the start page. Satellite motion is compressed in time, and the
// stored copies are slowed down far more than the satellites.
import { setup, loop, mod, clamp } from './common.js';
import { EARTH, RADIUS, SATS, STEP, ORBITS, position } from './orbits.js';
import { LAND } from './land.js';

const RAD = Math.PI / 180;
const ALTITUDE = RADIUS / EARTH;
const ORBIT_SPEED = 0.55;  // degrees per second
const SPIN_SPEED = 1.1;    // degrees per second
const HOP_TIME = 0.85;     // seconds from one satellite to the next
// Turns the continents so that Europe and Africa start in front.
const SHIFT = -44 * RAD;
const GROUND = LAND.map(([x, y, z]) => [x * Math.cos(SHIFT) - y * Math.sin(SHIFT), x * Math.sin(SHIFT) + y * Math.cos(SHIFT), z]);
const LIGHT = [-0.52, 0.6, 0.61];

// A stored copy laps an orbit, changes orbit at its ring row, and returns along
// the row after the last orbit. dir +1 is the up copy, -1 the down copy.
const makeCopy = (dir, row, orbit, pos) => ({ dir, row, orbit, pos, returning: false, fresh: true, from: null, t: 0 });

function hop(c) {
  c.from = [c.orbit, c.pos];
  const last = c.dir > 0 ? ORBITS.length - 1 : 0;
  const first = ORBITS.length - 1 - last;
  if (c.returning) {
    c.orbit -= c.dir;
    if (c.orbit === first) { c.returning = false; c.fresh = true; }
  } else if (c.pos === c.row && !c.fresh) {
    if (c.orbit === last) { c.returning = true; c.orbit -= c.dir; }
    else { c.orbit += c.dir; c.fresh = true; }
  } else {
    c.pos = mod(c.pos + c.dir, SATS);
    c.fresh = false;
  }
}

function globe(canvas) {
  let spin = -62, tilt = 22, time = 0, drag = null;
  let rate = SPIN_SPEED, dirty = false;  // rate: current turning speed, degrees per second
  const up = makeCopy(1, 8, 0, 8), down = makeCopy(-1, 3, 3, 8);
  const trail = [];
  const view = setup(canvas, draw);
  const { ctx, c } = view;

  const angle = (o, p) => 90 + ORBITS[o][1] + p * STEP + time * ORBIT_SPEED;
  const world = (o, deg) => position(o, deg).map((v) => v * ALTITUDE);

  // Rotates into view space: x right, y up, z towards the viewer.
  let cs, ss, ct, st;
  function turn([x, y, z]) {
    const x1 = x * cs - y * ss, y1 = x * ss + y * cs;
    return [x1, z * ct + y1 * st, z * st - y1 * ct];
  }
  const point = (o, deg) => turn(world(o, deg));
  const inside = (p) => p[0] * p[0] + p[1] * p[1] < 1;
  const hidden = (p) => p[2] < 0 && inside(p);
  const onDisc = (p) => p[2] >= 0 && inside(p);
  // Leaves room for the orbits and for half a satellite.
  const unit = () => Math.max(view.w / 620, 0.72);
  const R = () => (view.w / 2 - 10 * unit()) / ALTITUDE;
  const px = (p) => [view.w / 2 + p[0] * R(), view.w / 2 - p[1] * R()];

  function line(points, color, width) {
    ctx.lineWidth = width;
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      if (hidden(a) || hidden(b)) continue;
      ctx.strokeStyle = typeof color === 'function' ? color(b) : color;
      ctx.beginPath();
      ctx.moveTo(...px(a));
      ctx.lineTo(...px(b));
      ctx.stroke();
    }
  }
  const between = (a, b, n = 10) => Array.from({ length: n + 1 }, (_, i) => a.map((v, k) => v + (b[k] - v) * i / n));

  // Body with two solar panels, panels across the direction of flight.
  function satellite(o, deg, color, scale) {
    const p = point(o, deg);
    if (hidden(p)) return;
    const q = point(o, deg + 1);
    const depth = 0.72 + 0.28 * clamp((p[2] + 1) / 2);
    const s = scale * depth;
    ctx.save();
    ctx.translate(...px(p));
    ctx.rotate(Math.atan2(p[1] - q[1], q[0] - p[0]));
    ctx.globalAlpha = p[2] < 0 ? 0.45 : 1;
    ctx.fillStyle = color || (onDisc(p) ? c.onEarth : c.ink);
    ctx.fillRect(-2.6 * s, -1.7 * s, 5.2 * s, 3.4 * s);
    ctx.fillRect(-0.4 * s, -3.4 * s, 0.8 * s, 6.8 * s);
    for (const side of [-1, 1]) {
      for (const k of [0, 1]) ctx.fillRect(-1.7 * s, side * (4.6 + k * 2.9) * s - 1.25 * s, 3.4 * s, 2.5 * s);
    }
    ctx.restore();
  }

  function dot(p, r, fill, stroke) {
    if (hidden(p)) return;
    ctx.beginPath();
    ctx.arc(...px(p), r, 0, 7);
    ctx.fillStyle = fill;
    ctx.fill();
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = r * 0.42; ctx.stroke(); }
  }

  function place(copy) {
    if (!copy.from) return world(copy.orbit, angle(copy.orbit, copy.pos));
    const [o, p] = copy.from;
    if (o === copy.orbit) return world(o, angle(o, p) + copy.dir * STEP * copy.t);
    const a = world(o, angle(o, p)), b = world(copy.orbit, angle(copy.orbit, copy.pos));
    return a.map((v, i) => v + (b[i] - v) * copy.t);
  }

  // Both rows stay around the equator: once a row has drifted half a step past
  // it, the satellites one position behind take over.
  function relocate(copy, equator) {
    if (mod(angle(2, copy.row) - equator + 180, 360) - 180 > STEP / 2) copy.row = mod(copy.row - 1, SATS);
  }

  function earth(unit) {
    const mid = view.w / 2, r = R();
    const halo = ctx.createRadialGradient(mid, mid, r * 0.98, mid, mid, r * 1.04);
    halo.addColorStop(0, c.orbit);
    halo.addColorStop(1, 'transparent');
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(mid, mid, r * 1.04, 0, 7);
    ctx.fill();
    ctx.globalAlpha = 1;

    const light = ctx.createRadialGradient(mid - r * 0.42, mid - r * 0.5, 0, mid - r * 0.2, mid - r * 0.24, r * 1.25);
    light.addColorStop(0, c.lit);
    light.addColorStop(1, c.earth);
    ctx.fillStyle = light;
    ctx.beginPath();
    ctx.arc(mid, mid, r, 0, 7);
    ctx.fill();

    const at = (lat, lon) => {
      const p = turn([Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)]);
      return p[2] < 0 ? [0, 0, -1] : p;
    };
    const steps = (a, b, f) => Array.from({ length: (b - a) / 5 + 1 }, (_, i) => f(a + i * 5));
    for (let lat = -60; lat <= 60; lat += 30) line(steps(0, 360, (lon) => at(lat, lon)), c.grid, 0.8 * unit);
    for (let lon = 0; lon < 360; lon += 30) line(steps(-90, 90, (lat) => at(lat, lon)), c.grid, 0.8 * unit);

    // Land as dots, brighter on the lit side and flatter towards the edge.
    ctx.fillStyle = c.land;
    for (const l of GROUND) {
      const p = turn(l);
      if (p[2] < 0.04) continue;
      const lit = clamp(p[0] * LIGHT[0] + p[1] * LIGHT[1] + p[2] * LIGHT[2]);
      ctx.globalAlpha = 0.25 + 0.75 * lit;
      const [x, y] = px(p);
      ctx.beginPath();
      ctx.arc(x, y, (0.75 + 1.4 * p[2]) * unit, 0, 7);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function draw(dt) {
    if (!view.w) return;
    time += dt;
    dirty = false;
    if (!drag?.on) {
      // After a swipe the globe coasts back to its own speed.
      spin += dt * rate;
      rate += (SPIN_SPEED - rate) * Math.min(1, dt * 2.5);
    }
    cs = Math.cos(spin * RAD); ss = Math.sin(spin * RAD);
    ct = Math.cos(tilt * RAD); st = Math.sin(tilt * RAD);
    relocate(up, 360);
    relocate(down, 180);
    for (const copy of [up, down]) {
      copy.t += dt / HOP_TIME;
      while (copy.t >= 1) { copy.t -= 1; hop(copy); }
    }

    const size = unit();
    ctx.clearRect(0, 0, view.w, view.h);
    earth(size);

    ORBITS.forEach((_, o) => {
      line(Array.from({ length: 121 }, (_, i) => point(o, i * 3)), (p) => (onDisc(p) ? c.orbitFront : c.orbit), 1.1 * size);
    });
    for (const [copy, color] of [[down, (p) => (onDisc(p) ? c.onEarth : c.ink)], [up, c.signal]]) {
      for (let o = 1; o < ORBITS.length; o++) {
        line(between(point(o - 1, angle(o - 1, copy.row)), point(o, angle(o, copy.row))), color, 2.2 * size);
      }
    }
    ORBITS.forEach((_, o) => {
      for (let p = 0; p < SATS; p++) {
        const ring = p === up.row || p === down.row;
        satellite(o, angle(o, p), p === up.row ? c.signal : null, (ring ? 1.6 : 1.3) * size);
      }
    });

    const here = place(up);
    if (dt) { trail.push(here); if (trail.length > 110) trail.shift(); }
    const tail = trail.map(turn);
    for (let i = 1; i < tail.length; i++) {
      ctx.globalAlpha = (i / tail.length) ** 1.5;
      line([tail[i - 1], tail[i]], c.signal, (1 + 4 * i / tail.length) * size);
    }
    ctx.globalAlpha = 1;
    const other = turn(place(down));
    dot(other, 5.5 * size, onDisc(other) ? c.earth : c.bg, onDisc(other) ? c.onEarth : c.ink);
    dot(turn(here), 8 * size, c.signal);
  }

  // Dragging turns the globe. On touch screens a vertical swipe scrolls the
  // page, so a drag only starts once the finger moves sideways.
  canvas.addEventListener('pointerdown', (e) => {
    if (drag || !e.isPrimary || e.button) return;
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, at: e.timeStamp, on: e.pointerType !== 'touch' };
    if (drag.on) { rate = 0; canvas.setPointerCapture(e.pointerId); }
  });
  canvas.addEventListener('pointermove', (e) => {
    if (e.pointerId !== drag?.id) return;
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.on) {
      if (Math.abs(dx) < 5 || Math.abs(dx) < Math.abs(dy)) return;
      drag.on = true;
      canvas.setPointerCapture(e.pointerId);
    } else {
      const degrees = 1 / RAD / R();  // the surface follows the finger
      const seconds = Math.max(e.timeStamp - drag.at, 1) / 1000;
      spin += dx * degrees;
      tilt = clamp(tilt + dy * degrees, -80, 80);
      rate += (clamp(dx * degrees / seconds, -200, 200) - rate) * 0.4;
      dirty = true;
      requestAnimationFrame(() => { if (dirty) draw(0); });
    }
    Object.assign(drag, { x: e.clientX, y: e.clientY, at: e.timeStamp });
  });
  // Keeps the page still while the globe is being turned.
  canvas.addEventListener('touchmove', (e) => { if (drag?.on && e.cancelable) e.preventDefault(); }, { passive: false });
  for (const end of ['pointerup', 'pointercancel', 'lostpointercapture']) {
    canvas.addEventListener(end, (e) => {
      if (e.pointerId !== drag?.id) return;
      if (e.timeStamp - drag.at > 80) rate = 0;
      drag = null;
    });
  }
  loop(canvas, draw);
}

document.querySelectorAll('[data-globe]').forEach(globe);

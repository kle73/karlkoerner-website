// A small model of the bachelor thesis: sensor nodes share one radio channel
// and report to a cluster head. Time is slowed down.
import { setup, loop, clamp, mod } from './common.js';

const NODES = [
  [0.09, 0.24], [0.23, 0.12], [0.2, 0.46], [0.07, 0.68], [0.27, 0.76], [0.38, 0.28], [0.36, 0.6],
  [0.53, 0.11], [0.55, 0.8], [0.64, 0.34], [0.7, 0.64], [0.8, 0.16], [0.86, 0.46], [0.91, 0.76],
];
const HEAD = [0.49, 0.45];
const SEND = 0.9, ACK = 0.35, TURNAROUND = 0.15, LISTEN = 0.5, TIMEOUT = 1, RETRIES = 10;
const WINDOW = 13;  // seconds shown in the strip at the bottom

function sensors(canvas) {
  const figure = canvas.closest('figure');
  const find = (name) => figure?.querySelector(`[data-${name}]`);
  const modes = figure ? [...figure.querySelectorAll('[data-mode]')] : [];
  const interactive = modes.length > 0;
  let careful = true, now = 0, next = 1.2, count;
  let messages = [], air = [], effects = [], relief = null;
  const reset = () => { count = { got: 0, lost: 0, alarms: 0, alarmsLost: 0 }; messages = []; air = []; effects = []; };
  reset();
  const view = setup(canvas, (dt) => { relief = null; draw(dt); });
  const { ctx, c } = view;

  const area = () => view.h - strip();
  const strip = () => clamp(view.h * 0.2, 54, 92);
  const at = ([x, y]) => [x * view.w, 8 + y * (area() - 8)];

  // ---- Protocol ----
  function report(node, alarm) {
    const waiting = messages.find((m) => m.node === node);
    if (waiting) {
      if (alarm && (waiting.state === 'wait' || waiting.state === 'listen')) waiting.alarm = true;
      return;
    }
    messages.push({ node, alarm, state: 'wait', until: now + Math.random() * 0.25, busy: 0, tries: 0 });
  }
  const backoff = (k) => Math.min(6, -Math.log(1 - Math.random()) * 2 ** Math.max(0, k - 1));
  const channelBusy = () => air.some((a) => a.start <= now && a.end > now);

  function transmit(entry) {
    const sent = { start: now, hit: false, ...entry };
    for (const a of air) if (a.end > now) { a.hit = true; sent.hit = true; }
    const taken = air.filter((a) => a.end > now).map((a) => a.lane);
    sent.lane = [0, 1, 2, 3].find((l) => !taken.includes(l)) ?? 3;
    air.push(sent);
    return sent;
  }
  function finish(m, ok) {
    m.state = 'done';
    count[ok ? 'got' : 'lost']++;
    if (m.alarm) count[ok ? 'alarms' : 'alarmsLost']++;
    effects.push({ node: m.node, ok, start: now });
  }

  function step(dt) {
    now += dt;
    if (now > next) {
      next = now + 0.4 + Math.random() * 4;
      report(Math.floor(Math.random() * NODES.length), Math.random() < 0.14);
    }
    for (const m of messages) {
      if (m.state === 'listen' && channelBusy()) m.heard = true;
      if (now < m.until) continue;
      if (m.state === 'wait') {
        if (careful) { m.state = 'listen'; m.heard = channelBusy(); m.until = now + LISTEN; }
        else m.state = 'send';
      } else if (m.state === 'listen') {
        if (m.heard) { m.busy++; m.state = 'wait'; m.until = now + backoff(m.busy); }
        else m.state = 'send';
      } else if (m.state === 'air') {
        if (!m.sent.hit) {
          if (careful && m.alarm) { m.state = 'answer'; m.until = now + TURNAROUND; }
          else finish(m, true);
        } else if (careful && m.alarm && m.tries < RETRIES) {
          // No acknowledgement arrives, so the alarm is sent again.
          m.state = 'wait'; m.busy++; m.until = now + TIMEOUT * 0.6 + backoff(m.busy);
        } else finish(m, false);
      } else if (m.state === 'answer') {
        m.sent = transmit({ end: now + ACK, ack: true, alarm: true, node: m.node });
        m.state = 'acked'; m.until = now + ACK;
      } else if (m.state === 'acked') {
        if (m.sent.hit && m.tries < RETRIES) { m.state = 'wait'; m.until = now + backoff(1); }
        else finish(m, true);
      }
      if (m.state === 'send') {
        m.tries++;
        m.sent = transmit({ end: now + SEND, alarm: m.alarm, node: m.node });
        m.state = 'air'; m.until = now + SEND;
      }
    }
    messages = messages.filter((m) => m.state !== 'done');
    air = air.filter((a) => a.end > now - WINDOW);
    effects = effects.filter((e) => now - e.start < 1.6);
  }

  // ---- Drawing ----
  // Contour lines of a made-up landscape, drawn once per size and theme.
  function terrain() {
    const layer = document.createElement('canvas');
    const ratio = Math.min(devicePixelRatio || 1, 2);
    layer.width = canvas.width; layer.height = canvas.height;
    const g = layer.getContext('2d');
    g.scale(ratio, ratio);
    const hills = [[0.16, 0.3, 0.17, 1], [0.34, 0.92, 0.2, 0.9], [0.74, 0.22, 0.2, 1.15], [0.95, 0.66, 0.17, 0.95], [0.5, 0.5, 0.3, 0.35], [0.62, 0.74, 0.13, 0.5], [0.02, 0.95, 0.16, 0.7]];
    const ratioXY = area() / view.w;
    const height = (x, y) => hills.reduce((sum, [a, b, r, k]) => {
      const u = x / view.w - a, v = (y / area() - b) * ratioXY * 1.3;
      return sum + k * Math.exp(-(u * u + v * v) / (r * r));
    }, 0.06 * Math.sin(x / view.w * 19) * Math.cos(y / view.w * 23));
    const size = 5;
    for (let level = 0.12, n = 0; level < 1.5; level += 0.085, n++) {
      g.beginPath();
      for (let x = 0; x < view.w; x += size) {
        for (let y = 0; y < area(); y += size) {
          const h = [height(x, y), height(x + size, y), height(x + size, y + size), height(x, y + size)];
          const corners = [[x, y], [x + size, y], [x + size, y + size], [x, y + size]];
          const cut = [];
          for (let i = 0; i < 4; i++) {
            const j = (i + 1) % 4;
            if (h[i] > level !== h[j] > level) {
              const f = (level - h[i]) / (h[j] - h[i]);
              cut.push([corners[i][0] + (corners[j][0] - corners[i][0]) * f, corners[i][1] + (corners[j][1] - corners[i][1]) * f]);
            }
          }
          if (cut.length >= 2) { g.moveTo(...cut[0]); g.lineTo(...cut[1]); }
        }
      }
      g.strokeStyle = c.orbit;
      g.globalAlpha = n % 4 === 0 ? 0.75 : 0.38;
      g.lineWidth = n % 4 === 0 ? 1.1 : 0.8;
      g.stroke();
    }
    return layer;
  }
  function circle(p, r, fill, stroke, width = 2) {
    ctx.beginPath();
    ctx.arc(p[0], p[1], Math.max(0, r), 0, 7);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = width; ctx.stroke(); }
  }
  // The thesis software shows live air traffic on the same map.
  function plane(k, s) {
    const way = [[-0.1, 0.9, 1.1, 0.28, 46], [1.1, 0.62, -0.1, 0.02, 61], [0.28, -0.1, 0.72, 1.1, 53]][k];
    const f = mod(now / way[4] + k * 0.37, 1);
    const a = at([way[0], way[1]]), b = at([way[2], way[3]]);
    const p = [a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f];
    if (p[1] > area() - 12) return;
    ctx.save();
    ctx.translate(...p);
    ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
    ctx.scale(s, s);
    ctx.fillStyle = c.mute;
    ctx.beginPath();
    for (const [x, y] of [[9, 0], [7, 1.2], [2.6, 1.3], [-2, 8], [-3.8, 8], [-1.6, 1.3], [-5.6, 1], [-7.4, 3.4], [-8.6, 3.4], [-7.6, 0], [-8.6, -3.4], [-7.4, -3.4], [-5.6, -1], [-1.6, -1.3], [-3.8, -8], [-2, -8], [2.6, -1.3], [7, -1.2]]) ctx.lineTo(x, y);
    ctx.fill();
    ctx.restore();
  }

  function draw(dt) {
    if (!view.w) return;
    if (dt) step(dt);
    if (!relief) relief = terrain();
    const s = clamp(view.w / 640, 0.75, 1.35);
    ctx.clearRect(0, 0, view.w, view.h);
    ctx.drawImage(relief, 0, 0, view.w, view.h);
    [0, 1, 2].forEach((k) => plane(k, s));
    const head = at(HEAD);

    // Radio waves of everything that is on the air
    for (const a of air) {
      if (a.end <= now) continue;
      const from = a.ack ? head : at(NODES[a.node]);
      const to = a.ack ? at(NODES[a.node]) : head;
      const color = a.alarm ? c.signal : c.ink;
      ctx.setLineDash(a.hit ? [3, 6] : []);
      ctx.globalAlpha = 0.5;
      ctx.beginPath();
      ctx.moveTo(...from);
      ctx.lineTo(...to);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5 * s;
      ctx.stroke();
      ctx.setLineDash([]);
      for (let k = 0; k < 3; k++) {
        const f = mod((now - a.start) * 1.2 + k / 3, 1);
        ctx.globalAlpha = (1 - f) * 0.7;
        circle(from, (10 + f * 46) * s, null, color, 1.6 * s);
      }
      ctx.globalAlpha = 1;
      const f = clamp((now - a.start) / (a.end - a.start));
      circle([from[0] + (to[0] - from[0]) * f, from[1] + (to[1] - from[1]) * f], 5 * s, a.ack ? c.plate : color, a.ack ? color : null, 2.5 * s);
    }

    // Nodes
    NODES.forEach((n, i) => {
      const p = at(n), m = messages.find((x) => x.node === i);
      const e = effects.find((x) => x.node === i);
      if (m && (m.state === 'listen' || m.state === 'wait')) {
        const share = m.state === 'listen' ? 1 - clamp((m.until - now) / LISTEN) : 0;
        circle(p, 12 * s, null, c.rule, 3 * s);
        ctx.beginPath();
        ctx.arc(p[0], p[1], 12 * s, -Math.PI / 2, -Math.PI / 2 + share * 2 * Math.PI);
        ctx.strokeStyle = m.alarm ? c.signal : c.ink;
        ctx.lineWidth = 3 * s;
        ctx.stroke();
      }
      circle(p, 6.5 * s, m?.alarm ? c.signal : m ? c.ink : c.plate, m?.alarm ? c.signal : c.ink, 2.2 * s);
      if (e) {
        ctx.globalAlpha = 1 - clamp((now - e.start - 0.9) / 0.7);
        const q = [p[0], p[1] - 21 * s];
        circle(q, 8.5 * s, e.ok ? c.ink : c.signal);
        ctx.strokeStyle = e.ok ? c.bg : c.onSignal;
        ctx.lineWidth = 2 * s;
        ctx.beginPath();
        if (e.ok) { ctx.moveTo(q[0] - 3.6 * s, q[1] + 0.2 * s); ctx.lineTo(q[0] - 1 * s, q[1] + 3 * s); ctx.lineTo(q[0] + 3.8 * s, q[1] - 2.8 * s); }
        else for (const d of [-1, 1]) { ctx.moveTo(q[0] - 3 * s, q[1] - 3 * d * s); ctx.lineTo(q[0] + 3 * s, q[1] + 3 * d * s); }
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    });

    // Cluster head
    ctx.fillStyle = c.ink;
    ctx.beginPath();
    ctx.roundRect(head[0] - 12 * s, head[1] - 12 * s, 24 * s, 24 * s, 5 * s);
    ctx.fill();
    ctx.strokeStyle = c.bg;
    ctx.lineWidth = 2 * s;
    for (const r of [3.5, 7.5]) {
      ctx.beginPath();
      ctx.arc(head[0], head[1] + 5 * s, r * s, Math.PI * 1.2, Math.PI * 1.8);
      ctx.stroke();
    }
    circle([head[0], head[1] + 5 * s], 1.6 * s, c.bg);

    // The channel over time
    const top = area() + 16, h = view.h - top - 2;
    ctx.fillStyle = c.plate;
    ctx.fillRect(0, area(), view.w, strip());
    ctx.strokeStyle = c.orbit;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, area()); ctx.lineTo(view.w, area());
    ctx.moveTo(0, view.h - 1); ctx.lineTo(view.w, view.h - 1);
    ctx.stroke();
    const X = (time) => view.w * (1 - (now - time) / WINDOW);
    for (const a of air) {
      const x = X(a.start), w = Math.max(2, X(Math.min(a.end, now)) - x);
      const y = view.h - 2 - (a.lane + 1) * (h / 4), bar = h / 4 - 3;
      ctx.globalAlpha = 1;
      if (a.hit) {
        ctx.save();
        ctx.beginPath(); ctx.rect(x, y, w, bar); ctx.clip();
        ctx.strokeStyle = a.alarm ? c.signal : c.ink;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        for (let q = -bar; q < w + bar; q += 6) { ctx.moveTo(x + q, y + bar); ctx.lineTo(x + q + bar, y); }
        ctx.stroke();
        ctx.strokeRect(x, y, w, bar);
        ctx.restore();
      } else if (a.ack) {
        ctx.strokeStyle = c.signal; ctx.lineWidth = 2; ctx.strokeRect(x + 1, y + 1, Math.max(1, w - 2), bar - 2);
      } else {
        ctx.fillStyle = a.alarm ? c.signal : c.ink; ctx.fillRect(x, y, w, bar);
      }
    }
    if (interactive) {
      find('got').textContent = count.got;
      find('lost').textContent = count.lost;
      find('alarms-lost').textContent = count.alarmsLost;
    }
  }

  const player = loop(canvas, draw);
  if (!interactive) return;
  const nearest = (e) => {
    const box = canvas.getBoundingClientRect();
    const q = [e.clientX - box.left, e.clientY - box.top];
    const d = NODES.map((n) => { const p = at(n); return Math.hypot(p[0] - q[0], p[1] - q[1]); });
    const i = d.indexOf(Math.min(...d));
    return d[i] < 30 ? i : -1;
  };
  canvas.addEventListener('click', (e) => { const i = nearest(e); if (i >= 0) { report(i, true); player.play(); } });
  canvas.addEventListener('pointermove', (e) => { canvas.classList.toggle('hit', nearest(e) >= 0); });
  find('burst').addEventListener('click', () => { NODES.forEach((_, i) => report(i, i % 5 === 1)); player.play(); });
  find('alarm').addEventListener('click', () => {
    const free = NODES.map((_, i) => i).filter((i) => !messages.some((m) => m.node === i));
    if (free.length) report(free[Math.floor(Math.random() * free.length)], true);
    player.play();
  });
  modes.forEach((b) => b.addEventListener('click', () => {
    careful = b.dataset.mode === 'careful';
    modes.forEach((x) => x.setAttribute('aria-pressed', x === b));
    reset();
    player.play();
  }));
}

document.querySelectorAll('[data-sensors]').forEach(sensors);

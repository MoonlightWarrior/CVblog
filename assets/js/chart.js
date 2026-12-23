/* Draws the sea of sea.js as a printed chart into an element, and gradient descent over it.

   makeChart({
     host     the element. It gets two layers: the still chart and, above it, the runs and the pointer
     first    [x, y], where the first run starts
     layout   () => { w, h, s, x0, y0  size in px, px per world unit, world point at the top left
                      band             see sea.js
                      hitX             left of this x (px) the water does not answer
                      minX             left of this x (px) stand no figures
                      fade: [from, to] here the deep isobaths fade into the page
                      quiet: [box]     words that stand on the water; the isobaths fade there too }
     avoid    () => client rects that stay free of figures
     basins   () => [{ seed: [x, y], name }]
     heights  [[x, y]], near these the tops of the hills are marked
     say      called with every state of the readout: { start, end, steps, best, done, user } or { land: true }
   }) -> { draw, first, random } */
function makeChart(o) {
  const SVG = 'http://www.w3.org/2000/svg';
  const el = (tag, attrs, parent) => {
    const e = document.createElementNS(SVG, tag);
    for (const k in attrs) e.setAttribute(k, attrs[k]);
    if (parent) parent.appendChild(e);
    return e;
  };
  const px = v => v.toFixed(1);
  const base = el('svg', { class: 'base', 'aria-hidden': 'true' }, o.host);
  const over = el('svg', { class: 'over', 'aria-hidden': 'true' }, o.host);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  const FILLS = [[-20, 's4'], [-10, 's3'], [-5, 's2'], [-2, 's1'], [0, 'shore'], [2.5, 'land'], [12, 'land2'], [24, 'land3']];
  const ISOBATHS = [-90, -75, -50, -40, -30, -20, -15, -10, -5, -2];
  const COASTLINE = 2.5, LOW_WATER = 0, HILLS = [12, 24];

  let view, gFigures, gNames, gRuns, ring, ringText;
  let deepest = 0;      // depth of the deepest basin
  let named = [];       // where the basins with a name stand, px
  let figures = [];     // the soundings that can step aside: { e, x, y }
  let runs = [];        // at most three
  let frame = 0, started = false;
  let at = null;        // where the start ring stands, px
  let keyed = false;    // the ring belongs to the keyboard
  let moved = false;    // and an arrow key has moved it since the last run
  let due = 0;

  const toPx = (x, y) => [(x - view.x0) * view.s, (y - view.y0) * view.s];
  const toWorld = (x, y) => [x / view.s + view.x0, y / view.s + view.y0];

  /* ---------- the still chart ---------- */

  function draw() {
    view = o.layout();
    Sea.set(view);
    const { w, h } = view;
    for (const s of [base, over]) {
      s.setAttribute('width', w); s.setAttribute('height', h); s.setAttribute('viewBox', `0 0 ${w} ${h}`);
      s.replaceChildren();
    }
    const defs = el('defs', {}, base);
    // toward the text the deep isobaths fade out, so the open water becomes the page
    const fade = el('linearGradient', { id: 'fade', gradientUnits: 'userSpaceOnUse', x1: view.fade[0], x2: view.fade[1], y1: 0, y2: 0 }, defs);
    el('stop', { offset: 0, class: 'iso-stop', 'stop-opacity': 0 }, fade);
    el('stop', { offset: 1, class: 'iso-stop' }, fade);
    // and near the words on the water they fade as well, instead of stopping dead at a plate
    if (view.quiet) {
      const all = { x: 0, y: 0, width: w, height: h };
      el('feGaussianBlur', { stdDeviation: 6 }, el('filter', { id: 'soft', filterUnits: 'userSpaceOnUse', ...all }, defs));
      const mask = el('mask', { id: 'clear', maskUnits: 'userSpaceOnUse', ...all }, defs);
      el('rect', { width: w, height: h, fill: '#fff' }, mask);
      const words = el('g', { filter: 'url(#soft)' }, mask);
      for (const [x1, y1, x2, y2] of view.quiet) el('rect', { x: x1 - 4, y: y1 - 4, width: x2 - x1 + 8, height: y2 - y1 + 8 }, words);
    }

    // the heights on a grid of 3 px, a little larger than the chart so that no line closes along its edge
    const CELL = 3, PAD = 3, nx = Math.ceil(w / CELL) + 2 * PAD, ny = Math.ceil(h / CELL) + 2 * PAD;
    const heights = new Float64Array(nx * ny);
    for (let j = 0, k = 0; j < ny; j++)
      for (let i = 0; i < nx; i++, k++) heights[k] = Sea.f(...toWorld((i - PAD) * CELL, (j - PAD) * CELL));
    const lines = new Map();
    const line = level => {
      if (!lines.has(level)) {
        const edge = v => px((v - .5 - PAD) * CELL);
        lines.set(level, contourRings(heights, nx, ny, level)
          .map(r => 'M' + r.slice(0, -1).map(([x, y]) => edge(x) + ' ' + edge(y)).join('L') + 'Z').join(''));
      }
      return lines.get(level);
    };

    for (const [level, tint] of FILLS) el('path', { d: line(level), class: 't-' + tint }, base);
    const gIso = el('g', view.quiet ? { mask: 'url(#clear)' } : {}, base);
    for (const level of ISOBATHS)
      el('path', level > -20 ? { d: line(level), class: 'iso iso-near' } : { d: line(level), class: 'iso', stroke: 'url(#fade)' }, gIso);
    el('path', { d: line(LOW_WATER), class: 'low' }, base);
    el('path', { d: line(COASTLINE), class: 'coast' }, base);
    for (const level of HILLS) el('path', { d: line(level), class: 'hill' }, base);

    gFigures = el('g', {}, base);
    gRuns = el('g', { class: 'course' }, over);
    gNames = el('g', { class: 'names' }, over);
    ring = el('g', { class: 'ring' }, over);
    el('circle', { r: 5.5 }, ring);
    ringText = el('text', { y: -13, 'text-anchor': 'middle' }, ring);

    drawFigures();
    const keep = runs;
    runs = [];
    for (const r of keep) run(r.x, r.y, { quiet: true });
    if (started && !keep.length) first();
    if (at) ask();
  }

  // a depth as a chart prints it: tenths small and low, and only down to 21
  function sounding(x, y, depth, cls, parent) {
    const t = el('text', { x: px(x), y: px(y), class: 'sounding ' + cls, 'text-anchor': 'middle' }, parent);
    if (depth < 20.95) {
      const r = Math.round(depth * 10) / 10, whole = Math.floor(r + 1e-6);
      t.textContent = whole;
      el('tspan', { dy: 3.4, class: 'dec' }, t).textContent = Math.round((r - whole) * 10);
    } else t.textContent = Math.round(depth);
    return t;
  }

  function drawFigures() {
    const { w, h } = view, box = base.getBoundingClientRect();
    const taken = o.avoid().map(r => [r.left - box.left - 24, r.top - box.top - 20, r.right - box.left + 24, r.bottom - box.top + 18]);
    const free = (x, y) => !taken.some(b => x > b[0] && x < b[2] && y > b[1] && y < b[3]);
    const placed = []; // [x, y, distance to keep]
    const crowded = (x, y, r) => placed.some(p => Math.hypot((p[0] - x) * .86, p[1] - y) < Math.max(r, p[2]));

    // named places first: the settled points of the basins
    const basins = o.basins().map(b => ({ name: b.name, ...Sea.descend(...b.seed) }));
    deepest = Math.max(...basins.map(b => b.end));
    named = [];
    for (const b of basins) {
      const [x, y] = toPx(b.x, b.y);
      if (x < 10 || x > w - 10 || y < 40 || y > h - 10 || !free(x - 46, y - 32) || !free(x + 46, y - 8)) continue;
      placed.push([x, y - 14, 60]);
      named.push([x, y]);
      sounding(x, y - 12, b.end, 'main', gNames);
      el('text', { x: px(x), y: px(y - 29), 'text-anchor': 'middle', class: 'name' }, gNames).textContent = b.name;
    }

    // then soundings all over the water: always the same ones, dense near the coast and sparse in the deep
    const course = Sea.descend(...o.first).path.map(p => toPx(...p));
    figures = [];
    const small = view.band && w < 600, k = small ? .66 : Math.max(1, view.s), [from, to] = view.fade;
    let seed = 7;
    const random = () => (seed = seed * 16807 % 2147483647) / 2147483647;
    for (let n = Math.round(w * h / 520); n > 0; n--) {
      const x = random() * w, y = 8 + random() * (h - 22), p = toWorld(x, y), depth = -Sea.f(...p);
      if (depth < .6) continue;
      const far = Math.max(0, (w - x) / view.s - 820), gap = (26 + Math.min(depth, 60) * .62 + far * .15) * k;
      if (x < (view.minX || 14) || x > w - 14 || !free(x, y) || crowded(x, y, gap)) continue;
      if (course.some(q => Math.abs(q[0] - x) < 14 && Math.abs(q[1] - y) < 12)) continue;
      // keep figures off the isobaths where there is room to do so
      const slope = Math.hypot(...Sea.grad(...p)) / view.s, near = Math.min(...[...ISOBATHS, 0].map(l => Math.abs(depth + l)));
      if (slope > 1e-4 && near / slope < (small ? 5 : 7)) continue;
      placed.push([x, y, gap]);
      const e = sounding(x, y + 4, depth, depth < 20 ? '' : 'far', gFigures);
      const shown = .4 + .6 * Math.min(1, Math.max(0, (x - from) / (to - from)));
      if (shown < 1) e.style.opacity = shown.toFixed(2);
      figures.push({ e, x, y });
    }

    // spot heights: land figures stand upright, on the top of the hill
    for (let [x, y] of o.heights) {
      for (let i = 0; i < 400; i++) { const [gx, gy] = Sea.grad(x, y); x += 30 * gx; y += 30 * gy; }
      const [cx, cy] = toPx(x, y), z = Sea.f(x, y);
      if (z < 6 || cx > w - 26 || cy < 10 || cy > h - 10 || !free(cx, cy)) continue;
      el('circle', { cx: px(cx), cy: px(cy), r: 1.3, class: 'spot' }, gFigures);
      el('text', { x: px(cx + 5), y: px(cy + 4), class: 'height' }, gFigures).textContent = Math.round(z);
    }
  }

  /* ---------- the runs ---------- */

  function run(x, y, { quiet, user, time = 1100 } = {}) {
    if (Sea.f(x, y) > 0) return o.say({ land: true });
    const r = Sea.descend(x, y), p = r.path.map(q => toPx(...q)), last = p.length - 1;
    const g = el('g', {}, gRuns), me = { x, y, p, g };
    runs.push(me);
    while (runs.length > 3) runs.shift().g.remove();
    for (const c of runs) c.g.classList.toggle('old', c !== me);
    // figures under a course step aside, and come back when it goes
    for (const t of figures)
      t.e.classList.toggle('under', runs.some(c => c.p.some(q => Math.abs(q[0] - t.x) < 14 && Math.abs(q[1] - t.y) < 11)));

    // length along the course at every step
    const far = [0];
    for (let i = 1; i <= last; i++) far.push(far[i - 1] + Math.hypot(p[i][0] - p[i - 1][0], p[i][1] - p[i - 1][1]));
    const length = far[last];

    let d = 'M' + p[0].map(px).join(' ');
    for (let i = 1, from = 0; i <= last; i++)
      if (far[i] - far[from] > 1.5 || i === last) { d += 'L' + p[i].map(px).join(' '); from = i; }
    const line = el('path', { d, class: 'line', pathLength: 1 }, g);

    // a tick across the course every 20 steps, where there is room for one
    const ticks = [];
    for (let i = 20, from = 0; i < last; i += 20) {
      if (far[i] - far[from] < 7 || length - far[i] < 7) continue;
      const a = p[i - 1], b = p[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
      const ux = -(b[1] - a[1]) / l * 4, uy = (b[0] - a[0]) / l * 4;
      const e = el('path', { d: `M${px(p[i][0] - ux)} ${px(p[i][1] - uy)}l${px(2 * ux)} ${px(2 * uy)}`, class: 'tick' }, g);
      ticks.push({ e, at: far[i] / length });
      from = i;
    }
    el('circle', { cx: p[0][0], cy: p[0][1], r: 5.5, class: 'fix' }, g);
    el('circle', { cx: p[0][0], cy: p[0][1], r: 1.5, class: 'dot' }, g);
    const head = el('circle', { cx: p[last][0], cy: p[last][1], r: 4, class: 'end' }, g);

    const result = { start: r.start, end: r.end, steps: r.steps, best: Math.abs(r.end - deepest) < .2, user: !!user, done: true };
    cancelAnimationFrame(frame);
    if (quiet || calm.matches) return o.say(result);

    // the head of the line is the iterate itself: it moves along the course and the readout counts with it
    const t0 = performance.now();
    let i = 0;
    line.style.strokeDasharray = '1 1';
    const step = now => {
      const u = Math.min(1, Math.max(0, (now - t0) / time)), k = 1 - (1 - u) ** 3;
      if (u === 1) {
        line.style.strokeDasharray = line.style.strokeDashoffset = '';
        for (const t of ticks) t.e.style.opacity = '';
        head.setAttribute('cx', p[last][0]); head.setAttribute('cy', p[last][1]);
        return o.say(result);
      }
      while (i < last && far[i] < k * length) i++;
      const j = Math.max(0, i - 1), part = 1 - (far[i] - k * length) / (far[i] - far[j] || 1);
      head.setAttribute('cx', p[j][0] + (p[i][0] - p[j][0]) * part);
      head.setAttribute('cy', p[j][1] + (p[i][1] - p[j][1]) * part);
      line.style.strokeDashoffset = 1 - k;
      for (const t of ticks) t.e.style.opacity = t.at <= k ? 1 : 0;
      o.say({ start: r.start, end: -Sea.f(...r.path[i]), steps: i });
      frame = requestAnimationFrame(step);
    };
    step(t0);
  }

  function first() {
    started = true;
    if (!runs.length) run(...o.first, { time: 1800 });
  }

  // a random start is only used when its whole course stays on open water, clear of the words
  function random() {
    const box = base.getBoundingClientRect();
    const taken = o.avoid().map(r => [r.left - box.left - 20, r.top - box.top - 20, r.right - box.left + 20, r.bottom - box.top + 20]);
    const bad = ([x, y]) => x < Math.max(12, view.hitX) || x > view.w - 8 || y < 8 || y > view.h - 8
      || taken.some(b => x > b[0] && x < b[2] && y > b[1] && y < b[3]);
    for (let i = 0; i < 900; i++) {
      const q = [Math.random() * view.w, Math.random() * view.h], p = toWorld(...q);
      if (bad(q) || Sea.f(...p) > -1) continue;
      const r = Sea.descend(...p);
      if (Math.hypot(r.x - p[0], r.y - p[1]) * view.s < 90 || r.path.some((a, n) => n % 8 === 0 && bad(toPx(...a)))) continue;
      run(...p, { user: true });
      return q;
    }
  }

  /* ---------- pointer and keys ----------
     Over water a start ring with the depth under it goes with the pointer, which shows that the water can be used.
     With the keyboard, Enter starts a run from a random point; after an arrow key has moved the ring it starts there. */

  function showRing() {
    due = 0;
    const p = at && toWorld(...at), wet = !!p && at[0] >= view.hitX && Sea.f(...p) < 0;
    o.host.classList.toggle('wet', wet && !keyed);
    ring.classList.toggle('on', !!p && (wet || keyed));
    // a printed figure gives way to the ring and its own depth
    for (const t of figures)
      t.e.classList.toggle('near', wet && Math.abs(t.x - at[0]) < 25 && t.y > at[1] - 33 && t.y < at[1] + 15);
    if (!p) return;
    ring.setAttribute('transform', `translate(${px(at[0])} ${px(at[1])})`);
    // no second figure on top of a named depth
    const beside = named.some(q => Math.abs(q[0] - at[0]) < 62 && at[1] - q[1] > -52 && at[1] - q[1] < 22);
    const depth = -Sea.f(...p);
    ringText.textContent = beside || !wet ? '' : depth < 20.95 ? depth.toFixed(1) : Math.round(depth);
  }
  const ask = () => { if (!due) due = requestAnimationFrame(showRing); };
  const local = ev => { const b = base.getBoundingClientRect(); return [ev.clientX - b.left, ev.clientY - b.top]; };

  o.host.addEventListener('pointermove', ev => {
    if (ev.pointerType === 'touch' || !view) return;
    keyed = false; at = local(ev); ask();
  });
  o.host.addEventListener('pointerleave', () => { if (!keyed && view) { at = null; ask(); } });
  o.host.addEventListener('pointerdown', ev => ev.preventDefault()); // a click does not take the focus or select text
  o.host.addEventListener('click', ev => {
    if (!view) return;
    const p = local(ev);
    if (p[0] >= view.hitX) run(...toWorld(...p), { user: true });
  });

  const ARROWS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
  o.host.addEventListener('focus', () => {
    if (!view) return;
    const last = runs[runs.length - 1];
    keyed = true; moved = false;
    at = toPx(...(last ? [last.x, last.y] : o.first));
    ask();
  });
  o.host.addEventListener('blur', () => { if (keyed) { keyed = false; at = null; ask(); } });
  o.host.addEventListener('keydown', ev => {
    if (!view || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const arrow = ARROWS[ev.key];
    if (arrow) {
      ev.preventDefault();
      if (!keyed || !at) return;
      const by = ev.shiftKey ? 30 : 8, q = [at[0] + arrow[0] * by, at[1] + arrow[1] * by];
      if (q[0] < Math.max(6, view.hitX) || q[0] > view.w - 6 || q[1] < 6 || q[1] > view.h - 6) return;
      at = q; moved = true; ask();
    } else if (ev.key === 'Enter' || ev.key === ' ') {
      ev.preventDefault();
      if (moved) run(...toWorld(...at), { user: true });
      else at = random() || at;
      keyed = true; moved = false; ask();
    }
  });

  // the first drawing waits for the fonts (the page calls draw); after that, only when the size really changed
  let timer;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      if (!view) return;
      const v = o.layout();
      if (['w', 'h', 's', 'band'].some(k => v[k] !== view[k]) || Math.abs(v.hitX - view.hitX) > 1) draw();
    }, 140);
  }).observe(o.host);

  return { draw, first, random };
}

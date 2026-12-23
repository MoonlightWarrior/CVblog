/* What the page does with scripts: the theme, the small menu, and the chart with its readout. All text is in the HTML. */
(() => {
  const $ = (s, root = document) => root.querySelector(s);
  const calm = matchMedia('(prefers-reduced-motion: reduce)');

  /* ---------- theme ---------- */
  const root = document.documentElement, night = matchMedia('(prefers-color-scheme: dark)');
  const isDark = () => root.dataset.theme ? root.dataset.theme === 'dark' : night.matches;
  function show(theme) {
    root.dataset.theme = theme;
    const page = getComputedStyle(root).getPropertyValue('--page').trim();
    document.querySelectorAll('meta[name=theme-color]').forEach(m => { m.content = page; });
  }
  $('.theme').addEventListener('click', () => {
    show(isDark() ? 'light' : 'dark');
    try { localStorage.setItem('theme', root.dataset.theme); } catch (e) {}
  });
  // a page that comes back with the Back button may have been left in the other theme
  addEventListener('pageshow', e => {
    if (!e.persisted) return;
    let theme;
    try { theme = localStorage.getItem('theme'); } catch (e) {}
    if (theme === 'dark' || theme === 'light') show(theme);
  });

  /* ---------- the menu on a phone ---------- */
  const menu = $('.menu');
  menu.addEventListener('keydown', e => {
    if (e.key === 'Escape' && menu.open) { menu.open = false; $('summary', menu).focus(); }
  });
  menu.addEventListener('focusout', e => { if (e.relatedTarget && !menu.contains(e.relatedTarget)) menu.open = false; });
  menu.addEventListener('click', e => { if (e.target.closest('a')) menu.open = false; });
  document.addEventListener('pointerdown', e => { if (!menu.contains(e.target)) menu.open = false; });

  /* ---------- the chart ---------- */
  const figure = $('.figure');
  if (!figure) return;
  const say = figure.dataset, sea = $('.sea', figure), legend = $('.legend', figure), read = $('.read', figure), status = $('[role=status]', figure);
  const hero = $('.hero'), who = $('.who'), nav = $('.bar > nav'), tools = $('.tools');
  const band = matchMedia('(max-width: 959px)'), phone = matchMedia('(max-width: 759px)');

  if (matchMedia('(hover: none) and (pointer: coarse)').matches)
    for (const b of figure.querySelectorAll('[data-tap]')) b.textContent = b.dataset.tap;

  const depth = v => v < 20.95 ? v.toFixed(1) : v.toFixed(0);
  function write(s) {
    let text = say.land;
    if (!s.land) {
      text = say.run.replace('{a}', depth(s.start)).replace('{b}', depth(s.end)).replace('{n}', s.steps);
      if (s.done) text += ', ' + (s.best ? say.deepest : say.local).replaceAll(' ', ' ');
    }
    read.textContent = text;
    if (s.user && s.done || s.land) status.textContent = text;
  }

  const start = say.start ? say.start.split(',').map(Number) : [1240, 690];
  const rect = e => e.getBoundingClientRect();
  // the course of the first run on a wide window, and the lower half of the ring round the deepest basin (the isobath of 75)
  const course = Sea.descend(1240, 690).path, [bx, by] = course[course.length - 1];
  const ring = Array.from({ length: 41 }, (_, i) => {
    const a = Math.PI * i / 40;
    let r = 20;
    while (Sea.f(bx + r * Math.cos(a), by + r * Math.sin(a)) < -75) r += 2;
    return [bx + r * Math.cos(a), by + r * Math.sin(a)];
  });

  function layout() {
    const w = sea.clientWidth, h = sea.clientHeight;
    if (band.matches) {
      const big = w > 560, s = big ? h / 940 : w / 760;
      return { band: true, w, h, s, x0: (big ? 1400 : 1440) - w / s, y0: big ? -85 : -100, hitX: 0, minX: big ? 40 : 14, fade: [-2, -1] };
    }
    const from = rect(hero), text = rect(who).right - from.left, words = rect(legend), head = rect(nav);
    const box = r => [r.left - from.left, r.top - from.top, r.right - from.left, r.bottom - from.top];
    // the first run and the ring of the deepest basin show whole: the chart gets a little smaller until both clear the words
    let s = Math.min(h / 840, (w - text - 24) / 776);
    const [, top, right] = box(words);
    const under = (line, dx, dy) => line.some(([x, y]) => w - (1456 - x) * s < right + dx && (y - 12) * s > top - dy);
    while (s > .66 && (under(course, 14, 10) || under(ring, -4, 13))) s *= .99;
    const reach = Math.max(186, ((w - rect(tools).left + from.left + 34) / s - 99) / .86);
    return { band: false, reach, w, h, s, x0: 1456 - w / s, y0: 12, hitX: text + 16, fade: [text + 8, text + 150], quiet: [box(words), box(head)] };
  }

  // no figures behind the text, the tools and the readout, nor right after the words on a line, where one would read as part of it
  function avoid() {
    if (phone.matches) return [];
    const h = rect(hero), l = rect(legend), n = rect(nav), below = { left: l.left, top: l.top, right: l.right + 48, bottom: h.bottom };
    if (band.matches) return [{ ...below, left: h.left }];
    return [
      { left: h.left, top: h.top, right: rect(who).right, bottom: h.bottom },
      { left: n.left, top: n.top, right: n.right + 48, bottom: n.bottom },
      rect(tools), below,
    ];
  }

  const chart = makeChart({
    host: sea, first: start, layout, avoid, say: write,
    basins: () => [{ seed: [790, 560], name: say.deepest }, { seed: [745, 110], name: say.local }, { seed: [1175, 430], name: say.local }],
    heights: [[1130, 250], [1395, 250], [1400, 560], [1140, 590]],
  });

  // draw when the slanted figures have their font, but do not wait long for it.
  // the first run waits for the readout, which counts with it: it is there at once on a wide window. On a phone it comes last,
  // when the water with the course already stands above it
  const fonts = Promise.all(['400', '600'].map(w => document.fonts.load(`italic ${w} 13px "Plex Sound"`))).then(() => document.fonts.ready);
  Promise.race([fonts, new Promise(ok => setTimeout(ok, 1500))]).catch(() => {}).then(() => {
    chart.draw();
    if (calm.matches) return chart.first();
    new IntersectionObserver((entries, io) => {
      if (entries.some(e => e.isIntersecting)) { io.disconnect(); chart.first(); }
    }, { rootMargin: '0px 0px -20px' }).observe(legend);
  });
})();

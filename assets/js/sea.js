/* The sea floor. f(x, y) is a fixed, handwritten function: a coastal ramp plus Gaussians, seen through a smooth warp.
   f > 0 is land, f < 0 is sea, and the depth at a point is -f.
   World units: 760 is one screen of chart, x = 1440 is the right edge of the window. */
const Sea = (() => {
  const DEEP = 51, HIGH = 36, STEEP = 92, SHIFT = STEEP * Math.log(DEEP / HIGH);
  const { sin, cos, exp, hypot } = Math;

  // amplitude, x, y, sigma along, sigma across, rotation in degrees
  const GAUSSIANS = [
    [-13,  850, 470, 420, 330,   0], // the whole approach dips toward the deep
    [-38,  850, 590, 116,  80, -24], // the deepest basin
    [-24,  806,  96, 108,  66,  18], // northern hole
    [ 15,  760, 336, 110,  46,   8], // the bank between them
    [ 18, 1010, 310, 130, 110,   0], // shelf round the headland
    [ 58, 1105, 240, 140,  40,  14], // headland
    [ 26,  990, 204,  42,  22,  30], // its broken point
    [ 62,  902, 178,  22,  12,  24], // islet off the point
    [ 60,  866, 214,  12,   8, -30], // rock
    [ 20, 1150, 456, 128,  84,  -8], // the inner bay, shoaling
    [-10, 1172, 446,  56,  38,  -8], // its hollow
    [ 14, 1062, 440, 100,  36,  78], // the bar across its mouth
    [ 52, 1140, 600, 116,  30, -22], // southern spit
    [ 38, 1034, 652,  40,  20, -34], // its end
    [ 62,  968, 408,  42,  21, -52], // island in the approach
    [ 34,  924, 446,  14,  10,  20], // skerry
    [-27, 1392, 392,  84,  22, -10], // river mouth
    [ 26, 1395, 250,  90,  60,   0], // hill
    [ 30, 1400, 560,  70,  90,  20], // hill
  ].map(([a, x, y, along, across, turn]) => {
    const t = turn * Math.PI / 180;
    return [a, x, y, cos(t), sin(t), 1 / along, 1 / across];
  });

  const ease = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

  // band: the chart stands alone between two parts of the page, so the coast leaves it at the top and at the bottom.
  // otherwise it fills the corner of the window, and the coast comes far enough west there to carry the header tools
  let view = { band: false, reach: 186 };
  const coast = y => 1305 + 42 * sin(y / 190 + .9) + 20 * sin(y / 83 + 2.1) + 68 * ease(700, 980, y)
    + (view.band ? 620 * ease(680, 930, y) + 620 * ease(70, -190, y) : -view.reach * ease(186, 8, y));
  const width = y => 1 - .42 * ease(640, 1000, y);

  function f(X, Y) {
    // warp: the coast gets its irregularity here, and no new minima are created
    const x = X + 17 * sin(Y / 47 + 1.3) + 9 * sin(X / 33 - Y / 61) + 5.2 * sin(Y / 19 + X / 29 + .7) + 2.1 * sin(Y / 8.6 - X / 11);
    const y = Y + 15 * sin(X / 52 + .4) + 8 * sin(Y / 37 + X / 44 + 2.2) + 4.6 * sin(X / 18 - Y / 27) + 1.9 * sin(X / 9.2 + Y / 10 + 1);
    const t = (x - coast(y)) / width(y);
    let v = -DEEP + (DEEP + HIGH) / (1 + exp(-(t + SHIFT) / STEEP)) + 9 * exp(-(t + 105) * (t + 105) / 8000);
    for (const [a, gx, gy, c, s, u1, w1] of GAUSSIANS) {
      const dx = x - gx, dy = y - gy, u = (dx * c + dy * s) * u1, w = (dy * c - dx * s) * w1, q = u * u + w * w;
      if (q < 24) v += a * exp(-q / 2);
    }
    // the corner that carries the tools is low, level ground, so no height line runs through them
    if (!view.band && v > 7 && Y < 220) v += (7 - v) * ease(150, 84, Y - .4 * (X - 1350) - 9 * sin(X / 24));
    return v;
  }

  const grad = (x, y) => {
    const e = .25;
    return [(f(x + e, y) - f(x - e, y)) / (2 * e), (f(x, y + e) - f(x, y - e)) / (2 * e)];
  };

  // plain gradient descent, constant step size. 10 is small enough that f falls at every step from every start on the chart
  const ETA = 10, TOLERANCE = 5e-4, MAX_STEPS = 20000;
  function descend(x, y) {
    const path = [[x, y]];
    let steps = 0;
    for (; steps < MAX_STEPS; steps++) {
      const [gx, gy] = grad(x, y);
      if (hypot(gx, gy) < TOLERANCE) break;
      x -= ETA * gx; y -= ETA * gy;
      path.push([x, y]);
    }
    return { path, steps, x, y, start: -f(...path[0]), end: -f(x, y) };
  }

  return { f, grad, descend, set: v => { view = v; } };
})();

/* contourRings(values, nx, ny, level) -> the closed rings round everything that is >= level on a grid
   of nx * ny values, as arrays of [x, y]. Marching squares, stitched and smoothed the way d3-contour
   does it (Mike Bostock, ISC licence); only what the chart needs. */
const contourRings = (() => {
  // the edges that cross a cell, by which of its corners are inside: 1 bottom left, 2 bottom right, 4 top right, 8 top left
  const T = [1, .5], R = [1.5, 1], B = [1, 1.5], L = [.5, 1];
  const CASES = [
    [], [[B, L]], [[R, B]], [[R, L]],
    [[T, R]], [[B, L], [T, R]], [[T, B]], [[T, L]],
    [[L, T]], [[B, T]], [[L, T], [R, B]], [[R, T]],
    [[L, R]], [[B, R]], [[L, B]], [],
  ];

  return function contourRings(values, nx, ny, level) {
    const rings = [], byStart = new Map(), byEnd = new Map();
    const inside = (x, y) => x >= 0 && y >= 0 && x < nx && y < ny && values[y * nx + x] >= level;
    const key = p => p[0] * 2 + p[1] * (nx + 1) * 4;

    // join a new edge to the open pieces that end or start at its two points
    const add = (a, b) => {
      const s = key(a), e = key(b), before = byEnd.get(s), after = byStart.get(e);
      if (before && after) {
        byEnd.delete(s); byStart.delete(e);
        if (before === after) { before.ring.push(b); rings.push(before.ring); return; }
        const joined = { start: before.start, end: after.end, ring: before.ring.concat(after.ring) };
        byStart.set(joined.start, joined); byEnd.set(joined.end, joined);
      } else if (before) {
        byEnd.delete(s); before.ring.push(b); before.end = e; byEnd.set(e, before);
      } else if (after) {
        byStart.delete(e); after.ring.unshift(a); after.start = s; byStart.set(s, after);
      } else {
        const piece = { start: s, end: e, ring: [a, b] };
        byStart.set(s, piece); byEnd.set(e, piece);
      }
    };

    for (let y = -1; y < ny; y++)
      for (let x = -1; x < nx; x++) {
        const corners = inside(x, y + 1) | inside(x + 1, y + 1) << 1 | inside(x + 1, y) << 2 | inside(x, y) << 3;
        for (const [a, b] of CASES[corners]) add([a[0] + x, a[1] + y], [b[0] + x, b[1] + y]);
      }

    // move every point along its grid line to where the value really is the level
    const between = (v0, v1) => (level - v0) / (v1 - v0) - .5;
    for (const ring of rings)
      for (const p of ring) {
        const [x, y] = p, i = Math.floor(x), j = Math.floor(y), v = values[j * nx + i];
        if (i === x && x > 0 && x < nx) p[0] = x + between(values[j * nx + i - 1], v);
        if (j === y && y > 0 && y < ny) p[1] = y + between(values[(j - 1) * nx + i], v);
      }
    return rings;
  };
})();

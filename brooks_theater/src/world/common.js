import { POSTER_COUNT } from '../textures.js';

// Helpers for items mounted on axis-aligned walls. f is the direction the wall face points
// ('+z', '-z', '+x', '-x'), w is the wall plane coordinate, c0..c1 run along the wall in world
// coordinates and d0..d1 measure outward from the wall face.
export const FRONT = { '+z': 'pz', '-z': 'nz', '+x': 'px', '-x': 'nx' };
export const BACK = { '+z': 'nz', '-z': 'pz', '+x': 'nx', '-x': 'px' };

export function wbox(B, zone, mat, f, w, c0, c1, y0, y1, d0, d1, opts) {
  if (c1 < c0) [c0, c1] = [c1, c0];
  if (f === '+z') return B.box(zone, mat, [c0, y0, w + d0], [c1, y1, w + d1], opts);
  if (f === '-z') return B.box(zone, mat, [c0, y0, w - d1], [c1, y1, w - d0], opts);
  if (f === '+x') return B.box(zone, mat, [w + d0, y0, c0], [w + d1, y1, c1], opts);
  return B.box(zone, mat, [w - d1, y0, c0], [w - d0, y1, c1], opts);
}

export function wpt(f, w, c, y, d) {
  if (f === '+z') return [c, y, w + d];
  if (f === '-z') return [c, y, w - d];
  if (f === '+x') return [w + d, y, c];
  return [w - d, y, c];
}

// Wall with an optional set of rectangular holes; holes are { c0, c1, y0, y1 } along the wall.
export function wall(B, zone, mat, f, w, c0, c1, y0, y1, holes = [], opts) {
  const facing = f[0] === '+' ? 1 : -1;
  if (f[1] === 'z') B.wallZHoles(zone, mat, c0, c1, w, y0, y1, facing, holes.map((h) => ({ x0: h.c0, x1: h.c1, y0: h.y0, y1: h.y1 })), opts);
  else B.wallXHoles(zone, mat, w, c0, c1, y0, y1, facing, holes.map((h) => ({ z0: h.c0, z1: h.c1, y0: h.y0, y1: h.y1 })), opts);
}

export function posterCase(B, zone, f, w, c, y, idx, { pw = 1.0, ph = 1.5, frame = 'cor.frame', lamp = 'g.lamp' } = {}) {
  wbox(B, zone, frame, f, w, c - pw / 2 - 0.07, c + pw / 2 + 0.07, y - ph / 2 - 0.07, y + ph / 2 + 0.07, 0, 0.06, { skip: BACK[f] });
  B.sign(zone, 'poster' + (((idx % POSTER_COUNT) + POSTER_COUNT) % POSTER_COUNT), wpt(f, w, c, y, 0.062), pw, ph, f);
  if (lamp) wbox(B, zone, lamp, f, w, c - 0.32, c + 0.32, y + ph / 2 + 0.12, y + ph / 2 + 0.17, 0, 0.16, { skip: BACK[f] });
}

// Frame and reveals for a real opening of width c0..c1 and height h through a wall of thickness t
// (the wall occupies d in [-t, 0] behind the face).
export function doorFrame(B, zone, f, w, c0, c1, h, t, mat = 'cor.frame') {
  wbox(B, zone, mat, f, w, c0 - 0.09, c0, 0, h + 0.1, 0, 0.05, { skip: BACK[f] + ',ny' });
  wbox(B, zone, mat, f, w, c1, c1 + 0.09, 0, h + 0.1, 0, 0.05, { skip: BACK[f] + ',ny' });
  wbox(B, zone, mat, f, w, c0, c1, h, h + 0.1, 0, 0.05, { skip: BACK[f] });
  if (f[1] === 'z') {
    const za = f === '-z' ? w : w - t, zb = f === '-z' ? w + t : w;
    B.qWallX(zone, mat, c0, za, zb, 0, h, 1);
    B.qWallX(zone, mat, c1, za, zb, 0, h, -1);
    B.qCeil(zone, mat, c0, c1, za, zb, h);
  } else {
    const xa = f === '-x' ? w : w - t, xb = f === '-x' ? w + t : w;
    B.qWallZ(zone, mat, xa, xb, c0, 0, h, 1);
    B.qWallZ(zone, mat, xa, xb, c1, 0, h, -1);
    B.qCeil(zone, mat, xa, xb, c0, c1, h);
  }
}

// A closed door that never opens (other auditoriums, back-of-house).
export function fakeDoor(B, zone, f, w, c, { width = 1.2, h = 2.4, double = false, label = null, labelAbove = false } = {}) {
  const c0 = c - width / 2, c1 = c + width / 2;
  wbox(B, zone, 'cor.frame', f, w, c0 - 0.09, c0, 0, h + 0.1, 0, 0.06, { skip: BACK[f] + ',ny' });
  wbox(B, zone, 'cor.frame', f, w, c1, c1 + 0.09, 0, h + 0.1, 0, 0.06, { skip: BACK[f] + ',ny' });
  wbox(B, zone, 'cor.frame', f, w, c0, c1, h, h + 0.1, 0, 0.06, { skip: BACK[f] });
  wbox(B, zone, 'cor.door', f, w, c0, c1, 0, h, 0, 0.025, { faces: [FRONT[f]] });
  const leaves = double ? [[c0, c], [c, c1]] : [[c0, c1]];
  if (double) wbox(B, zone, 'cor.frame', f, w, c - 0.015, c + 0.015, 0, h, 0.025, 0.03, { faces: [FRONT[f]] });
  for (const [a, b] of leaves) {
    wbox(B, zone, 'cor.metal', f, w, a + 0.12, b - 0.12, 0.98, 1.04, 0.025, 0.085, { skip: BACK[f] });
    wbox(B, zone, 'cor.metal', f, w, a + 0.06, a + 0.1, 0.96, 1.06, 0.025, 0.07, { skip: BACK[f] });
    wbox(B, zone, 'cor.metal', f, w, b - 0.1, b - 0.06, 0.96, 1.06, 0.025, 0.07, { skip: BACK[f] });
    wbox(B, zone, 'cor.metal', f, w, a, b, 0, 0.2, 0.025, 0.03, { faces: [FRONT[f]] });
  }
  if (label) {
    if (labelAbove) B.sign(zone, 'sign.doorNum:' + label, wpt(f, w, c, h + 0.42, 0.012), 0.72, 0.36, f);
    else B.sign(zone, 'sign.doorNum:' + label, wpt(f, w, c1 + 0.55, 1.75, 0.012), 0.6, 0.3, f);
  }
}

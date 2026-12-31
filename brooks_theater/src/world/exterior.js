import * as THREE from 'three';
import { GROUND_Y, LOBBY, WING_E, WING_W, FRONT_DOOR_SETS } from '../config.js';
import { mulberry32, smoothstep } from '../util.js';
import { posterCase } from './common.js';

export const APRON = { x0: -48.3, x1: 48.3, z0: -64, z1: 19.3 };
export const WORLD_BOUNDS = { x0: -125, x1: 125, z0: -85, z1: 95 };
const BACK_Z = -60;
const WH = 12;
const G = GROUND_Y;

export function buildExterior(B) {
  const Z = 'ext';
  B.zone(Z).groundAO = { y: 0, range: 1.6, min: 0.5 };
  const rng = mulberry32(2024);

  // ---------- ground ----------
  for (const [x0, x1, z0, z1] of [
    [-130, 130, APRON.z1, 100], [-130, 130, -90, APRON.z0],
    [-130, APRON.x0, APRON.z0, APRON.z1], [APRON.x1, 130, APRON.z0, APRON.z1]
  ]) B.qFloor(Z, 'ext.asphalt', x0, x1, z0, z1, G);
  B.qFloor(Z, 'ext.pavers', LOBBY.x0, LOBBY.x1, 0, APRON.z1, 0);
  B.qFloor(Z, 'ext.concrete', APRON.x0, LOBBY.x0, WING_W.z1, APRON.z1, 0);
  B.qFloor(Z, 'ext.concrete', LOBBY.x1, APRON.x1, WING_E.z1, APRON.z1, 0);
  B.qFloor(Z, 'ext.concrete', APRON.x0, WING_W.x0, APRON.z0, WING_W.z1, 0);
  B.qFloor(Z, 'ext.concrete', WING_E.x1, APRON.x1, APRON.z0, WING_E.z1, 0);
  B.qFloor(Z, 'ext.concrete', WING_W.x0, WING_E.x1, APRON.z0, BACK_Z, 0);
  B.floorRect(APRON.x0, APRON.x1, APRON.z0, APRON.z1, 0, 'apron');
  B.qWallZ(Z, 'ext.concrete', APRON.x0, APRON.x1, APRON.z1, G, 0, 1);
  B.qWallZ(Z, 'ext.concrete', APRON.x0, APRON.x1, APRON.z0, G, 0, -1);
  B.qWallX(Z, 'ext.concrete', APRON.x0, APRON.z0, APRON.z1, G, 0, -1);
  B.qWallX(Z, 'ext.concrete', APRON.x1, APRON.z0, APRON.z1, G, 0, 1);
  B.box(Z, 'ext.curbRed', [LOBBY.x0, G, APRON.z1 - 0.16], [LOBBY.x1, 0.004, APRON.z1 + 0.004], { faces: ['py', 'pz'] });

  // Parking stalls, wheel stops and a crosswalk to the entrance.
  const rows = [{ z0: 24, z1: 29.4, front: 24 }, { z0: 36, z1: 41.4, front: 36 }, { z0: 41.4, z1: 46.8, front: 46.8 }, { z0: 53, z1: 58.4, front: 53 }];
  const stalls = [];
  for (const r of rows) {
    for (const s of [-1, 1]) {
      for (let k = 0; k <= 20; k++) {
        const x = s * (6 + 2.7 * k);
        B.quad(Z, 'ext.paint', [x - 0.06, G + 0.002, r.z1], [0.12, 0, 0], [0, 0, -(r.z1 - r.z0)]);
        if (k < 20) {
          const cx = s * (6 + 2.7 * k + 1.35);
          const wz = r.front === r.z0 ? r.z0 + 0.75 : r.z1 - 0.75;
          B.box(Z, 'ext.wheelStop', [cx - 0.9, G, wz - 0.08], [cx + 0.9, G + 0.12, wz + 0.08], { skip: 'ny' });
          stalls.push({ x: cx, z: (r.z0 + r.z1) / 2, dir: r.front === r.z0 ? -1 : 1 });
        }
      }
    }
  }
  for (let x = -5.5; x <= 5.6; x += 1.0) B.quad(Z, 'ext.paint', [x - 0.25, G + 0.002, 23.2], [0.5, 0, 0], [0, 0, -3.6]);

  // Parked cars (a fixed, pseudo-random selection of stalls).
  const carRng = mulberry32(77);
  for (const st of stalls) {
    if (carRng() > 0.24) continue;
    const mat = 'ext.car' + Math.floor(carRng() * 7);
    const { x, z, dir } = st;
    const y0 = G;
    B.box(Z, mat, [x - 0.9, y0 + 0.32, z - 2.2], [x + 0.9, y0 + 1.0, z + 2.2], { skip: 'ny' });
    B.box(Z, 'ext.carWindow', [x - 0.8, y0 + 1.0, z - 1.05 + dir * 0.25], [x + 0.8, y0 + 1.48, z + 1.05 + dir * 0.25], { skip: 'ny,py' });
    B.box(Z, mat, [x - 0.8, y0 + 1.48, z - 1.0 + dir * 0.25], [x + 0.8, y0 + 1.56, z + 1.0 + dir * 0.25], { skip: 'ny' });
    const tailZ = dir < 0 ? z + 2.201 : z - 2.201;
    B.box(Z, 'g.tail', [x - 0.82, y0 + 0.78, tailZ - 0.004], [x - 0.5, y0 + 0.9, tailZ + 0.004], { faces: [dir < 0 ? 'pz' : 'nz'] });
    B.box(Z, 'g.tail', [x + 0.5, y0 + 0.78, tailZ - 0.004], [x + 0.82, y0 + 0.9, tailZ + 0.004], { faces: [dir < 0 ? 'pz' : 'nz'] });
    for (const wx of [-0.82, 0.82]) {
      for (const wz of [-1.4, 1.4]) B.cyl(Z, 'ext.tire', x + wx, y0 + 0.33, z + wz, 0.33, 0.33, 0.24, 12, { rot: [0, 0, Math.PI / 2] });
    }
    B.solid(x - 0.95, x + 0.95, z - 2.25, z + 2.25, -1, 1.6);
  }

  // ---------- building shell ----------
  B.qWallZ(Z, 'ext.mosaic', WING_W.x0, WING_W.x1, WING_W.z1, 0, WH, 1);
  B.qWallZ(Z, 'ext.stucco', WING_E.x0, WING_E.x1, WING_E.z1, 1.3, WH, 1);
  B.qWallZ(Z, 'ext.stone', WING_E.x0, WING_E.x1, WING_E.z1, 0, 1.3, 1);
  B.box(Z, 'ext.stone', [WING_E.x0, 1.3, WING_E.z1], [WING_E.x1, 1.42, WING_E.z1 + 0.1], { skip: 'nz,nx,px' });
  B.qWallX(Z, 'ext.stucco', LOBBY.x0, 0, WING_W.z1, 0, WH, 1);
  B.qWallX(Z, 'ext.stucco', LOBBY.x1, 0, WING_E.z1, 0, WH, -1);
  B.qWallX(Z, 'ext.stucco', WING_W.x0, BACK_Z, WING_W.z1, 0, WH, -1);
  B.qWallX(Z, 'ext.stucco', WING_E.x1, BACK_Z, WING_E.z1, 0, WH, 1);
  B.qWallZ(Z, 'ext.stucco', WING_W.x0, WING_E.x1, BACK_Z, 0, WH, -1);
  for (const [x0, x1] of [[WING_W.x0, WING_W.x1], [WING_E.x0, WING_E.x1]]) {
    B.box(Z, 'ext.stone', [x0 - 0.1, WH - 0.45, WING_E.z1], [x1 + 0.1, WH, WING_E.z1 + 0.3], { skip: 'nz' });
  }
  B.box(Z, 'ext.stuccoBlue', [WING_W.x0, WH - 0.45, BACK_Z - 0.3], [WING_E.x1, WH, BACK_Z], { skip: 'pz' });
  B.solid(WING_W.x0, WING_W.x1, 15.0, 15.6, -1, 13);
  B.solid(WING_E.x0, WING_E.x1, 15.0, 15.6, -1, 13);
  B.solid(LOBBY.x0 - 0.3, LOBBY.x0, 0, 15.6, -1, 13);
  B.solid(LOBBY.x1, LOBBY.x1 + 0.3, 0, 15.6, -1, 13);
  B.solid(WING_W.x0 - 0.2, WING_W.x0, BACK_Z, 15.6, -1, 13);
  B.solid(WING_E.x1, WING_E.x1 + 0.2, BACK_Z, 15.6, -1, 13);
  B.solid(WING_W.x0, WING_E.x1, BACK_Z - 0.2, BACK_Z, -1, 13);

  // ---------- lobby facade ----------
  const mull = [];
  for (let x = LOBBY.x0; x <= LOBBY.x1 + 1e-6; x += 1.5) mull.push(+x.toFixed(2));
  for (const s of FRONT_DOOR_SETS) mull.push(s.x0, s.x1);
  const xs = [...new Set(mull)].filter((x) => !FRONT_DOOR_SETS.some((s) =>
    (x > s.x0 + 0.01 && x < s.x1 - 0.01) || (Math.abs(x - s.x0) > 0.01 && Math.abs(x - s.x0) < 0.6) || (Math.abs(x - s.x1) > 0.01 && Math.abs(x - s.x1) < 0.6)
  )).sort((a, b) => a - b);
  for (let i = 0; i < xs.length - 1; i++) {
    const a = xs[i], b = xs[i + 1];
    const door = FRONT_DOOR_SETS.some((s) => Math.abs(s.x0 - a) < 0.01 && Math.abs(s.x1 - b) < 0.01);
    B.qWallZ(Z, 'glass.ext', a, b, 0, door ? 2.78 : 0.1, 4.1, 1);
    if (!door) B.box(Z, 'ext.dark', [a, 0, -0.06], [b, 0.1, 0.06], { skip: 'ny' });
  }
  for (const x of xs) B.box(Z, 'ext.dark', [x - 0.05, 0, -0.08], [x + 0.05, 4.2, 0.08], { skip: 'ny' });
  B.box(Z, 'ext.dark', [LOBBY.x0, 4.1, -0.08], [LOBBY.x1, 4.2, 0.08]);
  for (const s of FRONT_DOOR_SETS) B.box(Z, 'ext.dark', [s.x0, 2.7, -0.08], [s.x1, 2.78, 0.08]);
  B.qWallZ(Z, 'ext.red', LOBBY.x0, LOBBY.x1, 0, 4.2, 6.6, 1);
  B.qWallZ(Z, 'g.warmWindow', -14, 14, 0.01, 6.6, 10.2, 1);
  B.qWallZ(Z, 'ext.stucco', LOBBY.x0, -14, 0, 6.6, 10.2, 1);
  B.qWallZ(Z, 'ext.stucco', 14, LOBBY.x1, 0, 6.6, 10.2, 1);
  B.qWallZ(Z, 'ext.stucco', LOBBY.x0, LOBBY.x1, 0, 10.2, 12.7, 1);
  for (let x = -12; x <= 12.01; x += 2) B.box(Z, 'ext.blue', [x - 0.1, 6.6, 0], [x + 0.1, 10.2, 0.16], { skip: 'nz,ny,py' });
  B.box(Z, 'ext.blue', [-14.1, 6.45, 0], [14.1, 6.62, 0.22], { skip: 'nz' });
  B.box(Z, 'ext.blue', [-14.1, 10.18, 0], [14.1, 10.35, 0.22], { skip: 'nz' });
  B.box(Z, 'ext.stone', [LOBBY.x0 - 0.15, 12.5, 0], [LOBBY.x1 + 0.15, 12.8, 0.4], { skip: 'nz' });
  B.qWallX(Z, 'ext.stucco', LOBBY.x0, -0.2, 0, WH, 12.8, -1);
  B.qWallX(Z, 'ext.stucco', LOBBY.x1, -0.2, 0, WH, 12.8, 1);
  B.qWallZ(Z, 'ext.stucco', LOBBY.x0, LOBBY.x1, -0.2, WH, 12.8, -1);
  // Big blue portal frame and neon trim.
  B.box(Z, 'ext.blue', [-14.9, 4.95, 0], [-14.1, 13.3, 0.95], { skip: 'nz,ny' });
  B.box(Z, 'ext.blue', [14.1, 4.95, 0], [14.9, 13.3, 0.95], { skip: 'nz,ny' });
  B.box(Z, 'ext.blue', [-14.9, 12.6, 0], [14.9, 13.3, 0.95], { skip: 'nz' });
  B.box(Z, 'g.neonBlue', [-14.16, 4.95, 0.95], [-14.1, 12.6, 0.97], { faces: ['pz'] });
  B.box(Z, 'g.neonBlue', [14.1, 4.95, 0.95], [14.16, 12.6, 0.97], { faces: ['pz'] });
  B.box(Z, 'g.neonBlue', [-14.1, 12.6, 0.95], [14.1, 12.66, 0.97], { faces: ['pz'] });
  B.box(Z, 'g.neonRed', [LOBBY.x0, 6.36, 0.0], [LOBBY.x1, 6.42, 0.05], { faces: ['pz', 'py'] });
  B.sign(Z, 'sign.atcRoof', [0, 14.62, 0.5], 10, 3.9, '+z');

  // Red canopy with neon stripes and downlights.
  const cz = 5.2;
  B.box(Z, 'ext.red', [-13, 4.35, 0], [13, 4.95, cz], { skip: 'nz,ny' });
  B.qCeil(Z, 'ext.dark', -13, 13, 0, cz, 4.35);
  B.box(Z, 'g.neonYellow', [-13, 4.47, cz], [13, 4.52, cz + 0.03], { faces: ['pz'] });
  B.box(Z, 'g.neonYellow', [-13, 4.78, cz], [13, 4.83, cz + 0.03], { faces: ['pz'] });
  for (let x = -12; x <= 12.01; x += 3) {
    for (const z of [1.5, 3.8]) {
      B.cyl(Z, 'g.lamp', x, 4.335, z, 0.13, 0.13, 0.012, 12);
      B.quad(Z, 'add.pool', [x - 2.2, 0.012, z + 2.2], [4.4, 0, 0], [0, 0, -4.4], { uv: 'unit' });
    }
  }
  for (const x of [-12.6, 12.6]) {
    B.cyl(Z, 'ext.metal', x, 0, cz - 0.3, 0.1, 0.1, 4.35, 10);
    B.solid(x - 0.18, x + 0.18, cz - 0.48, cz - 0.12, -1, 5);
  }

  // Wing posters and plaza-side posters.
  for (const [i, x] of [[0, 23.6], [3, 29.1], [6, 34.6], [9, 40.1]]) {
    posterCase(B, Z, '+z', WING_E.z1, x, 3.3, i, { pw: 2.2, ph: 3.3, frame: 'ext.dark' });
    B.quad(Z, 'add.pool', [x - 1.8, 0.012, WING_E.z1 + 3.4], [3.6, 0, 0], [0, 0, -3.4], { uv: 'unit' });
  }
  for (const [i, x] of [[1, -40.1], [4, -34.6], [7, -29.1]]) {
    posterCase(B, Z, '+z', WING_W.z1, x, 3.3, i, { pw: 2.2, ph: 3.3, frame: 'ext.dark' });
    B.quad(Z, 'add.pool', [x - 1.8, 0.012, WING_W.z1 + 3.4], [3.6, 0, 0], [0, 0, -3.4], { uv: 'unit' });
  }
  for (const [i, z] of [[2, 5.6], [5, 11.2]]) {
    posterCase(B, Z, '+x', LOBBY.x0, z, 2.5, i + 6, { pw: 1.6, ph: 2.4, frame: 'ext.dark' });
    posterCase(B, Z, '-x', LOBBY.x1, z, 2.5, i + 1, { pw: 1.6, ph: 2.4, frame: 'ext.dark' });
  }

  // Stone ticket booth.
  const tb = { x0: -2.1, x1: 2.1, z0: 10.1, z1: 12.4 };
  B.box(Z, 'ext.stone', [tb.x0, 0, tb.z0], [tb.x1, 1.05, tb.z1], { skip: 'ny' });
  B.box(Z, 'ext.booth', [tb.x0 - 0.05, 1.05, tb.z0 - 0.05], [tb.x1 + 0.05, 1.12, tb.z1 + 0.05], { skip: 'ny' });
  B.box(Z, 'glass.ext', [tb.x0 + 0.06, 1.12, tb.z0 + 0.06], [tb.x1 - 0.06, 2.45, tb.z1 - 0.06], { skip: 'ny,py' });
  B.qWallZ(Z, 'g.warmWindow', tb.x0 + 0.1, tb.x1 - 0.1, tb.z0 + 0.12, 1.12, 2.45, 1);
  for (const [x, z] of [[tb.x0, tb.z0], [tb.x1, tb.z0], [tb.x0, tb.z1], [tb.x1, tb.z1]]) {
    B.box(Z, 'ext.booth', [x - 0.06, 1.12, z - 0.06], [x + 0.06, 2.45, z + 0.06], { skip: 'ny,py' });
  }
  B.box(Z, 'ext.red', [tb.x0 - 0.35, 2.45, tb.z0 - 0.35], [tb.x1 + 0.35, 2.75, tb.z1 + 0.35]);
  B.box(Z, 'ext.booth', [-1.25, 2.75, tb.z1 + 0.1], [1.25, 3.4, tb.z1 + 0.3], { skip: 'ny' });
  B.sign(Z, 'sign.tickets', [0, 3.075, tb.z1 + 0.302], 2.3, 0.575, '+z');
  B.solid(tb.x0 - 0.1, tb.x1 + 0.1, tb.z0 - 0.1, tb.z1 + 0.1, -1, 3);

  // Planters, palms and shrubs.
  const palm = (x, z, h, seed) => {
    const r = mulberry32(seed);
    const lean = (r() - 0.5) * 0.9;
    let px = x, py = 0;
    for (let i = 0; i < 4; i++) {
      const nx = x + lean * ((i + 1) / 4) ** 2, ny = (h * (i + 1)) / 4;
      B.tube(Z, 'ext.bark', [px, py, z], [nx, ny, z], 0.27 - i * 0.035, 8);
      px = nx; py = ny;
    }
    B.cyl(Z, 'ext.bark', px, py - 0.35, z, 0.3, 0.18, 0.5, 8);
    const n = 11;
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2 + r() * 0.35;
      const dx = Math.cos(a), dz = Math.sin(a);
      const len = 3.0 + r() * 0.9, droop = 0.7 + r() * 0.6;
      const p0 = [px, py, z];
      const p1 = [px + dx * len * 0.5, py + 0.35, z + dz * len * 0.5];
      const p2 = [px + dx * len, py - droop, z + dz * len];
      const w1 = 0.62, w2 = 0.34;
      B.quad(Z, 'ext.frond', [p0[0] + dz * w1 / 2, p0[1], p0[2] - dx * w1 / 2], [p1[0] - p0[0], p1[1] - p0[1], p1[2] - p0[2]], [-dz * w1, 0, dx * w1]);
      B.quad(Z, 'ext.frond', [p1[0] + dz * w2 / 2, p1[1], p1[2] - dx * w2 / 2], [p2[0] - p1[0], p2[1] - p1[1], p2[2] - p1[2]], [-dz * w2, 0, dx * w2]);
    }
    B.solid(x - 0.32, x + 0.32, z - 0.32, z + 0.32, -1, h);
  };
  const shrub = (x, z, s) => {
    const m = new THREE.Matrix4().compose(new THREE.Vector3(x, s * 0.45, z), new THREE.Quaternion(), new THREE.Vector3(s, s * 0.75, s));
    B.geom(Z, 'ext.shrub', new THREE.IcosahedronGeometry(0.62, 1), m);
  };
  for (const [x, z] of [[-11.5, 9.0], [11.5, 9.0], [-11.5, 15.8], [11.5, 15.8]]) {
    B.box(Z, 'ext.stone', [x - 1.2, 0, z - 1.2], [x + 1.2, 0.62, z + 1.2], { skip: 'ny,py' });
    B.box(Z, 'ext.stone', [x - 1.25, 0.62, z - 1.25], [x + 1.25, 0.7, z + 1.25], { skip: 'ny' });
    B.qFloor(Z, 'ext.soil', x - 1.1, x + 1.1, z - 1.1, z + 1.1, 0.705);
    palm(x, z, 6.5 + rng() * 2.2, Math.floor(x * 100 + z * 7) >>> 0);
    for (let k = 0; k < 3; k++) shrub(x + (rng() - 0.5) * 1.4, z + (rng() - 0.5) * 1.4, 0.6 + rng() * 0.3);
    B.solid(x - 1.25, x + 1.25, z - 1.25, z + 1.25, -1, 0.9);
  }
  for (const x of [-38, -26, 26, 38]) {
    B.cyl(Z, 'ext.metal', x, 0, 17.6, 0.75, 0.75, 0.02, 16);
    palm(x, 17.6, 7.2 + rng() * 2, 900 + Math.abs(x));
  }
  for (let x = 20; x < 44; x += 2.6) shrub(x, 16.0, 0.75);
  for (let x = -43; x < -24; x += 2.6) shrub(x, 16.0, 0.75);

  // Neon pylon at the corner of the west wing.
  const T = { x0: -22.4, x1: -20.8, z0: 16.7, z1: 17.9, h: 17.5 };
  B.box(Z, 'ext.dark', [T.x0, 0, T.z0], [T.x1, T.h, T.z1], { skip: 'ny' });
  B.box(Z, 'ext.red', [T.x0 - 0.2, T.h, T.z0 - 0.2], [T.x1 + 0.2, T.h + 0.45, T.z1 + 0.2]);
  B.sign(Z, 'sign.atcTower', [(T.x0 + T.x1) / 2, 12.6, T.z1 + 0.012], 1.35, 5.4, '+z');
  B.sign(Z, 'sign.atcTower', [T.x1 + 0.012, 12.6, (T.z0 + T.z1) / 2], 1.05, 4.2, '+x');
  for (const x of [T.x0, T.x1]) B.box(Z, 'g.neonRed', [x - 0.03, 0.6, T.z1 - 0.03], [x + 0.03, T.h, T.z1 + 0.03]);
  B.box(Z, 'g.neonBlue', [T.x0, 8.9, T.z1], [T.x1, 8.96, T.z1 + 0.03], { faces: ['pz'] });
  B.solid(T.x0, T.x1, T.z0, T.z1, -1, T.h);

  // Lamp posts with light pools.
  const lamps = [[-36, 19.0], [-18, 19.0], [18, 19.0], [36, 19.0], [-30, 41.4], [-12, 41.4], [12, 41.4], [30, 41.4]];
  for (const [x, z] of lamps) {
    const y0 = z > APRON.z1 ? G : 0;
    B.cyl(Z, 'ext.concrete', x, y0, z, 0.32, 0.36, 0.55, 12);
    B.cyl(Z, 'ext.metal', x, y0 + 0.55, z, 0.08, 0.11, 8.6, 10);
    B.box(Z, 'ext.metal', [x - 0.05, y0 + 8.9, z - 1.1], [x + 0.05, y0 + 9.0, z + 1.1]);
    for (const s of [-1, 1]) {
      const hz = z + s * 1.15;
      B.box(Z, 'ext.dark', [x - 0.3, y0 + 8.82, hz - 0.45], [x + 0.3, y0 + 9.02, hz + 0.45], { skip: 'ny' });
      B.box(Z, 'g.lamp', [x - 0.25, y0 + 8.81, hz - 0.4], [x + 0.25, y0 + 8.82, hz + 0.4], { faces: ['ny'] });
      B.quad(Z, 'add.pool', [x - 8, hz > APRON.z1 ? G + 0.006 : 0.012, hz + 8], [16, 0, 0], [0, 0, -16], { uv: 'unit' });
    }
    B.solid(x - 0.36, x + 0.36, z - 0.36, z + 0.36, -1, 10);
  }

  // ---------- sky, stars and distant mountains (not merged) ----------
  const grp = B.group(Z);
  const skyGeo = new THREE.SphereGeometry(900, 48, 24);
  const pos = skyGeo.attributes.position;
  const cols = new Float32Array(pos.count * 3);
  const cTop = new THREE.Color(0x070a24), cMid = new THREE.Color(0x232a66), cHor = new THREE.Color(0x7a4a6e);
  const cSun = new THREE.Color(0xf08a4b), cLow = new THREE.Color(0x14121e), c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) / 900, y = pos.getY(i) / 900, z = pos.getZ(i) / 900;
    if (y < 0) c.copy(cLow).lerp(cHor, smoothstep(-0.12, 0, y));
    else {
      c.copy(cHor).lerp(cMid, smoothstep(0, 0.28, y)).lerp(cTop, smoothstep(0.25, 0.85, y));
      const west = Math.max(0, -x * 0.85 + z * 0.25);
      c.lerp(cSun, west * west * (1 - smoothstep(0, 0.3, y)) * 0.9);
    }
    cols[i * 3] = c.r; cols[i * 3 + 1] = c.g; cols[i * 3 + 2] = c.b;
  }
  skyGeo.setAttribute('color', new THREE.BufferAttribute(cols, 3));
  const sky = new THREE.Mesh(skyGeo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -10;
  grp.add(sky);

  const starPos = [];
  const sr = mulberry32(99);
  while (starPos.length < 2400) {
    const u = sr() * 2 - 1, th = sr() * Math.PI * 2;
    const y = Math.abs(u);
    if (y < 0.12) continue;
    const r = Math.sqrt(1 - y * y);
    starPos.push(Math.cos(th) * r * 850, y * 850, Math.sin(th) * r * 850);
  }
  const starGeo = new THREE.BufferGeometry();
  starGeo.setAttribute('position', new THREE.Float32BufferAttribute(starPos, 3));
  const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0xdfe6ff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
  stars.renderOrder = -9;
  grp.add(stars);

  const mtnTex = B.tex.get('mountains');
  mtnTex.repeat.set(3, 1);
  const mtn = new THREE.Mesh(new THREE.CylinderGeometry(780, 780, 95, 64, 1, true),
    new THREE.MeshBasicMaterial({ map: mtnTex, transparent: true, alphaTest: 0.4, side: THREE.BackSide, fog: false, color: 0x8b7cb0, depthWrite: false }));
  mtn.position.y = 26;
  mtn.renderOrder = -8;
  grp.add(mtn);

  // ---------- real-time exterior lights (added to the scene root by main) ----------
  const hemi = new THREE.HemisphereLight(0x8a96e0, 0x3b3046, 2.3);
  const sun = new THREE.DirectionalLight(0xffa25e, 2.6);
  sun.position.set(-125, 46, 62);
  sun.target.position.set(0, 0, 8);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const sc = sun.shadow.camera;
  sc.left = -80; sc.right = 80; sc.top = 70; sc.bottom = -70; sc.near = 10; sc.far = 330;
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = 3;
  const fill = new THREE.DirectionalLight(0x7088e0, 0.7);
  fill.position.set(80, 60, 90);
  return { lights: [hemi, sun, sun.target, fill], sun };
}

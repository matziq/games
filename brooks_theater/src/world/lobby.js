import { LOBBY, PORTAL, FRONT_DOOR_SETS } from '../config.js';
import { wall, wbox, posterCase, BACK } from './common.js';

export function buildLobby(B) {
  const Z = 'lobby', L = LOBBY;
  const H = L.h;

  // ---- baked lighting ----
  B.ambient(Z, [0.15, 0.125, 0.115]);
  B.room(Z, L.x0, 0, L.z0, L.x1, H, L.z1);
  const trussZ = [-5, -11, -17, -23];
  for (const z of trussZ) {
    for (const x of [-12, -6, 0, 6, 12]) {
      B.light(Z, { p: [x, 9.3, z], c: [1, 0.86, 0.68], i: 1.35, range: 15, r0: 6.5, dir: [0, -1, 0], inner: 0.6, outer: 1.2 });
    }
  }
  for (let x = -7.5; x <= 7.5; x += 3) B.light(Z, { p: [x, 3.4, -20.1], c: [1, 0.84, 0.58], i: 0.75, range: 4.5, r0: 1.4 });
  B.light(Z, { p: [0, 5, -24.4], c: [0.55, 0.65, 1], i: 0.55, range: 9, r0: 4 });
  B.light(Z, { p: [-16.6, 6.8, -7], c: [0.35, 0.5, 1], i: 0.5, range: 9, r0: 3 });
  B.light(Z, { p: [16.6, 6.8, -7], c: [0.35, 0.5, 1], i: 0.5, range: 9, r0: 3 });
  B.light(Z, { p: [0, 3.6, -1.6], c: [0.95, 0.88, 0.8], i: 0.55, range: 8, r0: 3 });

  // ---- floors ----
  B.qFloor(Z, 'lob.stoneFloor', L.x0, L.x1, L.z0, -17, 0);
  B.qFloor(Z, 'lob.carpet', L.x0, L.x1, -17, L.z1, 0);
  B.box(Z, 'lob.steel', [L.x0, 0, -17.03], [L.x1, 0.008, -16.97], { faces: ['py'] });
  for (const s of FRONT_DOOR_SETS) B.quad(Z, 'lob.mat', [s.x0 - 0.3, 0.006, 0], [s.x1 - s.x0 + 0.6, 0, 0], [0, 0, -2.8], { uv: 'unit' });
  B.floorRect(L.x0, L.x1, L.z0, L.z1 + 0.05, 0, 'lobby');

  // ---- walls ----
  const portal = [{ c0: PORTAL.z0, c1: PORTAL.z1, y0: 0, y1: PORTAL.h }];
  for (const [f, x] of [['+x', L.x0], ['-x', L.x1]]) {
    wall(B, Z, 'lob.gold', f, x, L.z0, L.z1, 0.15, H, portal);
    wall(B, Z, 'lob.black', f, x, L.z0, L.z1, 0, 0.15, portal);
    // Stone portal surround and reveals into the hallway.
    wbox(B, Z, 'lob.stone', f, x, PORTAL.z0 - 0.7, PORTAL.z0, 0, PORTAL.h + 0.75, 0, 0.25, { skip: BACK[f] + ',ny' });
    wbox(B, Z, 'lob.stone', f, x, PORTAL.z1, PORTAL.z1 + 0.7, 0, PORTAL.h + 0.75, 0, 0.25, { skip: BACK[f] + ',ny' });
    wbox(B, Z, 'lob.stone', f, x, PORTAL.z0 - 0.7, PORTAL.z1 + 0.7, PORTAL.h, PORTAL.h + 0.75, 0, 0.25, { skip: BACK[f] });
    const xa = f === '+x' ? x - 0.2 : x, xb = f === '+x' ? x : x + 0.2;
    B.qWallZ(Z, 'lob.stone', xa, xb, PORTAL.z0, 0, PORTAL.h, 1);
    B.qWallZ(Z, 'lob.stone', xa, xb, PORTAL.z1, 0, PORTAL.h, -1);
    B.qCeil(Z, 'lob.stone', xa, xb, PORTAL.z0, PORTAL.z1, PORTAL.h);
    B.qFloor(Z, 'lob.carpet', xa, xb, PORTAL.z0, PORTAL.z1, 0);
    B.sign(Z, f === '-x' ? 'sign.hallE' : 'sign.hallW', [f === '-x' ? x - 0.262 : x + 0.262, 5.05, (PORTAL.z0 + PORTAL.z1) / 2], 3.8, 0.71, f);
    // Neon bands.
    for (const [mat, y] of [['g.neonBlue', 7.0], ['g.neonRed', 7.32]]) {
      wbox(B, Z, mat, f, x, L.z0 + 0.6, L.z1 - 0.6, y, y + 0.06, 0, 0.05, { skip: BACK[f] });
    }
    B.solid(f === '+x' ? x - 0.2 : x, f === '+x' ? x : x + 0.2, L.z0, PORTAL.z0, -1, 12);
    B.solid(f === '+x' ? x - 0.2 : x, f === '+x' ? x : x + 0.2, PORTAL.z1, L.z1, -1, 12);
    B.solid(f === '+x' ? x : x - 0.25, f === '+x' ? x + 0.25 : x, PORTAL.z0 - 0.7, PORTAL.z0, -1, 5);
    B.solid(f === '+x' ? x : x - 0.25, f === '+x' ? x + 0.25 : x, PORTAL.z1, PORTAL.z1 + 0.7, -1, 5);
  }
  for (const [z, i] of [[-3.4, 0], [-6.4, 3], [-9.4, 6], [-19.2, 8], [-22.6, 11]]) {
    posterCase(B, Z, '+x', L.x0, z, 2.0, i, { pw: 1.2, ph: 1.8, frame: 'lob.black' });
  }
  for (const [z, i] of [[-8.6, 2], [-19.2, 5], [-22.6, 9]]) {
    posterCase(B, Z, '-x', L.x1, z, 2.0, i, { pw: 1.2, ph: 1.8, frame: 'lob.black' });
  }

  // Back wall: tiled backsplash, menu boards and the big ATC screen.
  wall(B, Z, 'lob.blackTile', '+z', L.z0, L.x0, L.x1, 0, 3.2);
  wall(B, Z, 'lob.gold', '+z', L.z0, L.x0, L.x1, 3.2, H);
  for (let i = 0; i < 5; i++) {
    const x = -8.4 + i * 4.2;
    wbox(B, Z, 'lob.black', '+z', L.z0, x - 1.92, x + 1.92, 3.36, 5.86, 0, 0.08, { skip: 'nz' });
    B.sign(Z, 'menu' + i, [x, 4.61, L.z0 + 0.082], 3.7, 2.31, '+z');
  }
  wbox(B, Z, 'g.neonBlue', '+z', L.z0, -10.6, 10.6, 3.2, 3.26, 0, 0.05, { skip: 'nz' });
  wbox(B, Z, 'g.neonBlue', '+z', L.z0, -10.6, 10.6, 6.04, 6.1, 0, 0.05, { skip: 'nz' });
  wbox(B, Z, 'lob.black', '+z', L.z0, -5.4, 5.4, 6.5, 9.9, 0, 0.12, { skip: 'nz' });
  B.sign(Z, 'sign.bigScreen', [0, 8.2, L.z0 + 0.122], 10.4, 2.92, '+z');
  B.solid(L.x0, L.x1, L.z0 - 0.2, L.z0, -1, 12);

  // Front wall interior: band above the storefront, dusk clerestory, top band.
  wall(B, Z, 'lob.gold', '-z', L.z1, L.x0, L.x1, 4.2, 6.6);
  wall(B, Z, 'g.duskGlass', '-z', L.z1 - 0.01, -14, 14, 6.6, 10.2);
  wall(B, Z, 'lob.gold', '-z', L.z1, L.x0, -14, 6.6, 10.2);
  wall(B, Z, 'lob.gold', '-z', L.z1, 14, L.x1, 6.6, 10.2);
  wall(B, Z, 'lob.gold', '-z', L.z1, L.x0, L.x1, 10.2, H);
  for (let x = -14; x <= 14.01; x += 2) wbox(B, Z, 'lob.blue', '-z', L.z1, x - 0.1, x + 0.1, 6.6, 10.2, 0.0, 0.12, { skip: 'pz' });
  wbox(B, Z, 'lob.blue', '-z', L.z1, -14.1, 14.1, 6.5, 6.66, 0, 0.14, { skip: 'pz' });
  wbox(B, Z, 'lob.blue', '-z', L.z1, -14.1, 14.1, 10.14, 10.3, 0, 0.14, { skip: 'pz' });
  B.sign(Z, 'sign.thanks', [0, 5.4, L.z1 - 0.015], 6.4, 0.8, '-z');

  // ---- open ceiling: trusses, ducts, stage lights ----
  B.qCeil(Z, 'lob.ceiling', L.x0, L.x1, L.z0, L.z1, H);
  for (const z of trussZ) {
    B.box(Z, 'lob.steel', [L.x0, 10.3, z - 0.08], [L.x1, 10.44, z + 0.08], { skip: 'nx,px' });
    B.box(Z, 'lob.steel', [L.x0, 9.36, z - 0.08], [L.x1, 9.5, z + 0.08], { skip: 'nx,px' });
    for (let x = L.x0, k = 0; x < L.x1 - 0.1; x += 1.5, k++) {
      const yA = k % 2 ? 10.3 : 9.5, yB = k % 2 ? 9.5 : 10.3;
      B.tube(Z, 'lob.steel', [x, yA, z], [x + 1.5, yB, z], 0.035, 6);
    }
    for (const x of [-12, -6, 0, 6, 12]) {
      B.box(Z, 'lob.black', [x - 0.02, 9.1, z - 0.02], [x + 0.02, 9.36, z + 0.02]);
      B.cyl(Z, 'lob.black', x, 8.78, z, 0.15, 0.12, 0.34, 12);
      B.cyl(Z, 'g.lamp', x, 8.765, z, 0.1, 0.1, 0.015, 12);
    }
  }
  for (const x of [-7, 7]) {
    B.tube(Z, 'lob.duct', [x, 10.05, L.z0 + 0.3], [x, 10.05, L.z1 - 0.3], 0.42, 16);
    for (let z = -24; z < -1; z += 4) B.cyl(Z, 'lob.steel', x, 10.47, z, 0.02, 0.02, 0.53, 6);
  }

  // ---- columns with brick bases ----
  for (const x of [-12.5, 12.5]) {
    for (const z of [-8, -20]) {
      B.box(Z, 'lob.brick', [x - 0.55, 0, z - 0.55], [x + 0.55, 1.4, z + 0.55], { skip: 'ny' });
      B.box(Z, 'lob.stone', [x - 0.62, 1.4, z - 0.62], [x + 0.62, 1.5, z + 0.62], { skip: '' });
      B.box(Z, 'lob.gold', [x - 0.38, 1.5, z - 0.38], [x + 0.38, H, z + 0.38], { skip: 'ny,py' });
      B.box(Z, 'g.neonRed', [x - 0.385, 6.0, z - 0.385], [x + 0.385, 6.05, z + 0.385], { skip: 'ny,py' });
      B.solid(x - 0.6, x + 0.6, z - 0.6, z + 0.6, -1, 12);
    }
  }

  // ---- snack counter ----
  B.box(Z, 'lob.black', [-9, 0, -20.55], [9, 0.12, -19.7], { faces: ['pz', 'px', 'nx'] });
  B.box(Z, 'lob.blackTile', [-9, 0.12, -20.6], [9, 1.0, -19.65], { skip: 'ny,py,nz' });
  B.box(Z, 'lob.counterTop', [-9.12, 1.0, -20.72], [9.12, 1.06, -19.52], { skip: '' });
  B.box(Z, 'g.neonRed', [-9, 0.93, -19.649], [9, 0.97, -19.645], { faces: ['pz'] });
  for (const x of [-6, -2, 2, 6]) {
    B.box(Z, 'lob.black', [x - 0.2, 1.06, -20.35], [x + 0.2, 1.16, -20.05]);
    B.rbox(Z, 'lob.black', [x, 1.38, -20.2], [0.44, 0.32, 0.04], [0.45, Math.PI, 0]);
    B.cyl(Z, 'lob.steel', x, 1.16, -20.2, 0.02, 0.02, 0.1, 6);
  }
  B.solid(-9.12, 9.12, -20.72, -19.52, -1, 1.1);
  for (let x = -7.5; x <= 7.5; x += 3) {
    B.tube(Z, 'lob.steel', [x, 3.55, -20.1], [x, H, -20.1], 0.008, 4);
    B.cyl(Z, 'lob.red', x, 3.25, -20.1, 0.08, 0.32, 0.3, 14, { open: true });
    B.cyl(Z, 'g.counterLight', x, 3.245, -20.1, 0.27, 0.27, 0.01, 14);
  }

  // ---- back counter, popcorn machines, drink fountains ----
  B.box(Z, 'lob.blackTile', [-11, 0, -26], [11, 0.95, -25.1], { skip: 'ny,py,nz' });
  B.box(Z, 'lob.counterTop', [-11.05, 0.95, -26], [11.05, 1.0, -25.05], { skip: 'nz' });
  B.solid(-11.05, 11.05, -26, -25.05, -1, 1.1);
  for (const x of [-8.6, -5.6]) {
    B.box(Z, 'lob.red', [x - 0.65, 1.0, -25.95], [x + 0.65, 1.42, -25.2], { skip: 'ny,nz' });
    B.box(Z, 'lob.popcorn', [x - 0.6, 1.42, -25.9], [x + 0.6, 1.9, -25.25], { skip: 'ny,nz' });
    B.box(Z, 'g.popcorn', [x - 0.6, 2.32, -25.9], [x + 0.6, 2.34, -25.25], { faces: ['ny'] });
    B.box(Z, 'glass.int', [x - 0.65, 1.42, -25.95], [x + 0.65, 2.34, -25.2], { skip: 'ny,nz' });
    B.box(Z, 'lob.red', [x - 0.68, 2.34, -25.98], [x + 0.68, 2.5, -25.17], { skip: 'nz' });
    B.cyl(Z, 'lob.metal', x, 2.05, -25.58, 0.2, 0.17, 0.2, 14);
  }
  for (const x of [3.6, 6.8]) {
    B.box(Z, 'lob.metal', [x - 0.75, 1.0, -25.98], [x + 0.75, 2.15, -25.35], { skip: 'ny,nz' });
    B.box(Z, 'lob.black', [x - 0.7, 1.55, -25.349], [x + 0.7, 2.1, -25.347], { faces: ['pz'] });
    const brands = ['g.neonRed', 'g.neonBlue', 'g.neonYellow', 'g.neonCyan', 'g.neonPink'];
    for (let k = 0; k < 5; k++) {
      const bx = x - 0.56 + k * 0.28;
      B.box(Z, brands[(k + (x > 5 ? 2 : 0)) % 5], [bx - 0.1, 1.75, -25.346], [bx + 0.1, 1.95, -25.344], { faces: ['pz'] });
      B.box(Z, 'lob.steel', [bx - 0.03, 1.4, -25.4], [bx + 0.03, 1.5, -25.3]);
    }
    B.box(Z, 'lob.steel', [x - 0.72, 1.0, -25.4], [x + 0.72, 1.05, -25.12]);
  }
  for (const [x, n] of [[0.4, 6], [0.9, 5], [1.4, 4]]) B.cyl(Z, 'lob.white', x, 1.0, -25.6, 0.1, 0.07, 0.12 * n, 12);
  B.box(Z, 'glass.int', [-3.2, 1.0, -25.9], [-1.4, 1.7, -25.3], { skip: 'ny,nz' });
  B.box(Z, 'lob.popcorn', [-3.1, 1.0, -25.85], [-1.5, 1.25, -25.35], { skip: 'ny,nz' });
  B.box(Z, 'g.counterLight', [-3.15, 1.68, -25.88], [-1.45, 1.7, -25.32], { faces: ['ny'] });

  // ---- queue ropes ----
  const posts = [];
  const line = (z, x0, x1) => {
    const xs = [];
    for (let x = x0; x <= x1 + 1e-6; x += 2) xs.push(x);
    for (const x of xs) posts.push([x, z]);
    for (let k = 0; k < xs.length - 1; k++) {
      const a = [xs[k], 0.9, z], m = [(xs[k] + xs[k + 1]) / 2, 0.8, z], b = [xs[k + 1], 0.9, z];
      B.tube(Z, 'lob.red', a, m, 0.025, 6);
      B.tube(Z, 'lob.red', m, b, 0.025, 6);
    }
    B.solid(x0 - 0.08, x1 + 0.08, z - 0.08, z + 0.08, -1, 1.0);
  };
  line(-17.4, -5, 7);
  line(-15.8, -7, 5);
  for (const [x, z] of posts) {
    B.cyl(Z, 'lob.metal', x, 0, z, 0.17, 0.17, 0.03, 16);
    B.cyl(Z, 'lob.metal', x, 0.03, z, 0.03, 0.03, 0.9, 8);
    B.cyl(Z, 'lob.metal', x, 0.93, z, 0.05, 0.04, 0.05, 10);
  }

  // ---- furnishings ----
  const bench = (x, z0, z1) => {
    B.box(Z, 'lob.leather', [x - 0.3, 0.38, z0], [x + 0.3, 0.5, z1], { skip: 'ny' });
    for (const z of [z0 + 0.15, z1 - 0.2]) B.box(Z, 'lob.metal', [x - 0.25, 0, z], [x + 0.25, 0.38, z + 0.05]);
    B.solid(x - 0.3, x + 0.3, z0, z1, -1, 0.55);
  };
  bench(-17.3, -8.2, -5.8);
  bench(17.3, -7.6, -5.2);
  const trash = (x, z) => {
    B.cyl(Z, 'lob.black', x, 0, z, 0.28, 0.25, 0.95, 16);
    B.cyl(Z, 'lob.metal', x, 0.95, z, 0.3, 0.3, 0.07, 16);
    B.solid(x - 0.3, x + 0.3, z - 0.3, z + 0.3, -1, 1.1);
  };
  trash(-16.95, -10.0); trash(16.9, -11.6); trash(-9.6, -1.2); trash(9.6, -1.2);
  for (const z of [-2.4, -4.0]) {
    B.box(Z, 'lob.black', [16.95, 0, z - 0.32], [17.55, 1.75, z + 0.32], { skip: 'ny' });
    B.sign(Z, 'sign.kiosk', [16.948, 1.2, z], 0.5, 0.75, '-x');
    B.box(Z, 'lob.steel', [16.75, 0.82, z - 0.2], [16.95, 0.86, z + 0.2]);
    B.solid(16.75, 17.6, z - 0.35, z + 0.35, -1, 2);
  }
  B.box(Z, 'lob.black', [-17.75, 0, -11.5], [-16.9, 1.95, -10.7], { skip: 'ny' });
  B.sign(Z, 'sign.arcade', [-16.898, 1.32, -11.1], 0.6, 0.6, '+x');
  B.sign(Z, 'sign.arcadeMarquee', [-16.898, 1.8, -11.1], 0.72, 0.18, '+x');
  B.box(Z, 'lob.blue', [-16.9, 0.88, -11.45], [-16.62, 0.98, -10.75]);
  B.solid(-17.75, -16.6, -11.55, -10.65, -1, 2.1);
  B.box(Z, 'lob.black', [-12.1, 0, -3.3], [-10.9, 0.12, -2.9]);
  B.sign(Z, 'poster10', [-11.5, 1.22, -3.08], 1.3, 1.95, '+z');
  B.sign(Z, 'sign.comingSoon', [-11.5, 2.45, -3.08], 1.2, 0.45, '+z');
  B.quad(Z, 'lob.black', [-10.85, 0.12, -3.1], [-1.3, 0, 0], [0, 2.56, 0]);
  B.solid(-12.2, -10.8, -3.35, -2.85, -1, 2.7);
  B.box(Z, 'lob.blue', [14.3, 0, -11.55], [15.0, 1.05, -10.85], { skip: 'ny' });
  B.box(Z, 'lob.counterTop', [14.25, 1.05, -11.6], [15.05, 1.1, -10.8]);
  B.solid(14.25, 15.05, -11.6, -10.8, -1, 1.2);

  // Front wall colliders (the storefront geometry itself is part of the exterior).
  let x = L.x0;
  for (const s of FRONT_DOOR_SETS) {
    B.solid(x, s.x0, -0.12, 0.12, -1, 12);
    x = s.x1;
  }
  B.solid(x, L.x1, -0.12, 0.12, -1, 12);
}

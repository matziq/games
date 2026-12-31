import * as THREE from 'three';
import {
  TH, TUN, ROWS, SEATS, AISLE, STEP, BACKWALK, SCREEN, PORT, VIEW_WIN, SPEAKERS, DOOR_SPECS,
  rowFront, rowBack, rowY, seatX, seatZ, seatId, aisleY
} from '../config.js';

export function buildTheater(B) {
  const Z = 'theater';
  const ZT = 'theater/tunnel';

  // ---- baked lighting rig (house lights up; dimmed at runtime) ----
  // Ceiling cans are downlights so the seats read clearly without washing out the upper walls.
  B.ambient(Z, [0.085, 0.07, 0.075]);
  for (const x of [27.5, 32, 36.5]) {
    for (const z of [-9.5, -4, 1.5, 7, 12.5]) {
      B.light(Z, { p: [x, 10.7, z], c: [1, 0.86, 0.72], i: 2.0, range: 16, r0: 6, dir: [0, -1, 0], inner: 0.5, outer: 1.25 });
    }
  }
  for (const z of [-7, 1, 9]) {
    B.light(Z, { p: [24.7, 7.5, z], c: [1, 0.42, 0.5], i: 0.45, range: 6, r0: 2 });
    B.light(Z, { p: [39.3, 7.5, z], c: [1, 0.42, 0.5], i: 0.45, range: 6, r0: 2 });
  }
  B.light(Z, { p: [32, 9.5, 8], c: [0.95, 0.95, 1], i: 0.5, range: 12, r0: 6, dir: [0, -0.2, 1], inner: 0.7, outer: 1.3 });
  B.room(Z, TH.x0, 0, TH.z0, TH.x1, TH.h, TH.z1);

  B.ambient(ZT, [0.11, 0.09, 0.09]);
  B.room(ZT, TUN.w.x0, 0, TUN.z0, TUN.w.x1, TUN.h, TUN.z1);
  B.room(ZT, TUN.e.x0, 0, TUN.z0, TUN.e.x1, TUN.h, TUN.z1);
  for (const z of [-9, -4, 1, 6]) {
    B.light(ZT, { p: [22.55, 2.05, z], c: [1, 0.8, 0.6], i: 1.6, range: 5.5, r0: 1.8 });
    B.light(ZT, { p: [41.45, 2.05, z], c: [1, 0.8, 0.6], i: 1.6, range: 5.5, r0: 1.8 });
  }

  // ---- floors ----
  B.qFloor(Z, 'th.carpet', TH.x0, TH.x1, STEP.start, TH.z1, 0);
  B.floorRect(TH.x0, TH.x1, STEP.start, TH.z1, 0, 'theater');
  B.qFloor(Z, 'th.carpet', TH.x0, TH.x1, BACKWALK.z0, BACKWALK.z1, rowY(ROWS.n - 1));
  B.floorRect(TH.x0, TH.x1, BACKWALK.z0, BACKWALK.z1, rowY(ROWS.n - 1), 'theater');

  for (let r = 1; r < ROWS.n; r++) {
    const zf = rowFront(r), zb = rowBack(r), y = rowY(r);
    B.qFloor(Z, 'th.carpet', AISLE.w.x1, AISLE.e.x0, zb, zf, y);
    B.qWallZ(Z, 'th.carpet', AISLE.w.x1, AISLE.e.x0, zf, y - ROWS.rise, y, 1);
    B.qWallX(Z, 'th.carpet', AISLE.w.x1, zb, zf, y - ROWS.rise, y, -1);
    B.qWallX(Z, 'th.carpet', AISLE.e.x0, zb, zf, y - ROWS.rise, y, 1);
    B.floorRect(AISLE.w.x1, AISLE.e.x0, zb, zf, y, 'row');
  }

  // Stepped aisles with LED nosing lights.
  for (const A of [AISLE.w, AISLE.e]) {
    for (let k = 0; k < STEP.count; k++) {
      const zTop = STEP.start - STEP.run * k;
      const zBot = zTop - STEP.run;
      const yk = STEP.rise * (k + 1);
      B.qFloor(Z, 'th.carpet', A.x0, A.x1, zBot, zTop, yk);
      B.qWallZ(Z, 'th.black', A.x0, A.x1, zTop, yk - STEP.rise, yk, 1);
      B.box(Z, 'g.stepLight', [A.x0 + 0.1, yk - 0.05, zTop], [A.x1 - 0.1, yk - 0.022, zTop + 0.012], { faces: ['pz'] });
    }
    B.floorFn(A.x0, A.x1, BACKWALK.z1, STEP.start, (x, z) => aisleY(z), 'aisle');
  }

  // ---- walls and ceiling ----
  const opening = { z0: TUN.open0, z1: TUN.open1, y0: 0, y1: 2.6 };
  B.wallXHoles(Z, 'th.darkFabric', TH.x0, TH.z0, TH.z1, 0, TH.h, 1, [opening]);
  B.wallXHoles(Z, 'th.darkFabric', TH.x1, TH.z0, TH.z1, 0, TH.h, -1, [opening]);
  B.wallZHoles(Z, 'th.darkFabric', TH.x0, TH.x1, TH.z0, rowY(ROWS.n - 1), TH.h, 1, [
    { x0: PORT.x0, x1: PORT.x1, y0: PORT.y0, y1: PORT.y1 },
    { x0: VIEW_WIN.x0, x1: VIEW_WIN.x1, y0: VIEW_WIN.y0, y1: VIEW_WIN.y1 }
  ]);
  for (const W of [PORT, VIEW_WIN]) {
    B.box(Z, 'th.black', [W.x0, W.y0 - 0.02, -12], [W.x1, W.y0, TH.z0 + 0.01], { faces: ['py'] });
    B.box(Z, 'th.black', [W.x0, W.y1, -12], [W.x1, W.y1 + 0.02, TH.z0 + 0.01], { faces: ['ny'] });
    B.box(Z, 'th.black', [W.x0 - 0.02, W.y0, -12], [W.x0, W.y1, TH.z0 + 0.01], { faces: ['px'] });
    B.box(Z, 'th.black', [W.x1, W.y0, -12], [W.x1 + 0.02, W.y1, TH.z0 + 0.01], { faces: ['nx'] });
  }
  B.qWallZ(Z, 'glass.int', VIEW_WIN.x0, VIEW_WIN.x1, -11.93, VIEW_WIN.y0, VIEW_WIN.y1, 1);
  B.qWallZ(Z, 'glass.int', PORT.x0, PORT.x1, -11.93, PORT.y0, PORT.y1, 1);

  // Screen wall matches the side-wall fabric; black masking frames the screen.
  B.qWallZ(Z, 'th.fabric', TH.x0, TH.x1, TH.z1, 0.7, TH.h, -1);
  const sx0 = TH.cx - SCREEN.w / 2, sx1 = TH.cx + SCREEN.w / 2, sy1 = SCREEN.y0 + SCREEN.h;
  B.box(Z, 'th.black', [TH.x0, sy1, 14.84], [TH.x1, sy1 + 0.22, TH.z1], { faces: ['nz', 'ny'] });
  B.box(Z, 'th.black', [TH.x0, 0.7, 14.84], [TH.x1, SCREEN.y0, TH.z1], { faces: ['nz', 'py'] });
  B.box(Z, 'th.black', [TH.x0, SCREEN.y0, 14.84], [sx0, sy1, TH.z1], { faces: ['nz', 'px'] });
  B.box(Z, 'th.black', [sx1, SCREEN.y0, 14.84], [TH.x1, sy1, TH.z1], { faces: ['nz', 'nx'] });
  B.box(Z, 'th.black', [TH.x0, 0, 14.0], [TH.x1, 0.7, TH.z1], { faces: ['py', 'nz'], solid: true });

  B.qCeil(Z, 'th.ceiling', TH.x0, TH.x1, TH.z0, TH.z1, TH.h);
  for (let i = -3; i <= 3; i++) {
    for (let j = 0; j <= 10; j++) {
      B.cyl(Z, 'g.recessed', TH.cx + i * 2.4, TH.h - 0.012, -10.6 + j * 2.4, 0.11, 0.11, 0.01, 10);
    }
  }

  // Slanted red acoustic panels with violet edge lights, angled toward the audience.
  for (let j = 0; j < 8; j++) {
    const zA = -11.4 + j * 3.15, zB = zA + 2.9;
    let y0 = Math.max(aisleY(zA), aisleY(zB)) + 2.3;
    if (zB > TUN.open0 - 0.1 && zA < TUN.open1 + 0.1) y0 = Math.max(y0, 3.0);
    const y1 = 9.2, h = y1 - y0, L = zB - zA, d = 0.45;
    B.quad(Z, 'th.fabric', [TH.x0 + d, y0, zB], [-d, 0, -L], [0, h, 0]);
    B.quad(Z, 'th.darkFabric', [TH.x0, y0, zB], [d, 0, 0], [0, h, 0]);
    B.box(Z, 'g.violet', [TH.x0 + d - 0.03, y0, zB - 0.03], [TH.x0 + d + 0.03, y1, zB + 0.03], { skip: 'ny,py' });
    B.quad(Z, 'th.fabric', [TH.x1, y0, zA], [-d, 0, L], [0, h, 0]);
    B.quad(Z, 'th.darkFabric', [TH.x1 - d, y0, zB], [d, 0, 0], [0, h, 0]);
    B.box(Z, 'g.violet', [TH.x1 - d - 0.03, y0, zB - 0.03], [TH.x1 - d + 0.03, y1, zB + 0.03], { skip: 'ny,py' });
    B.box(Z, 'g.wallWash', [TH.x0 + 0.02, y1 + 0.05, zA], [TH.x0 + 0.06, y1 + 0.09, zB], { faces: ['px'] });
    B.box(Z, 'g.wallWash', [TH.x1 - 0.06, y1 + 0.05, zA], [TH.x1 - 0.02, y1 + 0.09, zB], { faces: ['nx'] });
  }

  // Surround speakers on the side and back walls.
  for (const p of SPEAKERS.SL) B.box(Z, 'th.speaker', [TH.x0, p[1] - 0.3, p[2] - 0.2], [TH.x0 + 0.3, p[1] + 0.3, p[2] + 0.2], { skip: 'nx' });
  for (const p of SPEAKERS.SR) B.box(Z, 'th.speaker', [TH.x1 - 0.3, p[1] - 0.3, p[2] - 0.2], [TH.x1, p[1] + 0.3, p[2] + 0.2], { skip: 'px' });
  for (const p of [...SPEAKERS.BL, ...SPEAKERS.BR]) B.box(Z, 'th.speaker', [p[0] - 0.2, p[1] - 0.3, TH.z0], [p[0] + 0.2, p[1] + 0.3, TH.z0 + 0.3], { skip: 'nz' });

  // Wall-mounted handrails along both aisles.
  const rail = (x) => {
    const p0 = [x, 0.9, STEP.start + 0.4], p1 = [x, rowY(ROWS.n - 1) + 0.9, BACKWALK.z1];
    B.tube(Z, 'th.metal', p0, p1, 0.025, 8);
    for (let r = 0; r < ROWS.n; r += 2) {
      const z = rowFront(r) - 0.6, t = (p0[2] - z) / (p0[2] - p1[2]);
      const y = p0[1] + (p1[1] - p0[1]) * t;
      B.box(Z, 'th.metal', [Math.min(x, x < TH.cx ? TH.x0 : TH.x1), y - 0.02, z - 0.02], [Math.max(x, x < TH.cx ? TH.x0 : TH.x1), y + 0.02, z + 0.02]);
    }
  };
  rail(TH.x0 + 0.1);
  rail(TH.x1 - 0.1);

  // Exit signs over the tunnel openings.
  B.sign(Z, 'sign.exit', [TH.x0 + 0.012, 2.86, (TUN.open0 + TUN.open1) / 2], 0.5, 0.22, '+x');
  B.sign(Z, 'sign.exit', [TH.x1 - 0.012, 2.86, (TUN.open0 + TUN.open1) / 2], 0.5, 0.22, '-x');

  // ---- recliners ----
  const seats = [];
  for (let r = 0; r < ROWS.n; r++) {
    const y = rowY(r), zc = seatZ(r);
    for (let i = 0; i < SEATS.n; i++) {
      const x = seatX(i);
      B.box(Z, 'th.plastic', [x - 0.38, y, zc - 0.36], [x + 0.38, y + 0.13, zc + 0.32], { skip: 'ny' });
      B.box(Z, 'th.leather', [x - 0.355, y + 0.13, zc - 0.3], [x + 0.355, y + 0.47, zc + 0.4], { skip: 'ny' });
      B.box(Z, 'th.leather', [x - 0.33, y + 0.15, zc + 0.4], [x + 0.33, y + 0.43, zc + 0.47], { skip: 'ny,nz' });
      B.rbox(Z, 'th.leather', [x, y + 0.8, zc - 0.37], [0.7, 0.72, 0.2], [-0.17, 0, 0], { skip: 'ny' });
      B.box(Z, 'th.leather', [x - 0.3, y + 0.98, zc - 0.5], [x + 0.3, y + 1.1, zc - 0.36], { skip: 'ny' });
      const id = seatId(r, i);
      seats.push({ id, r, i, x, y, z: zc });
      B.solid(x - 0.45, x + 0.45, zc - 0.3, zc + 0.3, y - 0.05, y + 0.5, 'seat:' + id);
    }
    for (let k = 0; k <= SEATS.n; k++) {
      const ax = seatX(0) - SEATS.pitch / 2 + k * SEATS.pitch;
      B.box(Z, 'th.plastic', [ax - 0.065, y, zc - 0.42], [ax + 0.065, y + 0.6, zc + 0.36], { skip: 'ny' });
      B.box(Z, 'th.leather', [ax - 0.075, y + 0.6, zc - 0.44], [ax + 0.075, y + 0.67, zc + 0.38], { skip: 'ny' });
      B.cyl(Z, 'th.black', ax, y + 0.67, zc + 0.25, 0.045, 0.045, 0.012, 10);
    }
    B.solid(AISLE.w.x1, AISLE.e.x0, zc - 0.58, zc - 0.3, y - 0.05, y + 1.16);
  }
  B.seats = seats;

  // ---- tunnels ----
  for (const T of [TUN.w, TUN.e]) {
    const west = T === TUN.w;
    const inner = west ? T.x1 : T.x0, outer = west ? T.x0 : T.x1;
    B.qFloor(ZT, 'th.tunnelCarpet', T.x0, T.x1, TUN.z0, TUN.z1, 0);
    B.floorRect(T.x0, T.x1, TUN.z0 - 0.25, TUN.z1, 0, 'tunnel');
    const ox0 = west ? T.x1 : TH.x1, ox1 = west ? TH.x0 : T.x0;
    B.qFloor(ZT, 'th.tunnelCarpet', ox0, ox1, TUN.open0, TUN.open1, 0);
    B.floorRect(ox0, ox1, TUN.open0, TUN.open1, 0, 'tunnel');
    B.qCeil(ZT, 'cor.ceiling', T.x0, T.x1, TUN.z0, TUN.z1, TUN.h);
    B.qCeil(ZT, 'cor.ceiling', ox0, ox1, TUN.open0, TUN.open1, 2.6);
    B.qWallX(ZT, 'th.tunnelWall', outer, TUN.z0, TUN.z1, 0, TUN.h, west ? 1 : -1);
    B.wallXHoles(ZT, 'th.tunnelWall', inner, TUN.z0, TUN.z1, 0, TUN.h, west ? -1 : 1, [opening]);
    B.qWallZ(ZT, 'th.tunnelWall', ox0, ox1, TUN.open0, 0, 2.6, 1);
    B.qWallZ(ZT, 'th.tunnelWall', ox0, ox1, TUN.open1, 0, 2.6, -1);
    B.qWallZ(ZT, 'th.tunnelWall', T.x0, T.x1, TUN.z1, 0, TUN.h, -1);
    const door = west ? DOOR_SPECS.thW : DOOR_SPECS.thE;
    B.wallZHoles(ZT, 'th.tunnelWall', T.x0, T.x1, TUN.z0, 0, TUN.h, 1, [{ x0: door.x0, x1: door.x1, y0: 0, y1: door.h }]);
    B.sign(ZT, 'sign.exit', [(door.x0 + door.x1) / 2, 2.6, TUN.z0 + 0.012], 0.4, 0.17, '+z');
    for (let z = TUN.z0 + 0.8; z < TUN.z1; z += 1.2) {
      B.box(ZT, 'g.stepLight', west ? [outer, 0.16, z - 0.05] : [outer - 0.025, 0.16, z - 0.05], west ? [outer + 0.025, 0.22, z + 0.05] : [outer, 0.22, z + 0.05], { faces: [west ? 'px' : 'nx'] });
    }
    for (const z of [-9, -4, 1, 6]) {
      B.box(ZT, 'g.sconce', west ? [outer, 1.95, z - 0.16] : [outer - 0.08, 1.95, z - 0.16], west ? [outer + 0.08, 2.22, z + 0.16] : [outer, 2.22, z + 0.16], { skip: west ? 'nx' : 'px' });
    }
    B.box(ZT, 'cor.frame', west ? [outer, 0.95, TUN.z0] : [outer - 0.04, 0.95, TUN.z0], west ? [outer + 0.04, 1.0, TUN.z1] : [outer, 1.0, TUN.z1], { skip: west ? 'nx' : 'px' });
    if (west) B.solid(T.x0 - 0.2, T.x0, TUN.z0 - 0.2, TUN.z1 + 0.2, -1, 3.4);
    else B.solid(T.x1, T.x1 + 0.2, TUN.z0 - 0.2, TUN.z1 + 0.2, -1, 3.4);
    B.solid(T.x0 - 0.2, T.x1 + 0.2, TUN.z1, TUN.z1 + 0.2, -1, 3.4);
  }
  // Room side walls (shared with the tunnels), screen wall.
  for (const [x0, x1] of [[TUN.w.x1, TH.x0], [TH.x1, TUN.e.x0]]) {
    B.solid(x0, x1, TH.z0, TUN.open0, -1, 12);
    B.solid(x0, x1, TUN.open1, TH.z1 + 0.3, -1, 12);
    B.solid(x0, x1, TUN.open0, TUN.open1, 2.6, 12);
  }
  B.solid(TH.x0, TH.x1, TH.z1, TH.z1 + 0.3, -1, 12);
  B.solid(TH.x0, TH.x1, -12, TH.z0, -1, 12);

  // Projector port glow, switched on while a movie plays.
  const glowMat = new THREE.MeshBasicMaterial({ color: 0x9cc8ff, transparent: true, opacity: 0.0, blending: THREE.AdditiveBlending, depthWrite: false });
  const portGlow = new THREE.Mesh(new THREE.PlaneGeometry(PORT.x1 - PORT.x0 - 0.06, PORT.y1 - PORT.y0 - 0.06), glowMat);
  portGlow.position.set((PORT.x0 + PORT.x1) / 2, (PORT.y0 + PORT.y1) / 2, -11.96);
  B.group('theater').add(portGlow);

  return { seats, portGlow };
}

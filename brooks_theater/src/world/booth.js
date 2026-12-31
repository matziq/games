import { STAIR, BOOTH, PORT, VIEW_WIN, PANEL } from '../config.js';

// Switchback stair from the hallway up to the projection booth, and the booth itself.
export function buildBooth(B) {
  const ZS = 'stair', ZB = 'booth';
  const S = STAIR;
  const ceil = BOOTH.y + BOOTH.h;
  const xa1 = S.xm - 0.05, xb0 = S.xm + 0.05; // lane A (flight 1) and lane B (flight 2)

  // ---- stair ----
  B.ambient(ZS, [0.12, 0.115, 0.11]);
  B.room(ZS, S.x0, 0, S.z0, S.x1, ceil, S.z1);
  B.light(ZS, { p: [18.85, 2.55, -11.35], c: [1, 0.93, 0.82], i: 0.95, range: 6.5, r0: 2 });
  B.light(ZS, { p: [19.5, 4.85, -5.85], c: [1, 0.93, 0.82], i: 1.05, range: 7.5, r0: 2.2 });
  B.light(ZS, { p: [20.15, 7.2, -11.4], c: [1, 0.93, 0.82], i: 0.95, range: 6.5, r0: 2 });

  B.qFloor(ZS, 'bo.vinyl', S.x0, xa1, S.z0, S.f0, 0);
  B.floorRect(S.x0, xa1, S.z0 - 0.25, S.f0, 0, 'stair');
  for (let i = 1; i <= S.n; i++) {
    const za = S.f0 + (i - 1) * S.run, zb = za + S.run, y = i * S.rise;
    B.qFloor(ZS, 'bo.vinyl', S.x0, xa1, za, zb, y);
    B.qWallZ(ZS, 'bo.rubber', S.x0, xa1, za, y - S.rise, y, -1);
    B.box(ZS, 'bo.nosing', [S.x0, y - 0.012, za], [xa1, y + 0.004, za + 0.045], { faces: ['py', 'nz'] });
  }
  B.floorFn(S.x0, xa1, S.f0, S.f1, (x, z) => S.rise * Math.min(S.n, Math.max(0, Math.ceil((z - S.f0) / S.run - 1e-6))), 'stair');

  B.qFloor(ZS, 'bo.vinyl', S.x0, S.x1, S.f1, S.z1, S.mid);
  B.floorRect(S.x0, S.x1, S.f1, S.z1, S.mid, 'stair');

  for (let j = 1; j <= S.n; j++) {
    const zb = S.f1 - (j - 1) * S.run, za = zb - S.run, y = S.mid + j * S.rise;
    B.qFloor(ZS, 'bo.vinyl', xb0, S.x1, za, zb, y);
    B.qWallZ(ZS, 'bo.rubber', xb0, S.x1, zb, y - S.rise, y, 1);
    B.box(ZS, 'bo.nosing', [xb0, y - 0.012, zb - 0.045], [S.x1, y + 0.004, zb], { faces: ['py', 'pz'] });
  }
  B.floorFn(xb0, S.x1, S.f0, S.f1, (x, z) => S.mid + S.rise * Math.min(S.n, Math.max(0, Math.ceil((S.f1 - z) / S.run - 1e-6))), 'stair');

  B.qFloor(ZS, 'bo.vinyl', xb0, S.x1, S.z0, S.f0, S.top);
  B.floorRect(xb0, S.x1, S.z0, S.f0, S.top, 'stair');

  B.qWallX(ZS, 'bo.block', S.x0, S.z0, S.z1, 0, ceil, 1);
  B.qWallX(ZS, 'bo.block', S.x1, S.z0, S.z1, 0, ceil, -1);
  B.qWallZ(ZS, 'bo.block', S.x0, S.x1, S.z1, S.mid, ceil, -1);
  B.wallZHoles(ZS, 'bo.block', S.x0, S.x1, S.z0, 0, ceil, 1, [
    { x0: 18.35, x1: 19.4, y0: 0, y1: 2.3 },
    { x0: 19.5, x1: S.x1, y0: S.top, y1: 6.8 }
  ]);
  B.box(ZS, 'bo.block', [xa1, 0, S.z0], [xb0, ceil, S.f1], { faces: ['px', 'nx', 'pz'] });
  B.qCeil(ZS, 'bo.ceiling', S.x0, S.x1, S.z0, S.z1, ceil);
  B.tube(ZS, 'bo.metal', [S.x0 + 0.07, 0.9, S.f0], [S.x0 + 0.07, S.mid + 0.9, S.f1], 0.024, 8);
  B.tube(ZS, 'bo.metal', [S.x1 - 0.07, S.mid + 0.9, S.f1], [S.x1 - 0.07, S.top + 0.9, S.f0], 0.024, 8);
  B.box(ZS, 'g.lamp', [S.x0, 2.45, -11.55], [S.x0 + 0.06, 2.65, -11.15], { skip: 'nx' });
  B.box(ZS, 'g.lamp', [19.2, ceil - 0.06, -6.1], [19.8, ceil, -5.7], { faces: ['ny'] });
  B.box(ZS, 'g.lamp', [S.x1 - 0.06, 7.1, -11.6], [S.x1, 7.3, -11.2], { skip: 'px' });
  B.sign(ZS, 'sign.exit', [18.875, 2.55, S.z0 + 0.012], 0.4, 0.17, '+z');

  B.solid(S.x0 - 0.2, S.x0, S.z0, S.z1, -1, 8);
  B.solid(S.x1, S.x1 + 0.2, S.z0, S.z1 + 0.2, -1, 8);
  B.solid(S.x0, S.x1, S.z1, S.z1 + 0.2, -1, 8);
  B.solid(xa1, xb0, S.z0, S.f1, -1, 8);

  // ---- booth ----
  const y0 = BOOTH.y;
  B.ambient(ZB, [0.1, 0.105, 0.115]);
  B.room(ZB, BOOTH.x0, y0, BOOTH.z0, BOOTH.x1, ceil, BOOTH.z1);
  for (const x of [21.5, 25.5, 29.5, 33.5]) {
    B.light(ZB, { p: [x, ceil - 0.15, -14], c: [0.92, 0.97, 1], i: 1.0, range: 6.5, r0: 2.6 });
    B.box(ZB, 'bo.metal', [x - 0.7, ceil - 0.1, -14.2], [x + 0.7, ceil, -13.8], { skip: 'py,ny' });
    B.box(ZB, 'g.fluor', [x - 0.66, ceil - 0.1, -14.16], [x + 0.66, ceil - 0.098, -13.84], { faces: ['ny'] });
  }
  B.qFloor(ZB, 'bo.vinyl', BOOTH.x0, BOOTH.x1, BOOTH.z0, BOOTH.z1, y0);
  B.qFloor(ZB, 'bo.vinyl', 19.5, S.x1, BOOTH.z1, S.z0, y0);
  B.floorRect(BOOTH.x0, BOOTH.x1, BOOTH.z0, BOOTH.z1, y0, 'booth');
  B.floorRect(19.5, S.x1, BOOTH.z1, S.z0 + 0.05, y0, 'booth');
  B.qCeil(ZB, 'bo.ceiling', BOOTH.x0, BOOTH.x1, BOOTH.z0, BOOTH.z1, ceil);
  B.qWallZ(ZB, 'bo.block', BOOTH.x0, BOOTH.x1, BOOTH.z0, y0, ceil, 1);
  B.qWallX(ZB, 'bo.block', BOOTH.x0, BOOTH.z0, BOOTH.z1, y0, ceil, 1);
  B.qWallX(ZB, 'bo.block', BOOTH.x1, BOOTH.z0, BOOTH.z1, y0, ceil, -1);
  B.wallZHoles(ZB, 'bo.block', BOOTH.x0, BOOTH.x1, BOOTH.z1, y0, ceil, -1, [
    { x0: 19.5, x1: S.x1, y0, y1: 6.8 },
    { x0: PORT.x0, x1: PORT.x1, y0: PORT.y0, y1: PORT.y1 },
    { x0: VIEW_WIN.x0, x1: VIEW_WIN.x1, y0: VIEW_WIN.y0, y1: VIEW_WIN.y1 }
  ]);
  B.qWallX(ZB, 'bo.block', 19.5, BOOTH.z1, S.z0, y0, 6.8, 1);
  B.qWallX(ZB, 'bo.block', S.x1, BOOTH.z1, S.z0, y0, 6.8, -1);
  B.qCeil(ZB, 'bo.block', 19.5, S.x1, BOOTH.z1, S.z0, 6.8);
  B.box(ZB, 'bo.rubber', [BOOTH.x0, y0, BOOTH.z0], [BOOTH.x1, y0 + 0.1, BOOTH.z0 + 0.012], { faces: ['pz'] });
  B.sign(ZB, 'sign.exit', [20.15, 7.08, BOOTH.z1 - 0.012], 0.4, 0.17, '-z');

  // Digital cinema projector aimed through the port, with its touch panel on the back.
  const pcx = (PORT.x0 + PORT.x1) / 2, pcy = (PORT.y0 + PORT.y1) / 2;
  B.box(ZB, 'bo.dark', [pcx - 0.5, y0, -13.7], [pcx + 0.5, 5.75, -12.5], { skip: 'ny' });
  B.box(ZB, 'bo.gray', [pcx - 0.62, 5.75, -13.85], [pcx + 0.62, 6.6, -12.4], { skip: 'ny' });
  for (let k = 0; k < 5; k++) B.box(ZB, 'bo.dark', [pcx - 0.5, 6.6, -13.7 + k * 0.24], [pcx + 0.5, 6.615, -13.6 + k * 0.24], { faces: ['py', 'pz', 'nz'] });
  B.tube(ZB, 'bo.dark', [pcx, pcy, -12.4], [pcx, pcy, -12.12], 0.11, 16);
  B.tube(ZB, 'g.lens', [pcx, pcy, -12.125], [pcx, pcy, -12.112], 0.085, 16);
  B.tube(ZB, 'bo.metal', [pcx, 6.6, -13.1], [pcx, ceil, -13.1], 0.13, 14);
  B.box(ZB, 'g.ledGreen', [pcx + 0.42, 6.45, -13.851], [pcx + 0.47, 6.48, -13.85], { faces: ['nz'] });
  B.box(ZB, 'g.ledAmber', [pcx + 0.34, 6.45, -13.851], [pcx + 0.39, 6.48, -13.85], { faces: ['nz'] });
  const t = PANEL.tilt, s = Math.sin(t), c = Math.cos(t);
  B.rbox(ZB, 'bo.dark', [PANEL.x, PANEL.y - s * 0.03, PANEL.z + c * 0.03], [PANEL.w + 0.08, PANEL.h + 0.08, 0.04], [t, 0, 0]);
  B.box(ZB, 'bo.dark', [PANEL.x - 0.06, PANEL.y - 0.08, PANEL.z + 0.03], [PANEL.x + 0.06, PANEL.y + 0.04, -13.85]);
  B.solid(pcx - 0.65, pcx + 0.65, -14.15, -12.1, y0, ceil);

  // Platter system with film.
  const px = 25.5, pz = -14;
  B.box(ZB, 'bo.dark', [px - 0.45, y0, pz - 0.45], [px + 0.45, y0 + 0.25, pz + 0.45], { skip: 'ny' });
  B.cyl(ZB, 'bo.metal', px, y0 + 0.25, pz, 0.05, 0.05, 1.95, 10);
  for (const [k, py] of [[0, 5.0], [1, 5.55], [2, 6.1]]) {
    B.cyl(ZB, 'bo.platter', px, py, pz, 0.62, 0.62, 0.025, 28);
    if (k < 2) B.cyl(ZB, 'bo.film', px, py + 0.025, pz, 0.44, 0.44, 0.035, 28);
  }
  B.solid(px - 0.68, px + 0.68, pz - 0.68, pz + 0.68, y0, ceil);

  // Server rack with status LEDs.
  B.box(ZB, 'bo.dark', [21.3, y0, -16], [22.1, 6.6, -15.2], { skip: 'ny' });
  for (let r = 0; r < 9; r++) {
    for (let k = 0; k < 4; k++) {
      const mat = (r * 7 + k * 3) % 11 === 0 ? 'g.ledAmber' : (r + k) % 5 === 0 ? 'g.ledRed' : 'g.ledGreen';
      const lx = 21.45 + k * 0.07, ly = 5.05 + r * 0.16;
      B.box(ZB, mat, [lx, ly, -15.2], [lx + 0.025, ly + 0.014, -15.198], { faces: ['pz'] });
    }
    B.box(ZB, 'bo.gray', [21.8, 5.02 + r * 0.16, -15.2], [22.02, 5.1 + r * 0.16, -15.198], { faces: ['pz'] });
  }
  B.solid(21.3, 22.1, -16, -15.2, y0, ceil);

  // Film shelves.
  for (const x of [26.8, 28.2, 29.6]) B.box(ZB, 'bo.metal', [x - 0.03, y0, -16], [x + 0.03, 6.7, -15.55]);
  for (const y of [5.0, 5.6, 6.2]) {
    B.box(ZB, 'bo.metal', [26.77, y - 0.03, -16], [29.63, y, -15.55]);
    for (let k = 0; k < 6; k++) B.cyl(ZB, k % 2 ? 'bo.gray' : 'bo.film', 27.1 + k * 0.46, y, -15.78, 0.19, 0.19, 0.05 + (k % 3) * 0.05, 16);
  }
  B.solid(26.7, 29.7, -16, -15.5, y0, ceil);

  // Operator desk with a show-schedule monitor.
  B.box(ZB, 'bo.desk', [33.0, 5.3, -16], [35.6, 5.35, -15.25]);
  for (const x of [33.05, 35.5]) B.box(ZB, 'bo.metal', [x, y0, -15.95], [x + 0.05, 5.3, -15.3]);
  B.box(ZB, 'bo.dark', [33.9, 5.37, -15.92], [34.7, 5.86, -15.86]);
  B.box(ZB, 'g.screenBlue', [33.94, 5.41, -15.86], [34.66, 5.82, -15.858], { faces: ['pz'] });
  B.box(ZB, 'bo.dark', [34.25, 5.35, -15.9], [34.35, 5.37, -15.8]);
  B.box(ZB, 'bo.rubber', [33.95, 5.35, -15.6], [34.65, 5.37, -15.4]);
  B.cyl(ZB, 'bo.dark', 34.3, y0, -14.9, 0.2, 0.2, 0.62, 14);
  B.solid(33.0, 35.6, -16, -15.25, y0, 5.4);

  B.cyl(ZB, 'bo.red', 23.0, y0 + 0.45, -12.14, 0.08, 0.08, 0.5, 12);
  B.box(ZB, 'bo.dark', [22.94, y0 + 0.95, -12.18], [23.06, y0 + 1.0, -12.1]);

  B.solid(BOOTH.x0, BOOTH.x1, BOOTH.z0 - 0.2, BOOTH.z0, y0 - 0.2, ceil + 0.4);
  B.solid(BOOTH.x0 - 0.2, BOOTH.x0, BOOTH.z0, BOOTH.z1, y0 - 0.2, ceil + 0.4);
  B.solid(BOOTH.x1, BOOTH.x1 + 0.2, BOOTH.z0, BOOTH.z1, y0 - 0.2, ceil + 0.4);
  B.solid(BOOTH.x0, 19.5, BOOTH.z1, S.z0, y0 - 0.2, ceil + 0.4);
  B.solid(S.x1, BOOTH.x1, BOOTH.z1, S.z0, y0 - 0.2, ceil + 0.4);
}

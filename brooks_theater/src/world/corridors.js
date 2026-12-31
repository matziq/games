import * as THREE from 'three';
import { CORR_E, CORR_W, PORTAL, DOOR_SPECS } from '../config.js';
import { makeCanvas, font } from '../textures.js';
import { wall, wbox, posterCase, doorFrame, fakeDoor, BACK } from './common.js';

function hallShell(B, Z, C, westEnd) {
  const { x0, x1, z0, z1, h } = C;
  B.qFloor(Z, 'cor.carpet', x0, x1, z0, z1, 0);
  B.floorRect(x0, x1, z0, z1, 0, Z);
  B.qCeil(Z, 'cor.ceiling', x0, x1, z0, z1, h);
  B.room(Z, x0, 0, z0, x1, h, z1);
  // Lobby portal end: wall stubs either side of the opening and the lintel above it.
  const f = westEnd ? '+x' : '-x';
  const px = westEnd ? x0 : x1;
  wall(B, Z, 'cor.paint', f, px, z0, z1, 0, h, [{ c0: PORTAL.z0, c1: PORTAL.z1, y0: 0, y1: PORTAL.h }]);
  for (let x = x0 + 2.3; x < x1 - 1; x += 4) {
    B.box(Z, 'g.panel', [x - 0.6, h - 0.03, -14.3], [x + 0.6, h, -13.7], { faces: ['ny'] });
    B.light(Z, { p: [x, h - 0.25, -14], c: [1, 0.92, 0.8], i: 0.85, range: 6.5, r0: 2.4 });
  }
}

function wainscotWall(B, Z, f, w, c0, c1, h, holes) {
  wall(B, Z, 'cor.wainscot', f, w, c0, c1, 0, 1.1, holes);
  wall(B, Z, 'cor.paint', f, w, c0, c1, 1.1, h, holes);
  const cuts = holes.slice().sort((a, b) => a.c0 - b.c0);
  let c = c0;
  for (const hl of [...cuts, { c0: c1, c1: c1 }]) {
    if (hl.c0 - 0.1 > c) wbox(B, Z, 'cor.frame', f, w, c, hl.c0 - 0.1, 1.08, 1.13, 0, 0.03, { skip: BACK[f] });
    c = hl.c1 + 0.1;
  }
}

function makeMarquee() {
  const { c, g } = makeCanvas(1024, 160);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  const mat = new THREE.MeshBasicMaterial({ map: tex });
  let last = null;
  const draw = (title) => {
    if (title === last) return false;
    last = title;
    g.fillStyle = '#050506';
    g.fillRect(0, 0, 1024, 160);
    g.fillStyle = '#2f8cff';
    g.fillRect(0, 0, 1024, 6);
    g.fillRect(0, 154, 1024, 6);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = font(600, 30);
    g.fillStyle = '#ff4d5a';
    g.fillText(title ? 'NOW SHOWING' : 'THEATRE 1', 512, 34);
    let size = 70;
    const text = (title || 'COMING SOON').toUpperCase();
    g.font = font(700, size);
    while (g.measureText(text).width > 960 && size > 24) g.font = font(700, (size -= 4));
    g.save();
    g.shadowColor = '#ffb020';
    g.shadowBlur = 16;
    g.fillStyle = '#ffc94a';
    g.fillText(text, 512, 100);
    g.restore();
    g.fillStyle = 'rgba(0,0,0,0.35)';
    for (let y = 0; y < 160; y += 4) g.fillRect(0, y, 1024, 1);
    for (let x = 0; x < 1024; x += 4) g.fillRect(x, 0, 1, 160);
    tex.needsUpdate = true;
    return true;
  };
  draw('');
  return { mat, draw };
}

export function buildCorridors(B) {
  // ---------- Theatres 1 - 8 (east) ----------
  const Z = 'corrE', C = CORR_E;
  B.ambient(Z, [0.15, 0.13, 0.125]);
  hallShell(B, Z, C, true);
  const doors = [DOOR_SPECS.booth, DOOR_SPECS.thW, DOOR_SPECS.thE];
  const holes = doors.map((d) => ({ c0: d.x0, c1: d.x1, y0: 0, y1: d.h }));
  wainscotWall(B, Z, '-z', C.z1, C.x0, C.x1, C.h, holes);
  for (const d of doors) doorFrame(B, Z, '-z', C.z1, d.x0, d.x1, d.h, 0.2);

  wainscotWall(B, Z, '+z', C.z0, C.x0, C.x1, C.h, []);
  fakeDoor(B, Z, '+z', C.z0, 27.6, { width: 1.9, double: true, label: '2' });
  fakeDoor(B, Z, '+z', C.z0, 38.0, { width: 1.9, double: true, label: '3' });
  wainscotWall(B, Z, '-x', C.x1, C.z0, C.z1, C.h, []);
  fakeDoor(B, Z, '-x', C.x1, -14, { width: 2.0, double: true, label: '4 – 8', labelAbove: true });

  B.sign(Z, 'sign.projSign', [18.875, 2.72, C.z1 - 0.012], 0.8, 0.25, '-z');
  B.sign(Z, 'sign.door1', [21.75, 1.75, C.z1 - 0.012], 0.42, 0.42, '-z');
  B.sign(Z, 'sign.door1', [42.3, 1.75, C.z1 - 0.012], 0.42, 0.42, '-z');
  for (const [i, x] of [[1, 27.4], [4, 32.0], [7, 36.6]]) {
    posterCase(B, Z, '-z', C.z1, x, 1.85, i);
    B.light(Z, { p: [x, 2.9, -12.4], c: [1, 0.85, 0.65], i: 0.45, range: 3.2, r0: 1, dir: [0, -1, 0.4], inner: 0.5, outer: 1.0 });
  }
  for (const [i, x] of [[2, 21.6], [5, 32.8], [9, 42.3]]) {
    posterCase(B, Z, '+z', C.z0, x, 1.85, i);
    B.light(Z, { p: [x, 2.9, -15.6], c: [1, 0.85, 0.65], i: 0.45, range: 3.2, r0: 1, dir: [0, -1, -0.4], inner: 0.5, outer: 1.0 });
  }

  // Lit marquee over each Theatre 1 door, updated with the movie title.
  const marquee = makeMarquee();
  for (const d of [DOOR_SPECS.thW, DOOR_SPECS.thE]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.3), marquee.mat);
    m.position.set((d.x0 + d.x1) / 2, 2.88, C.z1 - 0.02);
    m.rotation.y = Math.PI;
    B.group(Z).add(m);
    wbox(B, Z, 'cor.frame', '-z', C.z1, (d.x0 + d.x1) / 2 - 1.0, (d.x0 + d.x1) / 2 + 1.0, 2.7, 3.06, 0, 0.018, { skip: 'pz' });
  }

  B.solid(C.x0, DOOR_SPECS.booth.x0, C.z1, C.z1 + 0.2, -1, 4.4);
  B.solid(DOOR_SPECS.booth.x1, DOOR_SPECS.thW.x0, C.z1, C.z1 + 0.2, -1, 4.4);
  B.solid(DOOR_SPECS.thW.x1, DOOR_SPECS.thE.x0, C.z1, C.z1 + 0.2, -1, 4.4);
  B.solid(DOOR_SPECS.thE.x1, C.x1 + 0.2, C.z1, C.z1 + 0.2, -1, 4.4);
  B.solid(C.x0 - 0.2, C.x1 + 0.2, C.z0 - 0.2, C.z0, -1, 4.4);
  B.solid(C.x1, C.x1 + 0.2, C.z0, C.z1, -1, 4.4);

  // ---------- Poster gallery (west), Theatres 9 - 14 ----------
  const ZW = 'corrW', W = CORR_W;
  B.ambient(ZW, [0.1, 0.09, 0.1]);
  hallShell(B, ZW, W, false);
  wainscotWall(B, ZW, '-z', W.z1, W.x0, W.x1, W.h, []);
  wainscotWall(B, ZW, '+z', W.z0, W.x0, W.x1, W.h, []);
  wainscotWall(B, ZW, '+x', W.x0, W.z0, W.z1, W.h, []);
  let k = 3;
  for (let x = -21.2; x > -42; x -= 2.8) {
    posterCase(B, ZW, '-z', W.z1, x, 1.85, k++);
    B.light(ZW, { p: [x, 2.95, -12.5], c: [1, 0.82, 0.6], i: 0.7, range: 3.4, r0: 1, dir: [0, -1, 0.45], inner: 0.45, outer: 0.95 });
  }
  for (const x of [-21.4, -24.2, -31.4, -34.2, -41.0]) {
    posterCase(B, ZW, '+z', W.z0, x, 1.85, k++);
    B.light(ZW, { p: [x, 2.95, -15.5], c: [1, 0.82, 0.6], i: 0.7, range: 3.4, r0: 1, dir: [0, -1, -0.45], inner: 0.45, outer: 0.95 });
  }
  fakeDoor(B, ZW, '+z', W.z0, -27.8, { width: 1.2, label: '9' });
  fakeDoor(B, ZW, '+z', W.z0, -37.6, { width: 1.2, label: '10' });
  fakeDoor(B, ZW, '+x', W.x0, -14, { width: 2.0, double: true, label: '11 – 14', labelAbove: true });
  B.sign(ZW, 'sign.galleryW', [W.x0 + 0.012, 3.72, -14], 2.4, 0.375, '+x');
  B.solid(W.x0 - 0.2, W.x1, W.z1, W.z1 + 0.2, -1, 4.4);
  B.solid(W.x0 - 0.2, W.x1, W.z0 - 0.2, W.z0, -1, 4.4);
  B.solid(W.x0 - 0.2, W.x0, W.z0, W.z1, -1, 4.4);

  return { marquee };
}

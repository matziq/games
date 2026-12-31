import * as THREE from 'three';
import { DOOR_SPECS, FRONT_DOOR_SETS } from './config.js';
import { damp } from './util.js';

const OPEN_ANGLE = (100 * Math.PI) / 180;

export class Doors {
  constructor(B, scene) {
    this.items = {};
    this.auto = [];
    this.meshes = [];
    for (const [id, s] of Object.entries(DOOR_SPECS)) {
      const hx = s.hingeAtX0 ? s.x0 : s.x1;
      const w = s.x1 - s.x0;
      const zone = 'corrE';
      const g = B.standalone(zone, [hx, 0, s.z], () => {
        const a = s.x0 + 0.012, b = s.x1 - 0.012;
        B.box(zone, 'cor.door', [a, 0.012, s.z - 0.025], [b, s.h - 0.008, s.z + 0.025]);
        B.box(zone, 'cor.metal', [a, 0.012, s.z - 0.03], [b, 0.26, s.z - 0.025], { faces: ['nz'] });
        B.box(zone, 'cor.metal', [a, 0.012, s.z + 0.025], [b, 0.26, s.z + 0.03], { faces: ['pz'] });
        const hxEdge = s.hingeAtX0 ? b - 0.12 : a + 0.12;
        B.box(zone, 'cor.metal', [hxEdge - 0.02, 0.85, s.z - 0.09], [hxEdge + 0.02, 1.25, s.z - 0.025]);
        B.box(zone, 'cor.metal', [a + 0.1, 0.98, s.z + 0.025], [b - 0.1, 1.04, s.z + 0.08]);
        if (id !== 'booth') B.box(zone, 'glass.int', [(a + b) / 2 - 0.12, 1.35, s.z - 0.027], [(a + b) / 2 + 0.12, 1.85, s.z + 0.027]);
      });
      scene.add(g);
      g.traverse((o) => { if (o.isMesh) { o.userData.doorId = id; this.meshes.push(o); } });
      const collider = B.solid(s.x0, s.x1, s.z - 0.1, s.z + 0.1, -1, s.h);
      this.items[id] = { id, spec: s, group: g, collider, open: false, t: 0, sign: s.hingeAtX0 ? -1 : 1, center: new THREE.Vector3(s.x0 + w / 2, 1.2, s.z) };
    }
    for (const set of FRONT_DOOR_SETS) {
      const leaves = [];
      const mid = (set.x0 + set.x1) / 2;
      for (const [hx, sign] of [[set.x0, 1], [set.x1, -1]]) {
        const g = B.standalone('ext', [hx, 0, 0], () => {
          const a = Math.min(hx, mid) + 0.01, b = Math.max(hx, mid) - 0.01;
          B.box('ext', 'glass.door', [a + 0.07, 0.12, -0.02], [b - 0.07, 2.6, 0.02], { skip: 'ny,py,nx,px' });
          B.box('ext', 'ext.dark', [a, 0.02, -0.03], [a + 0.07, 2.68, 0.03]);
          B.box('ext', 'ext.dark', [b - 0.07, 0.02, -0.03], [b, 2.68, 0.03]);
          B.box('ext', 'ext.dark', [a + 0.07, 0.02, -0.03], [b - 0.07, 0.12, 0.03]);
          B.box('ext', 'ext.dark', [a + 0.07, 2.6, -0.03], [b - 0.07, 2.68, 0.03]);
          const hxEdge = sign > 0 ? b - 0.16 : a + 0.16;
          B.box('ext', 'ext.metal', [hxEdge - 0.02, 0.8, 0.03], [hxEdge + 0.02, 1.6, 0.08]);
          B.box('ext', 'ext.metal', [hxEdge - 0.02, 0.8, -0.08], [hxEdge + 0.02, 1.6, -0.03]);
        });
        scene.add(g);
        leaves.push({ g, sign });
      }
      this.auto.push({ x: mid, leaves, t: 0 });
    }
  }

  setOpen(id, open) {
    const d = this.items[id];
    if (d) d.open = !!open;
  }

  state() {
    const o = {};
    for (const [id, d] of Object.entries(this.items)) o[id] = d.open;
    return o;
  }

  // Visible-open state used for culling and audio: a door counts as open as soon as it moves.
  openness() {
    const o = {};
    for (const [id, d] of Object.entries(this.items)) o[id] = d.open || d.t > 0.02;
    return o;
  }

  nearest(pos, forward, maxDist = 2.6) {
    let best = null, bestScore = Infinity;
    for (const d of Object.values(this.items)) {
      if (Math.abs(pos.y - 0) > 1.2) continue;
      const dx = d.center.x - pos.x, dz = d.center.z - pos.z;
      const dist = Math.hypot(dx, dz);
      if (dist > maxDist) continue;
      const facing = (dx * forward.x + dz * forward.z) / (dist || 1);
      if (facing < 0.2 && dist > 0.9) continue;
      const score = dist - facing;
      if (score < bestScore) { bestScore = score; best = d; }
    }
    return best;
  }

  // people: array of {x, z} positions near the entrance. Returns true while anything moves.
  update(dt, people) {
    let moving = false;
    for (const d of Object.values(this.items)) {
      const target = d.open ? 1 : 0;
      if (d.t !== target) {
        d.t = Math.abs(d.t - target) < 0.002 ? target : damp(d.t, target, 5.5, dt);
        d.group.rotation.y = d.sign * OPEN_ANGLE * d.t;
        moving = true;
      }
      d.collider.on = d.t < 0.05;
    }
    for (const a of this.auto) {
      const near = people.some((p) => Math.abs(p.x - a.x) < 3.2 && p.z > -3.4 && p.z < 3.6);
      const target = near ? 1 : 0;
      if (a.t !== target) {
        a.t = Math.abs(a.t - target) < 0.002 ? target : damp(a.t, target, 4, dt);
        for (const l of a.leaves) l.g.rotation.y = l.sign * -1.35 * a.t;
        moving = true;
      }
    }
    return moving;
  }
}

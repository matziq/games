import { EYE_STAND, EYE_SEAT, PLAYER_RADIUS, GROUND_Y, SEATS } from './config.js';
import { WORLD_BOUNDS } from './world/exterior.js';
import { clamp, damp } from './util.js';

const CELL = 4;
const STEP_UP = 0.6;
const BODY_LO = 0.25, BODY_HI = 1.7;

// Uniform grid over XZ so collision and floor queries only test nearby boxes.
class Grid {
  constructor(items) {
    this.cells = new Map();
    for (const it of items) {
      const i0 = Math.floor(it.x0 / CELL), i1 = Math.floor(it.x1 / CELL);
      const j0 = Math.floor(it.z0 / CELL), j1 = Math.floor(it.z1 / CELL);
      for (let i = i0; i <= i1; i++) {
        for (let j = j0; j <= j1; j++) {
          const k = i * 100003 + j;
          let a = this.cells.get(k);
          if (!a) this.cells.set(k, (a = []));
          a.push(it);
        }
      }
    }
    this._seen = new Set();
    this._out = [];
  }

  query(x0, z0, x1, z1) {
    const out = this._out;
    out.length = 0;
    const seen = this._seen;
    seen.clear();
    const i0 = Math.floor(x0 / CELL), i1 = Math.floor(x1 / CELL);
    const j0 = Math.floor(z0 / CELL), j1 = Math.floor(z1 / CELL);
    for (let i = i0; i <= i1; i++) {
      for (let j = j0; j <= j1; j++) {
        const a = this.cells.get(i * 100003 + j);
        if (!a) continue;
        for (const it of a) {
          if (seen.has(it)) continue;
          seen.add(it);
          out.push(it);
        }
      }
    }
    return out;
  }
}

export class Physics {
  constructor(colliders, floors) {
    this.colliders = colliders;
    this.cgrid = new Grid(colliders);
    this.fgrid = new Grid(floors);
  }

  floorAt(x, z, feet) {
    let best = -Infinity;
    const list = this.fgrid.query(x, z, x, z);
    for (const f of list) {
      if (x < f.x0 || x > f.x1 || z < f.z0 || z > f.z1) continue;
      const y = f.fn ? f.fn(x, z) : f.y;
      if (y <= feet + STEP_UP && y > best) best = y;
    }
    return best === -Infinity ? GROUND_Y : best;
  }

  // Pushes a circle out of every solid box that overlaps the body's vertical span.
  resolve(p, feet, hits) {
    const r = PLAYER_RADIUS;
    for (let iter = 0; iter < 4; iter++) {
      let any = false;
      const list = this.cgrid.query(p.x - r, p.z - r, p.x + r, p.z + r);
      for (const c of list) {
        if (!c.on || c.y1 <= feet + BODY_LO || c.y0 >= feet + BODY_HI) continue;
        const qx = clamp(p.x, c.x0, c.x1), qz = clamp(p.z, c.z0, c.z1);
        const dx = p.x - qx, dz = p.z - qz;
        const d2 = dx * dx + dz * dz;
        if (d2 >= r * r) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2), push = r - d;
          p.x += (dx / d) * push;
          p.z += (dz / d) * push;
        } else {
          const l = p.x - c.x0, rr = c.x1 - p.x, b = p.z - c.z0, f = c.z1 - p.z;
          const m = Math.min(l, rr, b, f);
          if (m === l) p.x = c.x0 - r; else if (m === rr) p.x = c.x1 + r; else if (m === b) p.z = c.z0 - r; else p.z = c.z1 + r;
        }
        any = true;
        if (hits && c.tag && !hits.includes(c)) hits.push(c);
      }
      if (!any) break;
    }
  }
}

export class Player {
  constructor(physics, seats) {
    this.ph = physics;
    this.seats = seats;
    this.pos = { x: 0, y: GROUND_Y, z: 0 };
    this.vel = { x: 0, z: 0 };
    this.vy = 0;
    this.yaw = 0;
    this.pitch = 0;
    this.eyeY = GROUND_Y + EYE_STAND;
    this.cam = { x: 0, y: this.eyeY, z: 0 };
    this.blend = 0; // >0 while easing the camera into or out of a seat
    this.seat = null;
    this.canSit = () => true;
    this.onSit = null;
  }

  place(x, y, z, yaw, pitch = 0) {
    this.seat = null;
    this.pos.x = x; this.pos.y = y; this.pos.z = z;
    this.yaw = yaw; this.pitch = pitch;
    this.vel.x = this.vel.z = 0;
    this.eyeY = y + EYE_STAND;
    this.cam.x = x; this.cam.y = this.eyeY; this.cam.z = z;
  }

  look(dx, dy) {
    this.yaw -= dx;
    this.pitch = clamp(this.pitch - dy, -1.45, 1.45);
  }

  sit(seat) {
    this.seat = seat;
    // The body moves to the seat's legroom spot so zone, audio and LAN poses match the seat.
    this.pos.x = seat.x;
    this.pos.y = seat.y;
    this.pos.z = seat.z + 0.645;
    this.vel.x = this.vel.z = 0;
    this.vy = 0;
    this.yaw = Math.PI;
    this.pitch = -0.02;
    this.blend = 1;
    if (this.onSit) this.onSit(seat);
  }

  stand() {
    const s = this.seat;
    if (!s) return;
    this.seat = null;
    this.pos.x = s.x;
    this.pos.y = s.y;
    this.pos.z = s.z + 0.645;
    this.blend = 1;
    if (this.onSit) this.onSit(null);
  }

  // input: { fwd, strafe, run } in [-1,1]. Returns true when the camera moved.
  update(dt, input) {
    const before = this.cam.x + this.cam.y * 7.1 + this.cam.z * 13.3;
    if (this.seat) {
      const s = this.seat;
      this._ease(dt, s.x, s.y + EYE_SEAT, s.z - 0.12);
    } else {
      const sy = Math.sin(this.yaw), cy = Math.cos(this.yaw);
      let mx = -sy * input.fwd + cy * input.strafe;
      let mz = -cy * input.fwd - sy * input.strafe;
      const len = Math.hypot(mx, mz);
      if (len > 1) { mx /= len; mz /= len; }
      const speed = input.run ? 6.2 : 3.4;
      this.vel.x = damp(this.vel.x, mx * speed, 14, dt);
      this.vel.z = damp(this.vel.z, mz * speed, 14, dt);
      if (Math.abs(this.vel.x) < 1e-3 && !len) this.vel.x = 0;
      if (Math.abs(this.vel.z) < 1e-3 && !len) this.vel.z = 0;
      const dist = Math.hypot(this.vel.x, this.vel.z) * dt;
      const steps = Math.max(1, Math.ceil(dist / 0.09));
      const hits = [];
      for (let i = 0; i < steps; i++) {
        this.pos.x += (this.vel.x * dt) / steps;
        this.pos.z += (this.vel.z * dt) / steps;
        this.ph.resolve(this.pos, this.pos.y, hits);
        this._floor(dt / steps);
      }
      this.pos.x = clamp(this.pos.x, WORLD_BOUNDS.x0, WORLD_BOUNDS.x1);
      this.pos.z = clamp(this.pos.z, WORLD_BOUNDS.z0, WORLD_BOUNDS.z1);
      if (len > 0.3 && mz / len < -0.45) {
        for (const c of hits) {
          if (!c.tag.startsWith('seat:')) continue;
          const seat = this.seats[+c.tag.slice(5)];
          if (seat && Math.abs(this.pos.x - seat.x) < SEATS.pitch * 0.36 && this.pos.z > seat.z && this.canSit(seat)) {
            this.sit(seat);
            break;
          }
        }
      }
      if (!this.seat) {
        this.eyeY = damp(this.eyeY, this.pos.y + EYE_STAND, 16, dt);
        this._ease(dt, this.pos.x, this.eyeY, this.pos.z);
      }
    }
    const after = this.cam.x + this.cam.y * 7.1 + this.cam.z * 13.3;
    return Math.abs(after - before) > 1e-5;
  }

  _ease(dt, x, y, z) {
    if (this.blend > 0) {
      this.blend = Math.max(0, this.blend - dt * 2.6);
      const k = this.blend > 0 ? 1 - Math.exp(-10 * dt) : 1;
      this.cam.x += (x - this.cam.x) * k;
      this.cam.y += (y - this.cam.y) * k;
      this.cam.z += (z - this.cam.z) * k;
      if (this.blend === 0) this.eyeY = this.seat ? this.pos.y + EYE_STAND : y;
    } else {
      this.cam.x = x; this.cam.y = y; this.cam.z = z;
    }
  }

  _floor(dt) {
    const target = this.ph.floorAt(this.pos.x, this.pos.z, this.pos.y);
    if (target >= this.pos.y || this.pos.y - target <= 0.65 && this.vy === 0) {
      this.pos.y = target;
      this.vy = 0;
    } else {
      this.vy -= 22 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= target) { this.pos.y = target; this.vy = 0; }
    }
  }
}

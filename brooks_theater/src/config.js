// World layout for the ATC (American Theatre Company) building. Units are meters.
// +x is east (right when you face the building from the parking lot), +y is up and
// +z points out of the front of the building toward the parking lot.

export const GROUND_Y = -0.15; // parking lot surface; sidewalks, plaza and floors sit at 0

export const LOBBY = { x0: -18, x1: 18, z0: -26, z1: 0, h: 11 };
export const PORTAL = { z0: -15.6, z1: -12.4, h: 3.8 }; // lobby side-wall openings into the hallways

export const CORR_E = { x0: 18.2, x1: 44, z0: -16, z1: -12, h: 4.2 }; // "Theatres 1 - 8"
export const CORR_W = { x0: -44, x1: -18.2, z0: -16, z1: -12, h: 4.2 }; // poster gallery

export const WING_E = { x0: 18, x1: 44.3, z0: -16.3, z1: 15.3, roof: 12 };
export const WING_W = { x0: -44.3, x1: -18, z0: -16.3, z1: 15.3, roof: 12 };

// Theatre 1. The screen faces north (-z); the seats rise toward the hallway.
export const TH = { x0: 24, x1: 40, z0: -11.8, z1: 15, h: 11, cx: 32 };
export const TUN = {
  w: { x0: 22, x1: 23.8 },
  e: { x0: 40.2, x1: 42 },
  z0: -11.8, z1: 7.6, h: 2.8,
  open0: 5.2, open1: 7.6 // openings from each tunnel into the front of the room
};
export const ROWS = { n: 10, depth: 1.55, rise: 0.45, front: 5.0 };
export const SEATS = { n: 14, pitch: 0.9 };
export const AISLE = { w: { x0: 24, x1: 25.7 }, e: { x0: 38.3, x1: 40 } };
export const STEP = { run: 0.775, rise: 0.225, start: 3.45, count: 18 };
export const BACKWALK = { z0: -11.8, z1: -10.5 };
export const SCREEN = { w: 15.2, h: 8.55, y0: 1.0, z: 14.9 };

// Speaker positions used by both the room model and the surround audio engine.
export const SIDE_SPK_Z = [8.5, 2.5, -3.5, -9];
export const SPEAKERS = {
  L: [27.2, 5.3, 15.2],
  C: [32, 5.3, 15.2],
  R: [36.8, 5.3, 15.2],
  LFE: [32, 0.8, 14.7],
  SL: SIDE_SPK_Z.map((z) => [24.25, 9.75, z]),
  SR: SIDE_SPK_Z.map((z) => [39.75, 9.75, z]),
  BL: [[26, 9.6, -11.55], [29.5, 9.6, -11.55]],
  BR: [[34.5, 9.6, -11.55], [38, 9.6, -11.55]]
};

// Projection booth above the hallway, reached by a switchback stair.
export const STAIR = {
  x0: 18.2, x1: 20.8, xm: 19.5, z0: -11.8, z1: -5.6,
  f0: -11.0, f1: -7.36, n: 13, run: 0.28, rise: 4.6 / 26, mid: 2.3, top: 4.6
};
export const BOOTH = { x0: 18.2, x1: 36, z0: -16, z1: -12, y: 4.6, h: 3.0 };
export const PORT = { x0: 31.6, x1: 32.4, y0: 5.9, y1: 6.5 }; // projector port in the theater back wall
export const VIEW_WIN = { x0: 33.4, x1: 34.8, y0: 5.8, y1: 6.8 }; // booth observation window
// Touch panel on the back of the projector (faces -z, toward the booth walkway).
export const PANEL = { x: 32, y: 5.72, z: -14.06, w: 1.2, h: 0.72, tilt: 0.32 };

export const DOOR_SPECS = {
  booth: { x0: 18.35, x1: 19.4, z: -11.9, h: 2.3, hingeAtX0: true, swing: 1 },
  thW: { x0: 22.3, x1: 23.5, z: -11.9, h: 2.4, hingeAtX0: true, swing: 1 },
  thE: { x0: 40.5, x1: 41.7, z: -11.9, h: 2.4, hingeAtX0: false, swing: 1 }
};
export const FRONT_DOOR_SETS = [{ x0: -7.4, x1: -4.6 }, { x0: 4.6, x1: 7.4 }];

export const EYE_STAND = 1.62;
export const EYE_SEAT = 1.12;
export const PLAYER_RADIUS = 0.25;
export const SPAWN = { x: 0, y: GROUND_Y, z: 42, yaw: 0, pitch: 0.02 };

export function rowFront(r) { return ROWS.front - ROWS.depth * r; }
export function rowBack(r) { return rowFront(r) - ROWS.depth; }
export function rowY(r) { return ROWS.rise * r; }
export function seatX(i) { return TH.cx + (i - (SEATS.n - 1) / 2) * SEATS.pitch; }
export function seatZ(r) { return rowFront(r) - 0.95; }
export function seatId(r, i) { return r * SEATS.n + i; }

// Height of the stepped aisle floor at depth z (two steps per seating row).
export function aisleY(z) {
  if (z >= STEP.start) return 0;
  const k = Math.ceil((STEP.start - z) / STEP.run - 1e-6);
  return Math.min(STEP.count, Math.max(0, k)) * STEP.rise;
}

export function zoneAt(x, y, z) {
  if (x >= TH.x0 && x <= TH.x1 && z >= TH.z0 && z <= TH.z1) return 'theater';
  if (z >= TUN.z0 && z <= TUN.z1 && ((x >= TUN.w.x0 - 0.01 && x <= TH.x0) || (x >= TH.x1 && x <= TUN.e.x1 + 0.01))) return 'tunnel';
  if (x >= BOOTH.x0 - 0.05 && x <= BOOTH.x1 && z >= BOOTH.z0 && z <= BOOTH.z1 + 0.25 && y >= 4.0) return 'booth';
  if (x >= STAIR.x0 && x <= STAIR.x1 && z >= STAIR.z0 && z <= STAIR.z1) return 'stair';
  if (x >= CORR_E.x0 - 0.3 && x <= CORR_E.x1 && z >= CORR_E.z0 && z <= CORR_E.z1 + 0.21) return 'corrE';
  if (x >= CORR_W.x0 && x <= CORR_W.x1 + 0.3 && z >= CORR_W.z0 && z <= CORR_W.z1) return 'corrW';
  if (x >= LOBBY.x0 && x <= LOBBY.x1 && z >= LOBBY.z0 && z <= LOBBY.z1) return 'lobby';
  return 'outside';
}

// Which render groups can be seen from a zone. Doors that stand open widen the set.
export function visibleGroups(zone, doors) {
  const anyTheaterDoor = doors.thW || doors.thE;
  switch (zone) {
    case 'corrE': {
      const s = ['ext', 'lobby', 'corrE', 'corrW'];
      if (doors.booth) s.push('stair');
      if (anyTheaterDoor) s.push('theater');
      return s;
    }
    case 'stair': return doors.booth ? ['stair', 'booth', 'corrE'] : ['stair', 'booth'];
    case 'booth': return doors.booth ? ['booth', 'stair', 'theater', 'corrE'] : ['booth', 'stair', 'theater'];
    case 'tunnel':
    case 'theater': return anyTheaterDoor ? ['theater', 'booth', 'corrE'] : ['theater', 'booth'];
    default: return ['ext', 'lobby', 'corrE', 'corrW'];
  }
}

export const PALETTE = ['#e8413c', '#f39c32', '#f5d33a', '#4cc96b', '#2ec4c4', '#3b8cf0', '#8e64f0', '#e85bb8', '#f0f0f0', '#9b6b43'];

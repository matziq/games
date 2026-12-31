import { POSTER_COUNT } from './textures.js';

export const DOOR_LABELS = ['2', '3', '4 – 8', '9', '10', '11 – 14'];

// kind: 'lit' = exterior Lambert (real dusk lights + static shadows), 'baked' = interior
// unlit material with baked vertex lighting, 'glow' = self-lit (signs, neon, lamps),
// 'glass' = transparent, 'add' = additive light pools. dim:'house' follows house lights.
export function defineMaterials(B) {
  const d = (k, v) => B.defineMaterial(k, v);

  // Exterior
  d('ext.asphalt', { kind: 'lit', map: 'asphalt', tile: 7, castShadow: false, seg: 12 });
  d('ext.concrete', { kind: 'lit', map: 'concrete', tile: 2.4, castShadow: false, seg: 8 });
  d('ext.pavers', { kind: 'lit', map: 'pavers', tile: 3, castShadow: false, seg: 8 });
  d('ext.stucco', { kind: 'lit', map: 'stucco', tile: 3 });
  d('ext.stuccoBlue', { kind: 'lit', map: 'stuccoBlue', tile: 3 });
  d('ext.stone', { kind: 'lit', map: 'stone', tile: 2 });
  d('ext.mosaic', { kind: 'lit', map: 'mosaic', tile: 1.6 });
  d('ext.red', { kind: 'lit', color: 0xb8141f });
  d('ext.blue', { kind: 'lit', color: 0x2563d8 });
  d('ext.dark', { kind: 'lit', color: 0x1e1f24 });
  d('ext.metal', { kind: 'lit', map: 'metal', tile: 1 });
  d('ext.roof', { kind: 'lit', map: 'roof', tile: 3, castShadow: false });
  d('ext.soil', { kind: 'lit', map: 'soil', tile: 1.5, castShadow: false });
  d('ext.bark', { kind: 'lit', map: 'bark', tile: 1 });
  d('ext.frond', { kind: 'lit', color: 0x4b8a34, side: 'double' });
  d('ext.shrub', { kind: 'lit', color: 0x3d6e33 });
  d('ext.paint', { kind: 'lit', color: 0xe8e4d8, polygonOffset: 2, castShadow: false });
  d('ext.curbRed', { kind: 'lit', color: 0xa41f1f, polygonOffset: 2, castShadow: false });
  d('ext.wheelStop', { kind: 'lit', color: 0xbcb5a6, castShadow: false });
  d('ext.yellow', { kind: 'lit', color: 0xd9a514 });
  d('ext.booth', { kind: 'lit', color: 0x242428 });
  [0xb3262b, 0x2a4f8f, 0xd8d8d2, 0x2b2b30, 0x8a8f96, 0x2f6b4a, 0x6b1f3a].forEach((c, i) => d('ext.car' + i, { kind: 'lit', color: c }));
  d('ext.tire', { kind: 'lit', color: 0x141414 });
  d('ext.carWindow', { kind: 'lit', color: 0x1a222e });
  d('g.tail', { kind: 'glow', color: 0x8a0d10 });
  d('glass.ext', { kind: 'glass', color: 0x8fb4d8, opacity: 0.28, side: 'double' });
  d('glass.door', { kind: 'glass', color: 0xa8d0ff, opacity: 0.2, side: 'double' });
  d('add.pool', { kind: 'add', map: 'lightPool', color: 0x6a5433, polygonOffset: 4 });
  d('add.poolBlue', { kind: 'add', map: 'lightPool', color: 0x1d3a70, polygonOffset: 4 });

  // Self-lit
  d('g.neonRed', { kind: 'glow', color: 0xff2a3a });
  d('g.neonPink', { kind: 'glow', color: 0xff4fb5 });
  d('g.neonBlue', { kind: 'glow', color: 0x2f8cff });
  d('g.neonCyan', { kind: 'glow', color: 0x35e0ff });
  d('g.neonYellow', { kind: 'glow', color: 0xffd23a });
  d('g.neonViolet', { kind: 'glow', color: 0xa064ff });
  d('g.warmWindow', { kind: 'glow', color: 0xf7c98a });
  d('g.lamp', { kind: 'glow', color: 0xfff2d6 });
  d('g.white', { kind: 'glow', color: 0xffffff });
  d('g.panel', { kind: 'glow', color: 0xfff1db });
  d('g.sconce', { kind: 'glow', color: 0xffd9a0 });
  d('g.counterLight', { kind: 'glow', color: 0xffe2a8 });
  d('g.popcorn', { kind: 'glow', color: 0xffd36e });
  d('g.screenBlue', { kind: 'glow', color: 0x7fb2ff });
  d('g.fluor', { kind: 'glow', color: 0xeef5ff });
  d('g.ledGreen', { kind: 'glow', color: 0x39ff6a });
  d('g.ledRed', { kind: 'glow', color: 0xff3b3b });
  d('g.ledAmber', { kind: 'glow', color: 0xffb020 });
  d('g.lens', { kind: 'glow', color: 0x6f9fd8 });
  d('g.stepLight', { kind: 'glow', color: 0x9a7440 });
  d('g.recessed', { kind: 'glow', color: 0xfff0d2, dim: 'house', dimFloor: 0.02 });
  d('g.violet', { kind: 'glow', color: 0x8c52ff, dim: 'house', dimFloor: 0.38 });
  d('g.wallWash', { kind: 'glow', color: 0xff5a6a, dim: 'house', dimFloor: 0.2 });
  for (const s of ['atcRoof', 'atcTower', 'bigScreen', 'hallE', 'hallW', 'galleryW', 'door1', 'projSign', 'exit', 'tickets', 'thanks', 'kiosk', 'arcade', 'arcadeMarquee', 'comingSoon']) {
    d('sign.' + s, { kind: 'glow', map: s, transparent: s === 'atcRoof', alphaTest: s === 'atcRoof' ? 0.1 : 0 });
  }
  for (let i = 0; i < POSTER_COUNT; i++) d('poster' + i, { kind: 'glow', map: 'poster' + i, color: 0xe6e6e6 });
  for (let i = 0; i < 5; i++) d('menu' + i, { kind: 'glow', map: 'menu' + i });
  for (const n of DOOR_LABELS) d('sign.doorNum:' + n, { kind: 'glow', map: 'doorNum:' + n });

  // Lobby
  d('lob.carpet', { kind: 'baked', map: 'starCarpet', tile: 3 });
  d('lob.stoneFloor', { kind: 'baked', map: 'lobbyStone', tile: 2.4 });
  d('lob.mat', { kind: 'baked', map: 'mat', tile: 1 });
  d('lob.gold', { kind: 'baked', map: 'goldPlaster', tile: 4 });
  d('lob.stone', { kind: 'baked', map: 'stone', tile: 2 });
  d('lob.brick', { kind: 'baked', map: 'brick', tile: 1.2 });
  d('lob.ceiling', { kind: 'baked', color: 0x101013 });
  d('lob.steel', { kind: 'baked', color: 0x222228 });
  d('lob.duct', { kind: 'baked', map: 'metal', tile: 1.2, color: 0xcfd3d8 });
  d('lob.blackTile', { kind: 'baked', map: 'blackTile', tile: 0.8 });
  d('lob.counterTop', { kind: 'baked', map: 'counterTop', tile: 1 });
  d('lob.metal', { kind: 'baked', map: 'metal', tile: 1 });
  d('lob.red', { kind: 'baked', color: 0xb0141e });
  d('lob.blue', { kind: 'baked', color: 0x2357c9 });
  d('lob.leather', { kind: 'baked', map: 'leather', tile: 0.6, color: 0x9a9a9a });
  d('lob.white', { kind: 'baked', color: 0xe8e4dc });
  d('lob.black', { kind: 'baked', color: 0x18181c });
  d('lob.popcorn', { kind: 'baked', color: 0xf3d27a });
  d('lob.wood', { kind: 'baked', color: 0x6b4a32 });
  d('glass.int', { kind: 'glass', color: 0xcfe6ff, opacity: 0.16, side: 'double' });
  d('g.duskGlass', { kind: 'glow', color: 0x1b2148 });

  // Hallways
  d('cor.carpet', { kind: 'baked', map: 'starCarpet', tile: 3 });
  d('cor.paint', { kind: 'baked', map: 'paint', tile: 3 });
  d('cor.wainscot', { kind: 'baked', map: 'wainscot', tile: 1.2 });
  d('cor.ceiling', { kind: 'baked', color: 0x1d1d22 });
  d('cor.frame', { kind: 'baked', color: 0x111114 });
  d('cor.door', { kind: 'baked', color: 0x2b2c31 });
  d('cor.metal', { kind: 'baked', map: 'metal', tile: 1 });
  d('cor.red', { kind: 'baked', color: 0xa0141d });

  // Theatre 1 (follows the house lights)
  d('th.fabric', { kind: 'baked', map: 'redFabric', tile: 1.2, dim: 'house' });
  d('th.darkFabric', { kind: 'baked', map: 'darkFabric', tile: 1.2, dim: 'house' });
  d('th.ceiling', { kind: 'baked', map: 'ceilingTile', tile: 1.2, dim: 'house' });
  d('th.carpet', { kind: 'baked', map: 'theaterCarpet', tile: 1.5, dim: 'house' });
  d('th.leather', { kind: 'baked', map: 'leather', tile: 0.5, dim: 'house' });
  d('th.plastic', { kind: 'baked', color: 0x1c1c20, dim: 'house' });
  d('th.black', { kind: 'baked', color: 0x0d0d10, dim: 'house' });
  d('th.metal', { kind: 'baked', map: 'metal', tile: 1, color: 0xb0b0b0, dim: 'house' });
  d('th.speaker', { kind: 'baked', color: 0x141417, dim: 'house' });
  d('th.screenOff', { kind: 'baked', color: 0xc9c9c9, dim: 'house', dimFloor: 0.08 });
  d('th.tunnelCarpet', { kind: 'baked', map: 'theaterCarpet', tile: 1.5 });
  d('th.tunnelWall', { kind: 'baked', map: 'darkFabric', tile: 1.2 });

  // Stair and projection booth
  d('bo.vinyl', { kind: 'baked', map: 'vinyl', tile: 2 });
  d('bo.block', { kind: 'baked', map: 'block', tile: 0.8 });
  d('bo.ceiling', { kind: 'baked', color: 0x2c2d31 });
  d('bo.metal', { kind: 'baked', map: 'metal', tile: 1 });
  d('bo.dark', { kind: 'baked', color: 0x1b1c20 });
  d('bo.gray', { kind: 'baked', color: 0x5d6168 });
  d('bo.platter', { kind: 'baked', color: 0xa3a8b0 });
  d('bo.film', { kind: 'baked', color: 0x3b2a1e });
  d('bo.rubber', { kind: 'baked', color: 0x2a2b30 });
  d('bo.nosing', { kind: 'baked', color: 0xc99317 });
  d('bo.desk', { kind: 'baked', color: 0x5e4c3c });
  d('bo.red', { kind: 'baked', color: 0x9e1a1a });
}

import * as THREE from 'three';
import { SPAWN, zoneAt, visibleGroups, AISLE, PANEL } from './config.js';
import { clamp, damp, store, fmtBytes } from './util.js';
import { Textures } from './textures.js';
import { WorldBuilder } from './builder.js';
import { defineMaterials } from './materials.js';
import { buildExterior } from './world/exterior.js';
import { buildLobby } from './world/lobby.js';
import { buildCorridors } from './world/corridors.js';
import { buildBooth } from './world/booth.js';
import { buildTheater } from './world/theater.js';
import { Doors } from './doors.js';
import { Physics, Player } from './physics.js';
import { Screen } from './screen.js';
import { AudioEngine } from './audio.js';
import { Net } from './net.js';
import { Playback } from './playback.js';
import { Avatars } from './avatars.js';
import { ProjectorPanel } from './projector.js';
import { UI } from './ui.js';

const ZONE_NAMES = { theater: 'Theatre 1', tunnel: 'Theatre 1', booth: 'Booth', stair: 'Booth stairs', corrE: 'East hall', corrW: 'Gallery', lobby: 'Lobby', outside: 'Outside' };
const ACTION_WORDS = { load: 'loaded', play: 'pressed play', pause: 'paused', seek: 'skipped', stop: 'stopped the movie', reset: 'turned the movie off', lights: 'switched the lights' };
const $ = (id) => document.getElementById(id);
const nextFrame = () => new Promise((resolve) => {
  let done = false;
  const go = () => { if (!done) { done = true; resolve(); } };
  requestAnimationFrame(go);
  setTimeout(go, 60);
});

main().catch((err) => {
  console.error(err);
  const t = $('loadText');
  if (t) t.textContent = 'Something went wrong while building the theater: ' + ((err && err.message) || err);
  $('loading').classList.remove('hidden');
});

async function main() {
  const ui = new UI();
  ui.setLoading(0.03, 'Loading fonts…');
  try {
    await Promise.race([
      Promise.all(['500', '600', '700'].map((w) => document.fonts.load(`${w} 40px Fredoka`))),
      new Promise((r) => setTimeout(r, 3000))
    ]);
  } catch { /* system fonts are fine */ }

  // ---------- renderer ----------
  const canvas = $('gl');
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, premultipliedAlpha: true, powerPreference: 'high-performance', stencil: false });
  } catch {
    ui.fatal('This browser could not start 3D graphics (WebGL). Turn on hardware acceleration in the browser settings, restart the browser and reload.');
    return;
  }
  const maxPR = Math.min(window.devicePixelRatio || 1, 1.5);
  let pixelRatio = Math.min(window.devicePixelRatio || 1, 1.25);
  renderer.setPixelRatio(pixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.setClearColor(0x000000, 1);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false; // the world is static: draw the sun's shadow map once
  renderer.shadowMap.needsUpdate = true;

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x2a2f55, 90, 460);
  const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.05, 1500);
  camera.rotation.order = 'YXZ';

  // ---------- world ----------
  const T = new Textures(renderer);
  const B = new WorldBuilder(T);
  defineMaterials(B);
  let ext, corr, th;
  const steps = [
    ['Paving the parking lot…', () => { ext = buildExterior(B); }],
    ['Building the lobby…', () => buildLobby(B)],
    ['Hanging posters in the halls…', () => { corr = buildCorridors(B); }],
    ['Installing the projector…', () => buildBooth(B)],
    ['Setting up Theatre 1…', () => { th = buildTheater(B); }]
  ];
  for (let i = 0; i < steps.length; i++) {
    ui.setLoading(0.08 + (i / steps.length) * 0.6, steps[i][0]);
    await nextFrame();
    steps[i][1]();
  }
  const doors = new Doors(B, scene);
  ui.setLoading(0.72, 'Baking the lights…');
  await nextFrame();
  const stats = B.finalize();
  for (const g of B.groups.values()) scene.add(g);
  for (const l of ext.lights) scene.add(l);

  const video = $('video');
  const screen = new Screen({
    B, group: B.group('theater'), video, stage: $('stage'), camEl: $('cam'), screenEl: $('screen'), picEl: $('pic'), washEl: $('wash'), subsEl: $('subs')
  });
  const audio = new AudioEngine(video);
  audio.setVolumes(store.get('vol', 0.8), null);
  const net = new Net();
  const playback = new Playback({ video, net, audio, ui, subsEl: $('subs') });
  const panel = new ProjectorPanel({ group: B.group('booth'), playback, onSelect: () => chooseMovie() });
  const physics = new Physics(B.colliders, B.floors);
  const player = new Player(physics, th.seats);
  player.place(SPAWN.x, SPAWN.y, SPAWN.z, SPAWN.yaw, SPAWN.pitch);
  const avatars = new Avatars(scene, th.seats);

  // Upload every texture and buffer and compile every shader now, so walking into a new
  // area never hitches.
  ui.setLoading(0.86, 'Warming up the projector…');
  await nextFrame();
  camera.position.set(player.cam.x, player.cam.y, player.cam.z);
  camera.rotation.set(player.pitch, player.yaw, 0);
  camera.updateMatrixWorld();
  const warmSprite = new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
  scene.add(warmSprite);
  screen.mesh.material = screen.holeMat;
  const culled = [];
  scene.traverse((o) => {
    if (o.isMesh || o.isPoints) { if (o.frustumCulled) { o.frustumCulled = false; culled.push(o); } }
    if (o.material && o.material.map) renderer.initTexture(o.material.map);
  });
  renderer.compile(scene, camera);
  renderer.render(scene, camera);
  for (const o of culled) o.frustumCulled = true;
  screen.mesh.material = screen.offMat;
  scene.remove(warmSprite);
  warmSprite.material.dispose();

  // ---------- state ----------
  let dirty = true, forceScreen = true, resized = false, flat = false, locked = false, lookChanged = false;
  let lightLevel = -1, zoom = 1, zoomTarget = 1, zone = 'outside', visKey = '', seatHintUntil = 0;
  const visSet = new Set();
  const keys = new Set();
  const players = new Map();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const mouse = { x: 0, y: 0, moved: false, over: false };
  let me = null;

  const forward = () => ({ x: -Math.sin(player.yaw), z: -Math.cos(player.yaw) });
  const seatName = (s) => 'Row ' + String.fromCharCode(65 + s.r) + ', seat ' + (s.i + 1);

  player.canSit = (seat) => {
    for (const p of players.values()) {
      if (p.seat === seat.id) { ui.toast(`${p.name} is sitting there.`, 2500); return false; }
    }
    return true;
  };
  player.onSit = (seat) => {
    dirty = true;
    sendPose(performance.now(), true);
    if (seat) seatHintUntil = performance.now() + 5000;
  };

  // ---------- actions ----------
  function chooseMovie() {
    if (document.pointerLockElement) document.exitPointerLock();
    if (net.connected) ui.openLibrary(true);
    else ui.pickLocalFile();
  }

  async function refreshLibrary() {
    try {
      const r = await fetch('/api/movies', { cache: 'no-store' });
      const j = await r.json();
      ui.setLibrary(j.movies || [], !!j.upload);
    } catch (err) {
      ui.setLibrary([], false);
      ui.toast('Could not read the movie list: ' + err.message);
    }
  }

  function upload(file) {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', '/api/upload?name=' + encodeURIComponent(file.name));
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) ui.setUpload(e.loaded / e.total, `Uploading ${file.name}… ${Math.round((e.loaded / e.total) * 100)}% (${fmtBytes(e.loaded)} of ${fmtBytes(e.total)})`);
    };
    xhr.onload = () => {
      ui.setUpload(null);
      let msg = '';
      try { msg = JSON.parse(xhr.responseText).error || ''; } catch { /* plain text */ }
      if (xhr.status >= 200 && xhr.status < 300) { ui.toast(`Uploaded ${file.name}.`); refreshLibrary(); }
      else ui.toast('Upload failed: ' + (msg || xhr.statusText || xhr.status), 7000);
    };
    xhr.onerror = () => { ui.setUpload(null); ui.toast('Upload failed: the connection dropped.', 7000); };
    ui.setUpload(0, `Uploading ${file.name}…`);
    xhr.send(file);
  }

  function toggleDoor(id) {
    const d = doors.items[id];
    if (!d) return;
    doors.setOpen(id, !d.open);
    if (net.connected) net.send('door', { id, open: d.open });
    dirty = true;
  }

  function toggleLock() {
    if (document.pointerLockElement) { document.exitPointerLock(); return; }
    const fail = () => ui.toast('This browser view blocked mouse lock. Drag with the mouse to look around instead.', 6000);
    try {
      const p = canvas.requestPointerLock({ unadjustedMovement: true });
      if (p && p.catch) {
        p.catch(() => {
          try {
            const q = canvas.requestPointerLock();
            if (q && q.catch) q.catch(fail);
          } catch { fail(); }
        });
      }
    } catch { fail(); }
  }

  function toggleFlat(force) {
    const on = force ?? !flat;
    if (on === flat) return;
    if (on && !playback.movie) { ui.toast('Choose a movie first.'); return; }
    flat = on;
    if (on && document.pointerLockElement) document.exitPointerLock();
    screen.setFlat(on);
    document.body.classList.toggle('flat', on);
    ui.setPressed('bFlat', on);
    forceScreen = true;
    dirty = true;
  }

  ui.bind({
    choose: chooseMovie,
    play: () => playback.toggle(),
    back: () => playback.seekBy(-10),
    fwd: () => playback.seekBy(30),
    seek: (f) => playback.seekTo(f * playback.duration()),
    duration: () => playback.duration(),
    volume: (v) => audio.setVolumes(v, null),
    subs: () => playback.toggleSubs(),
    srt: () => ui.pickSubtitleFile(),
    subsFile: async (f) => playback.setSubtitleFile(f.name, await f.text()),
    lights: () => playback.toggleLights(),
    flat: () => toggleFlat(),
    lock: () => toggleLock(),
    reset: () => { playback.reset(); toggleFlat(false); },
    help: () => ui.open('help'),
    localFile: (f) => playback.chooseLocal(f, false),
    matchFile: (f) => playback.chooseLocal(f, true),
    libraryPick: (m) => playback.chooseLibrary(m),
    refreshLibrary,
    upload,
    chat: (text) => net.send('chat', { text }),
    gesture: () => { audio.ensure(); video.play().catch(() => {}); }
  });
  playback.onChange(() => ui.updateBar(playback));

  // ---------- input ----------
  const MOVE_KEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ShiftLeft', 'ShiftRight']);
  window.addEventListener('keydown', (e) => {
    if (ui.typing || ui.isOpen('welcome')) return;
    const t = e.target;
    if (t && (t.isContentEditable || (t.tagName === 'INPUT' && t.type !== 'range'))) return;
    if (e.code === 'Escape') { ui.closeAll(); return; }
    if (ui.anyDialog() || e.ctrlKey || e.metaKey || e.altKey) return;
    if (MOVE_KEYS.has(e.code)) { keys.add(e.code); if (e.code.startsWith('Arrow')) e.preventDefault(); return; }
    if (e.repeat && e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') { if (e.code === 'Space') e.preventDefault(); return; }
    switch (e.code) {
      case 'Space':
        e.preventDefault();
        if (player.seat) player.stand(); else playback.toggle();
        break;
      case 'KeyE': {
        const d = doors.nearest(player.pos, forward());
        if (d) toggleDoor(d.id);
        break;
      }
      case 'KeyF': toggleLock(); break;
      case 'KeyH': ui.toggleBar(); break;
      case 'KeyV': toggleFlat(); break;
      case 'KeyC': playback.toggleSubs(); break;
      case 'KeyL': playback.toggleLights(); break;
      case 'ArrowLeft': e.preventDefault(); playback.seekBy(-10); break;
      case 'ArrowRight': e.preventDefault(); playback.seekBy(10); break;
      case 'KeyT':
      case 'Enter':
        if (net.connected) { e.preventDefault(); keys.clear(); if (document.pointerLockElement) document.exitPointerLock(); ui.openChat(); }
        break;
      case 'Backquote': toggleStats(); break;
      case 'Slash':
        e.preventDefault();
        keys.clear();
        if (document.pointerLockElement) document.exitPointerLock();
        ui.open('help');
        break;
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  let drag = null;
  canvas.addEventListener('mousedown', (e) => {
    if (e.button !== 0) return;
    canvas.focus();
    if (locked) { click(null); return; }
    drag = { x: e.clientX, y: e.clientY, moved: 0 };
  });
  window.addEventListener('mousemove', (e) => {
    if (locked) {
      const dx = clamp(e.movementX, -250, 250), dy = clamp(e.movementY, -250, 250);
      if (dx || dy) { player.look((dx * 0.0022) / zoom, (dy * 0.0022) / zoom); lookChanged = true; }
      return;
    }
    mouse.x = e.clientX;
    mouse.y = e.clientY;
    mouse.moved = true;
    mouse.over = e.target === canvas;
    if (drag) {
      drag.moved += Math.abs(e.movementX) + Math.abs(e.movementY);
      player.look((e.movementX * 0.0042) / zoom, (e.movementY * 0.0042) / zoom);
      lookChanged = true;
    }
  });
  window.addEventListener('mouseup', () => {
    if (!drag) return;
    const d = drag;
    drag = null;
    if (d.moved < 6) click({ x: d.x, y: d.y });
  });
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    zoomTarget = clamp(zoomTarget * Math.exp(-e.deltaY * 0.0015), 1, 4);
  }, { passive: false });
  document.addEventListener('pointerlockchange', () => {
    locked = document.pointerLockElement === canvas;
    ui.setPressed('bLock', locked);
    document.body.classList.toggle('locked', locked);
    drag = null;
    if (locked) canvas.style.cursor = '';
  });
  window.addEventListener('resize', () => { resized = true; });

  function setRay(pt) {
    if (pt) ndc.set((pt.x / window.innerWidth) * 2 - 1, -(pt.y / window.innerHeight) * 2 + 1);
    else ndc.set(0, 0);
    raycaster.setFromCamera(ndc, camera);
    raycaster.far = 6;
  }

  const seatBox = new THREE.Box3(), hitPoint = new THREE.Vector3();
  function pickSeat(maxDist) {
    let best = null, bestD = maxDist;
    for (const s of th.seats) {
      seatBox.min.set(s.x - 0.4, s.y + 0.1, s.z - 0.5);
      seatBox.max.set(s.x + 0.4, s.y + 1.1, s.z + 0.47);
      if (raycaster.ray.intersectBox(seatBox, hitPoint)) {
        const d = hitPoint.distanceTo(raycaster.ray.origin);
        if (d < bestD) { bestD = d; best = s; }
      }
    }
    return best;
  }

  function click(pt) {
    if (flat) return;
    setRay(pt);
    if (B.group('booth').visible) {
      const hit = raycaster.intersectObject(panel.mesh, false)[0];
      if (hit && hit.distance < 3.2) {
        panel.click(hit.uv);
        dirty = true;
        return;
      }
    }
    const dh = raycaster.intersectObjects(doors.meshes, false)[0];
    if (dh && dh.distance < 3.4) { toggleDoor(dh.object.userData.doorId); return; }
    if (!player.seat && B.group('theater').visible) {
      const s = pickSeat(4.5);
      if (s && player.canSit(s)) player.sit(s);
    }
  }

  // Hover feedback for the projector panel and doors.
  function hover() {
    let target = null, onPanel = null;
    if (!flat && (locked || mouse.over)) {
      setRay(locked ? null : mouse);
      if (B.group('booth').visible) {
        const hit = raycaster.intersectObject(panel.mesh, false)[0];
        if (hit && hit.distance < 3.2) onPanel = hit.uv;
      }
      if (!onPanel) {
        const dh = raycaster.intersectObjects(doors.meshes, false)[0];
        if (dh && dh.distance < 3.4) target = 'door';
      }
    }
    panel.setHover(onPanel);
    if (!locked) canvas.style.cursor = onPanel || target ? 'pointer' : drag ? 'grabbing' : '';
  }

  // ---------- networking ----------
  let lastPoseAt = 0, lastPoseKey = '';
  function sendPose(now, force) {
    if (!net.connected) return;
    const seat = player.seat ? player.seat.id : -1;
    const p = player.pos;
    const key = p.x.toFixed(2) + ',' + p.y.toFixed(2) + ',' + p.z.toFixed(2) + ',' + player.yaw.toFixed(2) + ',' + seat;
    const changed = key !== lastPoseKey;
    if (!force && now - lastPoseAt < (changed ? 66 : 1000)) return;
    lastPoseAt = now;
    lastPoseKey = key;
    net.send('pose', { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3), yaw: +player.yaw.toFixed(3), seat });
  }

  function addPlayer(p) {
    if (p.id === net.id) return;
    players.set(p.id, { id: p.id, name: p.name, color: p.color, seat: p.seat ?? -1, x: p.x ?? 0, y: p.y ?? 0, z: p.z ?? 60 });
    avatars.add(p);
    if (p.x != null) avatars.setPose(p.id, p, performance.now());
  }

  net.on('welcome', (m) => {
    me = { name: m.you.name, color: m.you.color };
    avatars.clear();
    players.clear();
    for (const p of m.players) addPlayer(p);
    for (const [id, open] of Object.entries(m.doors || {})) doors.setOpen(id, open);
    playback.lan = true;
    playback.applyRemote(m.state);
    ui.setNet(`LAN · ${players.size + 1} here`, true);
    ui.addChat({ system: true, text: players.size ? `You joined. ${players.size} other ${players.size === 1 ? 'person is' : 'people are'} here.` : 'You joined. You are the first one here.' });
    lastPoseKey = '';
    sendPose(performance.now(), true);
    dirty = true;
  });
  net.on('join', (m) => {
    addPlayer(m.player);
    ui.addChat({ system: true, text: `${m.player.name} came in.` });
    ui.setNet(`LAN · ${players.size + 1} here`, true);
    dirty = true;
  });
  net.on('leave', (m) => {
    const p = players.get(m.id);
    players.delete(m.id);
    avatars.remove(m.id);
    if (p) ui.addChat({ system: true, text: `${p.name} left.` });
    ui.setNet(`LAN · ${players.size + 1} here`, true);
    dirty = true;
  });
  net.on('poses', (m) => {
    const now = performance.now();
    for (const p of m.list) {
      const q = players.get(p.id);
      if (!q) continue;
      q.x = p.x; q.y = p.y; q.z = p.z; q.seat = p.seat;
      avatars.setPose(p.id, p, now);
    }
  });
  net.on('state', (m) => {
    playback.applyRemote(m.state);
    if (m.by && m.by !== net.id && ACTION_WORDS[m.action]) {
      const p = players.get(m.by);
      let what = ACTION_WORDS[m.action];
      if (m.action === 'lights') what = m.state.lights ? 'turned the lights on' : 'turned the lights off';
      if (m.action === 'load' && m.state.movie) what = `loaded "${m.state.movie.title}"`;
      if (p) ui.toast(`${p.name} ${what}.`);
    }
  });
  net.on('door', (m) => { doors.setOpen(m.id, m.open); dirty = true; });
  net.on('chat', (m) => ui.addChat(m));
  net.on('library', () => { if (ui.isOpen('library')) refreshLibrary(); });
  net.on('error', (m) => ui.toast(m.message, 6000));
  net.on('disconnect', () => {
    players.clear();
    avatars.clear();
    playback.lan = false;
    ui.setNet('Reconnecting…', false);
    ui.toast('Lost the connection to the LAN server. Reconnecting…', 6000);
    dirty = true;
    setTimeout(reconnect, 2000);
  });
  async function reconnect() {
    if (net.connected || !me) return;
    try {
      await net.connect(me.name, me.color);
    } catch {
      setTimeout(reconnect, 4000);
    }
  }

  // ---------- welcome ----------
  // ---------- stats overlay (`) ----------
  let statsEl = null, renders = 0, statsAt = 0;
  function toggleStats() {
    if (statsEl) { statsEl.remove(); statsEl = null; return; }
    statsEl = document.createElement('div');
    statsEl.style.cssText = 'position:fixed;left:10px;top:10px;z-index:9;font:12px/1.4 monospace;background:rgba(0,0,0,.7);color:#9f9;padding:6px 8px;border-radius:8px;white-space:pre;pointer-events:none';
    document.body.appendChild(statsEl);
  }

  // ---------- adaptive resolution ----------
  const perf = { n: 0, slow: 0, lastChange: 0, lastRender: 0 };
  function trackPerf(now) {
    const interval = now - perf.lastRender;
    perf.lastRender = now;
    if (interval > 100) return;
    perf.n++;
    if (interval > 24) perf.slow++;
    if (perf.n < 60) return;
    if (perf.slow > 30 && pixelRatio > 0.6) {
      pixelRatio = Math.max(0.6, pixelRatio - 0.1);
      renderer.setPixelRatio(pixelRatio);
      perf.lastChange = now;
    } else if (perf.slow < 3 && pixelRatio < maxPR && now - perf.lastChange > 8000) {
      pixelRatio = Math.min(maxPR, pixelRatio + 0.05);
      renderer.setPixelRatio(pixelRatio);
      perf.lastChange = now;
    }
    perf.n = perf.slow = 0;
  }

  // ---------- main loop: draw only when something visible changed ----------
  let last = performance.now(), slowTick = 0, prevRendered = false;
  const camPos = new THREE.Vector3(), camFwd = new THREE.Vector3(), camUp = new THREE.Vector3();
  const lastCam = [NaN, NaN, NaN, NaN, NaN];
  const people = [];

  function loop(now) {
    requestAnimationFrame(loop);
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000));
    last = now;
    let moved = false;

    if (resized) {
      resized = false;
      renderer.setSize(window.innerWidth, window.innerHeight, false);
      camera.aspect = window.innerWidth / window.innerHeight;
      camera.updateProjectionMatrix();
      if (flat) screen.layoutPicture();
      forceScreen = true;
      moved = true;
    }

    const block = ui.typing || ui.anyDialog() || flat;
    const k = (c) => !block && keys.has(c);
    const input = {
      fwd: (k('KeyW') || k('ArrowUp') ? 1 : 0) - (k('KeyS') || k('ArrowDown') ? 1 : 0),
      strafe: (k('KeyD') ? 1 : 0) - (k('KeyA') ? 1 : 0),
      run: k('ShiftLeft') || k('ShiftRight')
    };
    if (player.update(dt, input)) moved = true;
    if (lookChanged) { lookChanged = false; moved = true; }

    if (zoom !== zoomTarget) {
      zoom = Math.abs(zoom - zoomTarget) < 0.002 ? zoomTarget : damp(zoom, zoomTarget, 9, dt);
      camera.zoom = zoom;
      camera.updateProjectionMatrix();
      moved = true;
    }

    people.length = 0;
    people.push(player.pos);
    for (const p of players.values()) people.push(p);
    if (doors.update(dt, people)) dirty = true;

    zone = zoneAt(player.pos.x, player.pos.y, player.pos.z);
    const open = doors.openness();
    const vis = visibleGroups(zone, open);
    const vk = vis.join(',');
    if (vk !== visKey) {
      visKey = vk;
      visSet.clear();
      for (const v of vis) visSet.add(v);
      for (const [name, g] of B.groups) g.visible = visSet.has(name);
      forceScreen = true;
      dirty = true;
    }

    // House lights fade over a few seconds.
    const lt = playback.state.lights ? 1 : 0;
    if (lightLevel !== lt) {
      lightLevel = lightLevel < 0 || Math.abs(lightLevel - lt) < 0.003 ? lt : damp(lightLevel, lt, 1.4, dt);
      for (const m of B.dimMaterials) {
        const f = m.userData.dimFloor + (1 - m.userData.dimFloor) * lightLevel;
        m.color.copy(m.userData.baseColor).multiplyScalar(f);
      }
      if (visSet.has('theater')) dirty = true;
    }

    const active = !!playback.movie && !playback.waitingForFile;
    if (active !== screen.active) {
      screen.setActive(active);
      forceScreen = true;
      dirty = true;
      if (!active && flat) toggleFlat(false);
    }
    screen.setWash(active ? lightLevel : 0);
    const glow = playback.playing && active ? 0.85 : 0;
    if (th.portGlow.material.opacity !== glow) {
      th.portGlow.material.opacity = glow;
      if (visSet.has('theater')) dirty = true;
    }

    // Any camera change (walking, looking, sitting, standing, teleports) redraws.
    const c = player.cam;
    if (c.x !== lastCam[0] || c.y !== lastCam[1] || c.z !== lastCam[2] || player.yaw !== lastCam[3] || player.pitch !== lastCam[4]) {
      lastCam[0] = c.x; lastCam[1] = c.y; lastCam[2] = c.z; lastCam[3] = player.yaw; lastCam[4] = player.pitch;
      camera.position.set(c.x, c.y, c.z);
      camera.rotation.set(player.pitch, player.yaw, 0);
      moved = true;
    }
    if (moved) dirty = true;

    if (avatars.update(now, visSet, lightLevel)) dirty = true;

    if (moved || mouse.moved) {
      mouse.moved = false;
      hover();
    }
    if (panel.update(visSet.has('booth') && Math.hypot(player.pos.x - PANEL.x, player.pos.z - PANEL.z) < 9)) dirty = true;

    // Audio follows your head; in video-only mode you hear the best seat in the house.
    if (flat) {
      const b = audio.bestSeat();
      audio.setListener(b, { x: 0, y: 0, z: 1 }, { x: 0, y: 1, z: 0 });
      audio.setZone('theater', open);
    } else {
      audio.setZone(zone, open);
      if (moved || dirty) {
        camera.updateMatrixWorld();
        camPos.setFromMatrixPosition(camera.matrixWorld);
        camFwd.set(0, 0, -1).applyQuaternion(camera.quaternion);
        camUp.set(0, 1, 0).applyQuaternion(camera.quaternion);
        audio.setListener(camPos, camFwd, camUp);
      }
    }

    sendPose(now, false);

    if (now - slowTick > 250) {
      slowTick = now;
      if (corr.marquee.draw(playback.movie ? playback.title : '') && visSet.has('corrE')) dirty = true;
      updateHint(now);
      updatePeople();
    }

    if (flat) { prevRendered = false; return; }
    if (dirty || forceScreen) {
      camera.updateMatrixWorld();
      screen.update(camera, window.innerWidth, window.innerHeight, visSet.has('theater'));
      forceScreen = false;
    }
    if (dirty) {
      dirty = false;
      renderer.render(scene, camera);
      renders++;
      if (prevRendered) trackPerf(now); else perf.lastRender = now;
      prevRendered = true;
    } else prevRendered = false;

    if (statsEl && now - statsAt > 500) {
      const i = renderer.info.render;
      statsEl.textContent = `zone ${zone}\ngroups ${visKey}\nrenders/s ${(renders * 1000 / (now - statsAt || 1)).toFixed(0)}\ndraw calls ${i.calls}  tris ${i.triangles}\npixel ratio ${pixelRatio.toFixed(2)}\nmerged meshes ${stats.draws}`;
      statsAt = now;
      renders = 0;
    }
  }

  function updateHint(now) {
    let h = '';
    if (!ui.isOpen('welcome')) {
      if (flat) h = 'Video only · press V to go back to the theater';
      else if (player.seat) h = now < seatHintUntil ? 'Space stands up · mouse wheel zooms in · H hides the bar' : '';
      else {
        const d = doors.nearest(player.pos, forward());
        if (d) h = d.open ? 'Press E to close the door' : 'Press E to open the door';
        else if (zone === 'booth' && Math.hypot(player.pos.x - PANEL.x, player.pos.z - PANEL.z) < 2.6) h = locked ? 'Aim at a button on the projector panel and click' : 'Click the buttons on the projector panel';
        else if (zone === 'theater' && player.pos.y > 0.3 && player.pos.x > AISLE.w.x1 && player.pos.x < AISLE.e.x0) h = 'Walk into a seat to sit down';
      }
    }
    ui.setHint(h);
  }

  let peopleKey = '';
  function updatePeople() {
    if (!net.connected) {
      if (peopleKey) { peopleKey = ''; ui.setPeople([]); }
      return;
    }
    const where = (p) => {
      if (p.seat >= 0 && th.seats[p.seat]) return seatName(th.seats[p.seat]).replace('Row ', '').replace(', seat ', '');
      return ZONE_NAMES[zoneAt(p.x, p.y, p.z)];
    };
    const list = [{ name: me.name, color: me.color, me: true, where: player.seat ? where({ seat: player.seat.id }) : ZONE_NAMES[zone] }];
    for (const p of players.values()) list.push({ name: p.name, color: p.color, where: where(p) });
    const key = JSON.stringify(list);
    if (key === peopleKey) return;
    peopleKey = key;
    ui.setPeople(list);
  }

  window.__atc = { renderer, scene, camera, player, B, stats, playback, doors, screen, audio, net, avatars, panel, toggleFlat, get zone() { return zone; }, get visible() { return visKey; } };

  // ---------- welcome ----------
  ui.setLoading(1, 'Ready');
  await nextFrame();
  ui.hideLoading();
  const info = await net.detect();
  const netText = info
    ? `<b>LAN server found.</b> ${info.players ? `${info.players} ${info.players === 1 ? 'person is' : 'people are'} inside.` : 'Nobody is inside yet.'} Everyone on this server watches together.`
    : '<b>Solo mode.</b> To watch together with others on your home network, run <b>Start ATC LAN Server.bat</b> on one computer and open the address it shows.';

  requestAnimationFrame(loop);
  const who = await ui.welcome(netText, !!info, () => { audio.ensure(); dirty = true; });
  me = who;
  if (info) {
    ui.setNet('Connecting…', false);
    try {
      await net.connect(who.name, who.color);
    } catch (err) {
      ui.setNet('Solo', false);
      ui.toast('Could not join the LAN room (' + err.message + '). Playing solo.', 7000);
    }
  }
}

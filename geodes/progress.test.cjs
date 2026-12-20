const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { test } = require('node:test');

const html = fs.readFileSync(path.join(__dirname, 'geodes.html'), 'utf8');
const gameScript = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/gi)]
  .map(match => match[1]).find(script => script.includes('function saveProgress()'));

function setup() {
  const arrays = [
    'geodes', 'rocks', 'shards', 'gems', 'particles', 'fireballs', 'meteors',
    'laserBeams', 'rockets', 'tractorBeams', 'shockwaves', 'pointPopups'
  ];
  const storage = new Map();
  const warnings = [];
  const values = {
    score: 1250, missed: 3, runTime: 42, rocketCount: 2, rocketArmed: true, geodesCracked: 101,
    spawnTimer: 400, rockTimer: 200, fireballTimer: 1000, meteorTimer: 12, meteorInterval: 30,
    laserHeat: 25, laserHeatUpdatedAt: 41, lastLaserShotAt: -Infinity,
    laserOverheatedUntil: 0, laserWarningArmed: true, running: true, paused: false,
    progressSaveTimer: 0, progressSaveWarningShown: false, pointers: new Map(), hoverTarget: null,
    updateHUD() {}, refreshPlayfield() {},
    localStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, String(value)),
      removeItem: key => storage.delete(key)
    }
  };
  for (const name of arrays) values[name] = [];
  values.geodes.push({ x: 120, y: 240, r: 20, phase: 'down' });
  values.rockets.push({ x: 130, y: 250, tx: 160, ty: 280, speed: 560 });
  const context = vm.createContext({
    ...values, console: { warn: (...args) => warnings.push(args) },
    clearTimeout, Number, Object, Array, JSON
  });
  vm.runInContext(`const GEO_PROGRESS_KEY = 'geodes-progress';
    const GEO_PROGRESS_VERSION = 1;
    const savedEntityLists = { ${arrays.join(', ')} };`, context);
  for (const name of ['saveProgress', 'loadProgress', 'clearSavedProgress']) {
    const code = gameScript.match(new RegExp(`function ${name}\\([^)]*\\) \\{[\\s\\S]*?\\n        \\}`))[0];
    vm.runInContext(code, context);
  }
  return { context, storage, warnings };
}

test('saved runs restore score, ammo, timers, hazards and projectiles', () => {
  const { context, storage } = setup();
  assert.equal(vm.runInContext('saveProgress()', context), true);
  const checkpoint = storage.get('geodes-progress');
  assert.ok(checkpoint);

  Object.assign(context, {
    score: 0, missed: 0, runTime: 0, rocketCount: 0, rocketArmed: false,
    geodesCracked: 0, spawnTimer: 0, rockTimer: 0, fireballTimer: 0, meteorTimer: 0,
    meteorInterval: 0, laserHeat: 0, laserHeatUpdatedAt: 0, lastLaserShotAt: 0,
    laserOverheatedUntil: 0, laserWarningArmed: false
  });
  context.geodes.length = 0;
  context.rockets.length = 0;
  context.localStorage.setItem('geodes-progress', checkpoint);

  assert.equal(vm.runInContext('loadProgress()', context), true);
  assert.deepEqual(
    JSON.parse(JSON.stringify(vm.runInContext(`[
      score, missed, runTime, rocketCount, rocketArmed, geodesCracked,
      spawnTimer, rockTimer, fireballTimer, meteorTimer, meteorInterval,
      laserHeat, laserHeatUpdatedAt, lastLaserShotAt, laserOverheatedUntil,
      laserWarningArmed, geodes.length, rockets.length
    ]`, context))),
    [1250, 3, 42, 2, true, 101, 400, 200, 1000, 12, 30, 25, 41, null, 0, true, 1, 1]
  );
  assert.equal(vm.runInContext('lastLaserShotAt', context), -Infinity);
  assert.equal(vm.runInContext('running || paused', context), false, 'restored runs wait for Continue');
});

test('idle runs are not saved and invalid checkpoints are removed', () => {
  const { context, storage, warnings } = setup();
  context.running = false;
  assert.equal(vm.runInContext('saveProgress()', context), false);
  assert.equal(storage.has('geodes-progress'), false);

  storage.set('geodes-progress', JSON.stringify({ version: 99 }));
  assert.equal(vm.runInContext('loadProgress()', context), false);
  assert.equal(storage.has('geodes-progress'), false);
  assert.equal(warnings.length, 1);
});

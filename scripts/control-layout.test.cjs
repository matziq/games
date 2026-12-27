const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const read = path => readFileSync(join(__dirname, '..', path), 'utf8');

test('arcade and runner action buttons are separate from menu buttons', () => {
  for (const [path, actionIds] of [
    ['arcade/breakout.html', ['left', 'right', 'fire']],
    ['arcade/invaders.html', ['left', 'right', 'fire']],
    ['starline_sprint/index.html', ['jump']]
  ]) {
    const html = read(path);
    const actions = html.match(/<div class="controls" role="group" aria-label="Game controls">([\s\S]*?)<\/div>/);
    const menu = html.match(/<div class="controls menu-controls" role="group" aria-label="Game menu">([\s\S]*?)<\/div>/);
    assert.ok(actions && menu, path);
    for (const id of actionIds) {
      assert.match(actions[1], new RegExp(`id="${id}"`), path);
      assert.doesNotMatch(menu[1], new RegExp(`id="${id}"`), path);
    }
    for (const id of ['start', 'pause']) {
      assert.match(menu[1], new RegExp(`id="${id}"`), path);
      assert.doesNotMatch(actions[1], new RegExp(`id="${id}"`), path);
    }
  }
});

test('maze and Bet ris retain a buffer between direction controls and menu actions', () => {
  const maze = read('arcade/maze.html');
  assert.match(maze, /class="pad" role="group" aria-label="Direction controls"[\s\S]*?<\/div>\s*<div class="controls menu-controls"/);
  assert.match(read('arcade/style.css'), /\.controls\.menu-controls\s*\{\s*margin-top:\s*24px\s*\}/);
  assert.match(read('starline_sprint/style.css'), /\.controls\.menu-controls\s*\{\s*margin-top:\s*24px\s*\}/);
  const betris = read('betris/betris.html');
  assert.match(betris, /#buttons\s*\{[^}]*margin-top:\s*24px/s);
  assert.match(betris, /@media \(max-height: 500px\) and \(orientation: landscape\)[\s\S]*?#game\s*\{[^}]*flex-direction:\s*column/);
  assert.match(betris, /@media \(max-height: 500px\) and \(orientation: landscape\)[\s\S]*?#board-wrap\s*\{[^}]*height:\s*100%/);
});

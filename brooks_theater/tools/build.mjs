#!/usr/bin/env node
// Builds index.html: bundles src/ with esbuild (run through npx, so nothing is installed into
// the project folder) and inlines the script and the font, giving one self-contained page that
// works from a double-click (solo) or from server.js (LAN).
//
//   node tools/build.mjs          minified build
//   node tools/build.mjs --dev    readable build with an inline source map
import { execFileSync, execSync } from 'node:child_process';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const dev = process.argv.includes('--dev');
const tmp = mkdtempSync(join(tmpdir(), 'atc-build-'));
const out = join(tmp, 'app.js');
const q = (s) => (/[\s"]/.test(s) ? `"${s}"` : s);

try {
  const args = [
    '--yes', 'esbuild@0.28.2', 'src/main.js', '--bundle', '--format=iife', '--target=es2020', '--charset=utf8',
    '--alias:three=./src/vendor/three/three.module.js', '--legal-comments=eof', q('--outfile=' + out),
    ...(dev ? ['--sourcemap=inline'] : ['--minify'])
  ];
  // npx is a .cmd file on Windows, which Node only starts through a shell (fixed arguments only).
  if (process.platform === 'win32') execSync('npx ' + args.join(' '), { cwd: root, stdio: 'inherit' });
  else execFileSync('npx', args, { cwd: root, stdio: 'inherit' });

  const js = readFileSync(out, 'utf8').replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
  const font = readFileSync(join(root, 'src', 'vendor', 'fredoka-latin.woff2')).toString('base64');
  const html = readFileSync(join(root, 'src', 'template.html'), 'utf8')
    .replace('__FONT_B64__', () => font)
    .replace('/*__APP_JS__*/', () => js);
  if (html.includes('__APP_JS__') || html.includes('__FONT_B64__')) throw new Error('Template placeholders were not replaced');
  writeFileSync(join(root, 'index.html'), html);
  console.log(`index.html written: ${(Buffer.byteLength(html) / 1024).toFixed(0)} KB${dev ? ' (dev)' : ''}`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}

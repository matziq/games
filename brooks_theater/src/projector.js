import * as THREE from 'three';
import { PANEL } from './config.js';
import { makeCanvas, font } from './textures.js';
import { fmtTime, clamp } from './util.js';

const W = 1024, H = 614;
const SEEK = { x: 40, y: 172, w: 944, h: 26 };
const VOL = { x: 150, y: 541, w: 724, h: 28 };
const BUTTONS = [
  { id: 'select', x: 40, y: 258, w: 340, h: 100, label: 'SELECT MOVIE' },
  { id: 'play', x: 400, y: 258, w: 300, h: 100, label: 'PLAY' },
  { id: 'stop', x: 720, y: 258, w: 264, h: 100, label: 'STOP' },
  { id: 'back', x: 40, y: 376, w: 260, h: 90, label: '−10 SEC' },
  { id: 'fwd', x: 320, y: 376, w: 260, h: 90, label: '+30 SEC' },
  { id: 'lights', x: 600, y: 376, w: 384, h: 90, label: 'LIGHTS' },
  { id: 'volDown', x: 40, y: 522, w: 90, h: 66, label: '−' },
  { id: 'volUp', x: 894, y: 522, w: 90, h: 66, label: '+' },
  { id: 'seek', ...SEEK, y: SEEK.y - 14, h: SEEK.h + 28 },
  { id: 'vol', ...VOL, y: VOL.y - 14, h: VOL.h + 28 }
];

// The touch panel on the back of the digital projector in the booth. It is a canvas texture
// that is only redrawn when something it shows changes.
export class ProjectorPanel {
  constructor({ group, playback, onSelect }) {
    this.pb = playback;
    this.onSelect = onSelect;
    const { c, g } = makeCanvas(W, H);
    this.c = c;
    this.g = g;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(PANEL.w, PANEL.h), new THREE.MeshBasicMaterial({ map: this.tex }));
    this.mesh.position.set(PANEL.x, PANEL.y, PANEL.z);
    this.mesh.rotation.set(-PANEL.tilt, Math.PI, 0, 'YXZ');
    this.mesh.name = 'projectorPanel';
    group.add(this.mesh);
    this.hover = null;
    this.sig = '';
    this.draw();
  }

  _hit(uv) {
    if (!uv) return null;
    const x = uv.x * W, y = (1 - uv.y) * H;
    for (const b of BUTTONS) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return { b, fx: clamp((x - b.x) / b.w, 0, 1) };
    }
    return null;
  }

  setHover(uv) {
    const h = this._hit(uv);
    this.hover = h ? h.b.id : null;
  }

  click(uv) {
    const h = this._hit(uv);
    if (!h) return false;
    const pb = this.pb;
    switch (h.b.id) {
      case 'select': this.onSelect(); break;
      case 'play': pb.toggle(); break;
      case 'stop': pb.stop(); break;
      case 'back': pb.seekBy(-10); break;
      case 'fwd': pb.seekBy(30); break;
      case 'lights': pb.toggleLights(); break;
      case 'volDown': pb.setHouseVolume(Math.round((pb.state.volume - 0.1) * 10) / 10); break;
      case 'volUp': pb.setHouseVolume(Math.round((pb.state.volume + 0.1) * 10) / 10); break;
      case 'seek': {
        const fx = clamp((uv.x * W - SEEK.x) / SEEK.w, 0, 1);
        if (pb.duration()) pb.seekTo(fx * pb.duration());
        break;
      }
      case 'vol': pb.setHouseVolume(clamp((uv.x * W - VOL.x) / VOL.w, 0, 1)); break;
    }
    return true;
  }

  // Returns true when the texture changed and the scene needs a redraw.
  update(visible) {
    if (!visible) return false;
    const pb = this.pb;
    const sig = [pb.title, pb.playing, Math.floor(pb.time()), Math.floor(pb.duration()), pb.state.lights,
      Math.round(pb.state.volume * 100), this.hover, !!pb.waitingForFile].join('|');
    if (sig === this.sig) return false;
    this.sig = sig;
    this.draw();
    return true;
  }

  draw() {
    const g = this.g, pb = this.pb;
    const has = !!pb.movie;
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#0d1428');
    bg.addColorStop(1, '#04060c');
    g.fillStyle = bg;
    g.fillRect(0, 0, W, H);

    g.fillStyle = '#121c38';
    g.fillRect(0, 0, W, 64);
    g.fillStyle = '#2f8cff';
    g.fillRect(0, 62, W, 3);
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.font = font(700, 30);
    g.fillStyle = '#ffffff';
    g.fillText('ATC DIGITAL CINEMA', 40, 33);
    const status = !has ? 'STANDBY' : pb.waitingForFile ? 'WAITING' : pb.playing ? 'PLAYING' : 'PAUSED';
    const sc = { STANDBY: '#6b7894', WAITING: '#ffb020', PLAYING: '#39d98a', PAUSED: '#ffc94a' }[status];
    g.font = font(600, 22);
    const tw = g.measureText(status).width;
    g.fillStyle = sc;
    g.beginPath();
    g.roundRect(984 - tw - 40, 15, tw + 40, 36, 18);
    g.fill();
    g.fillStyle = '#0b0f1c';
    g.textAlign = 'center';
    g.fillText(status, 984 - (tw + 40) / 2, 34);
    g.textAlign = 'right';
    g.fillStyle = '#8ea2c8';
    g.fillText('THEATRE 1', 984 - tw - 60, 34);

    g.textAlign = 'left';
    g.font = font(600, 20);
    g.fillStyle = '#8ea2c8';
    g.fillText(has ? 'NOW LOADED' : 'NO MOVIE LOADED', 40, 94);
    let size = 44;
    const title = has ? pb.title : 'Press SELECT MOVIE to choose one';
    g.font = font(700, size);
    while (g.measureText(title).width > 944 && size > 22) g.font = font(700, (size -= 2));
    g.fillStyle = has ? '#ffffff' : '#c9d3e6';
    g.fillText(title, 40, 134);

    const dur = pb.duration(), t = pb.time();
    const f = dur ? clamp(t / dur, 0, 1) : 0;
    this._bar(SEEK, f, '#2f8cff', this.hover === 'seek');
    g.font = font(600, 26);
    g.fillStyle = '#e8eefc';
    g.textAlign = 'left';
    g.fillText(fmtTime(t), SEEK.x, 228);
    g.textAlign = 'right';
    g.fillStyle = '#8ea2c8';
    g.fillText(dur ? fmtTime(dur) : '--:--', SEEK.x + SEEK.w, 228);

    for (const b of BUTTONS) {
      if (b.id === 'seek' || b.id === 'vol') continue;
      const disabled = !has && b.id !== 'select' && b.id !== 'lights' && b.id !== 'volDown' && b.id !== 'volUp';
      let label = b.label, accent = '#2a3658';
      if (b.id === 'play') { label = pb.playing ? 'PAUSE' : 'PLAY'; accent = '#1f6fe0'; }
      if (b.id === 'select') accent = '#b3202c';
      if (b.id === 'lights') { label = 'LIGHTS ' + (pb.state.lights ? 'ON' : 'OFF'); accent = pb.state.lights ? '#a8781a' : '#2a3658'; }
      this._button(b, label, accent, this.hover === b.id && !disabled, disabled);
    }

    g.font = font(600, 20);
    g.textAlign = 'left';
    g.fillStyle = '#8ea2c8';
    g.fillText('HOUSE VOLUME', 150, 508);
    g.textAlign = 'right';
    g.fillText(Math.round(pb.state.volume * 100) + '%', VOL.x + VOL.w, 508);
    this._bar(VOL, pb.state.volume, '#39d98a', this.hover === 'vol');
    this.tex.needsUpdate = true;
  }

  _bar(r, f, color, hot) {
    const g = this.g;
    g.fillStyle = hot ? '#26314f' : '#1a2238';
    g.beginPath();
    g.roundRect(r.x, r.y, r.w, r.h, r.h / 2);
    g.fill();
    if (f > 0) {
      g.fillStyle = color;
      g.beginPath();
      g.roundRect(r.x, r.y, Math.max(r.h, r.w * f), r.h, r.h / 2);
      g.fill();
    }
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(r.x + Math.max(r.h / 2, r.w * f), r.y + r.h / 2, r.h * 0.72, 0, Math.PI * 2);
    g.fill();
  }

  _button(b, label, accent, hot, disabled) {
    const g = this.g;
    g.save();
    g.globalAlpha = disabled ? 0.35 : 1;
    g.fillStyle = hot ? '#3b4a78' : accent;
    g.beginPath();
    g.roundRect(b.x, b.y, b.w, b.h, 18);
    g.fill();
    if (hot) {
      g.lineWidth = 4;
      g.strokeStyle = '#9cc8ff';
      g.stroke();
    }
    const cx = b.x + b.w / 2, cy = b.y + b.h / 2;
    g.fillStyle = '#ffffff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = font(700, b.h > 80 ? 32 : 40);
    if (b.id === 'play' || b.id === 'stop') {
      const tw = g.measureText(label).width;
      const ix = cx - (tw + 46) / 2;
      g.beginPath();
      if (b.id === 'stop') g.rect(ix, cy - 14, 28, 28);
      else if (label === 'PLAY') { g.moveTo(ix, cy - 17); g.lineTo(ix + 28, cy); g.lineTo(ix, cy + 17); g.closePath(); }
      else { g.rect(ix, cy - 16, 10, 32); g.rect(ix + 18, cy - 16, 10, 32); }
      g.fill();
      g.textAlign = 'left';
      g.fillText(label, ix + 46, cy + 2);
    } else g.fillText(label, cx, cy + 2);
    g.restore();
  }
}

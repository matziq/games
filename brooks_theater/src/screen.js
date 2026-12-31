import * as THREE from 'three';
import { SCREEN, TH } from './config.js';

// The movie is never drawn by WebGL. A normal <video> element sits in a CSS 3D layer behind the
// transparent canvas and is transformed to line up exactly with the screen. The screen mesh
// punches a transparent hole in the canvas, so seats, heads and door frames in front of the
// screen still cover the picture correctly. The browser's video compositor presents frames on
// its own, so the 3D scene does not have to redraw for every movie frame.
const PX = 100; // CSS pixels per meter on the screen element
const OVERSCAN = 1.02; // the element is slightly larger than the hole so its edges stay hidden
const CROP_SRC_PX = 2; // source pixels trimmed from each picture edge (decoder padding specks)

function eps(v) { return Math.abs(v) < 1e-10 ? 0 : v; }

export class Screen {
  constructor({ B, group, video, stage, camEl, screenEl, picEl, washEl, subsEl }) {
    this.video = video;
    this.stage = stage;
    this.camEl = camEl;
    this.screenEl = screenEl;
    this.picEl = picEl;
    this.washEl = washEl;
    this.subsEl = subsEl;
    this.active = false; // a movie is loaded
    this.layerOn = false; // the DOM layer is currently shown in 3D
    this.flat = false; // video-only mode
    this.cache = { fov: null, cam: '', w: 0, h: 0, wash: -1 };

    const geo = new THREE.PlaneGeometry(SCREEN.w, SCREEN.h);
    const n = geo.attributes.position.count;
    geo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(0.82), 3));
    this.offMat = B.material('th.screenOff');
    this.holeMat = new THREE.ShaderMaterial({
      vertexShader: 'void main(){gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
      fragmentShader: 'void main(){gl_FragColor=vec4(0.0);}',
      blending: THREE.NoBlending
    });
    this.mesh = new THREE.Mesh(geo, this.offMat);
    this.mesh.position.set(TH.cx, SCREEN.y0 + SCREEN.h / 2, SCREEN.z);
    this.mesh.rotation.y = Math.PI;
    this.mesh.updateMatrixWorld(true);
    group.add(this.mesh);

    const W = SCREEN.w * PX, H = SCREEN.h * PX;
    this.W = W; this.H = H;
    screenEl.style.width = W + 'px';
    screenEl.style.height = H + 'px';
    const m = new THREE.Matrix4().compose(
      this.mesh.position, this.mesh.quaternion, new THREE.Vector3(OVERSCAN / PX, OVERSCAN / PX, 1 / PX));
    const e = m.elements;
    this.objTransform = 'translate(-50%,-50%)matrix3d(' + [
      e[0], e[1], e[2], e[3], -e[4], -e[5], -e[6], -e[7], e[8], e[9], e[10], e[11], e[12], e[13], e[14], e[15]
    ].map(eps).join(',') + ')';
    screenEl.style.transform = this.objTransform;
    this._corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sy]) =>
      new THREE.Vector3(sx * SCREEN.w / 2, sy * SCREEN.h / 2, 0).applyMatrix4(this.mesh.matrixWorld));
    this._v = new THREE.Vector3();
    video.addEventListener('loadedmetadata', () => this.layoutPicture());
    video.addEventListener('resize', () => this.layoutPicture());
    this.layoutPicture();
    this._setLayer(false);
  }

  setActive(on) {
    this.active = on;
    this.mesh.material = on ? this.holeMat : this.offMat;
    if (!on) this._setLayer(false);
  }

  _setLayer(on) {
    this.layerOn = on;
    const vis = on || this.flat ? 'visible' : 'hidden';
    if (this.cache.vis !== vis) {
      this.stage.style.visibility = vis;
      this.cache.vis = vis;
    }
  }

  // Fits the picture (object-fit: contain) inside a box, then trims a few source pixels from
  // each edge of the picture itself, whatever its aspect ratio.
  layoutPicture() {
    const boxW = this.flat ? window.innerWidth : this.W;
    const boxH = this.flat ? window.innerHeight : this.H;
    const vw = this.video.videoWidth || 16, vh = this.video.videoHeight || 9;
    const a = vw / vh;
    let w = boxW, h = boxW / a;
    if (h > boxH) { h = boxH; w = boxH * a; }
    const cx = Math.max(1, (CROP_SRC_PX * w) / vw), cy = Math.max(1, (CROP_SRC_PX * h) / vh);
    const left = (boxW - w) / 2, top = (boxH - h) / 2;
    const ps = this.picEl.style;
    ps.left = left + cx + 'px';
    ps.top = top + cy + 'px';
    ps.width = Math.max(0, w - 2 * cx) + 'px';
    ps.height = Math.max(0, h - 2 * cy) + 'px';
    const vs = this.video.style;
    vs.left = -cx + 'px';
    vs.top = -cy + 'px';
    vs.width = w + 'px';
    vs.height = h + 'px';
    const ss = this.subsEl.style;
    const fs = Math.max(14, h * 0.052);
    ss.left = left + 'px';
    ss.width = w + 'px';
    ss.bottom = boxH - (top + h) + h * 0.06 + 'px';
    ss.fontSize = fs + 'px';
  }

  setFlat(on) {
    this.flat = on;
    this.stage.classList.toggle('flat', on);
    this.screenEl.style.transform = on ? 'none' : this.objTransform;
    if (on) {
      this.screenEl.style.width = '100%';
      this.screenEl.style.height = '100%';
      this.camEl.style.transform = 'none';
      this.stage.style.perspective = 'none';
      this.cache.cam = '';
      this.cache.fov = null;
    } else {
      this.screenEl.style.width = this.W + 'px';
      this.screenEl.style.height = this.H + 'px';
    }
    this.layoutPicture();
    this._setLayer(this.layerOn);
  }

  // Washes the picture out while the house lights are up.
  setWash(level) {
    const v = Math.round(level * 100) / 100;
    if (v === this.cache.wash) return;
    this.cache.wash = v;
    this.washEl.style.opacity = String(0.42 * v);
  }

  // Called after the camera moves. groupVisible: the theater group is drawn this frame.
  update(camera, width, height, groupVisible) {
    if (this.flat) return;
    let show = this.active && groupVisible;
    if (show) {
      camera.updateMatrixWorld();
      let front = 0;
      const inv = camera.matrixWorldInverse;
      for (const c of this._corners) if (this._v.copy(c).applyMatrix4(inv).z < -0.05) front++;
      show = front > 0;
    }
    this._setLayer(show);
    if (!show) return;
    const hh = height / 2, wh = width / 2;
    const fov = camera.projectionMatrix.elements[5] * hh;
    if (this.cache.fov !== fov) {
      this.stage.style.perspective = fov + 'px';
      this.cache.fov = fov;
    }
    const e = camera.matrixWorldInverse.elements;
    const t = 'translateZ(' + fov + 'px)matrix3d(' + [
      e[0], -e[1], e[2], e[3], e[4], -e[5], e[6], e[7], e[8], -e[9], e[10], e[11], e[12], -e[13], e[14], e[15]
    ].map(eps).join(',') + ')translate(' + wh + 'px,' + hh + 'px)';
    if (t !== this.cache.cam) {
      this.camEl.style.transform = t;
      this.cache.cam = t;
    }
  }
}

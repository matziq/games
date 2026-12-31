import { SPEAKERS, TH, seatZ, rowY, EYE_SEAT } from './config.js';
import { clamp } from './util.js';

// Muffling and level per listener zone: [lowpass Hz, gain].
const ZONE_MIX = {
  theater: [20000, 1],
  tunnel: [9000, 0.72],
  booth: [5200, 0.5],
  stair: [650, 0.07],
  corrOpen: [2300, 0.3],
  corrClosed: [380, 0.09],
  silent: [300, 0]
};

function avg(list) {
  const o = [0, 0, 0];
  for (const p of list) { o[0] += p[0] / list.length; o[1] += p[1] / list.length; o[2] += p[2] / list.length; }
  return o;
}

function impulse(ctx, seconds, decay) {
  const rate = ctx.sampleRate, len = Math.floor(rate * seconds);
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let seed = 1234 + ch * 777;
    for (let i = 0; i < len; i++) {
      seed = (seed * 16807) % 2147483647;
      const n = (seed / 2147483647) * 2 - 1;
      const t = i / len;
      const early = i < rate * 0.08 && (i % Math.floor(rate * 0.011)) < 6 ? 0.5 : 0;
      d[i] = (n * 0.9 + early) * Math.pow(1 - t, decay) * (t < 0.004 ? t / 0.004 : 1);
    }
  }
  return buf;
}

export class AudioEngine {
  constructor(video) {
    this.video = video;
    this.ctx = null;
    this.personal = 0.8;
    this.house = 0.8;
    this.surroundSeen = false;
    this.zoneKey = 'silent';
  }

  // Must run inside a user gesture the first time.
  ensure() {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = new AC({ latencyHint: 'playback' });
    this.ctx = ctx;
    const src = ctx.createMediaElementSource(this.video);
    const up = ctx.createGain();
    up.channelCount = 6;
    up.channelCountMode = 'explicit';
    up.channelInterpretation = 'speakers';
    src.connect(up);
    const split = ctx.createChannelSplitter(6);
    up.connect(split);

    const bus = ctx.createGain();
    const panner = (p) => {
      const n = ctx.createPanner();
      n.panningModel = 'HRTF';
      n.distanceModel = 'inverse';
      n.refDistance = 4.5;
      n.rolloffFactor = 0.6;
      n.maxDistance = 120;
      if (n.positionX) {
        n.positionX.value = p[0]; n.positionY.value = p[1]; n.positionZ.value = p[2];
      } else n.setPosition(p[0], p[1], p[2]);
      n.connect(bus);
      return n;
    };
    const chan = (index, gain, targets) => {
      const g = ctx.createGain();
      g.gain.value = gain;
      split.connect(g, index);
      for (const t of targets) g.connect(t);
      return g;
    };
    chan(0, 1, [panner(SPEAKERS.L)]);
    chan(1, 1, [panner(SPEAKERS.R)]);
    chan(2, 1.26, [panner(SPEAKERS.C)]);
    const lfeLP = ctx.createBiquadFilter();
    lfeLP.type = 'lowpass';
    lfeLP.frequency.value = 120;
    chan(3, 1.5, [lfeLP]);
    lfeLP.connect(panner(SPEAKERS.LFE));
    const sl = [panner(avg(SPEAKERS.SL.slice(0, 2))), panner(avg(SPEAKERS.SL.slice(2))), panner(avg(SPEAKERS.BL))];
    const sr = [panner(avg(SPEAKERS.SR.slice(0, 2))), panner(avg(SPEAKERS.SR.slice(2))), panner(avg(SPEAKERS.BR))];
    const slIn = ctx.createGain(), srIn = ctx.createGain();
    for (const p of sl) { const g = ctx.createGain(); g.gain.value = 0.62; slIn.connect(g); g.connect(p); }
    for (const p of sr) { const g = ctx.createGain(); g.gain.value = 0.62; srIn.connect(g); g.connect(p); }
    split.connect(slIn, 4);
    split.connect(srIn, 5);

    // Stereo sources get a soft, delayed and darkened copy in the surrounds for envelopment.
    this.ambient = ctx.createGain();
    this.ambient.gain.value = 0.32;
    for (const [idx, dest, ms] of [[0, slIn, 17], [1, srIn, 23]]) {
      const d = ctx.createDelay(0.1);
      d.delayTime.value = ms / 1000;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 5500;
      split.connect(d, idx);
      d.connect(lp);
      lp.connect(this.ambient);
      this.ambient.connect(dest);
    }
    this.analysers = [2, 4, 5].map((i) => {
      const a = ctx.createAnalyser();
      a.fftSize = 512;
      split.connect(a, i);
      return a;
    });
    this._buf = new Float32Array(512);

    const shelf = ctx.createBiquadFilter();
    shelf.type = 'lowshelf';
    shelf.frequency.value = 110;
    shelf.gain.value = 4;
    bus.connect(shelf);
    const verb = ctx.createConvolver();
    verb.buffer = impulse(ctx, 1.35, 3.2);
    const wet = ctx.createGain();
    wet.gain.value = 0.14;
    bus.connect(verb);
    verb.connect(wet);
    this.master = ctx.createGain();
    shelf.connect(this.master);
    wet.connect(this.master);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -4;
    limiter.knee.value = 2;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.18;
    this.master.connect(limiter);
    this.zoneLP = ctx.createBiquadFilter();
    this.zoneLP.type = 'lowpass';
    this.zoneLP.Q.value = 0.5;
    this.zoneGain = ctx.createGain();
    limiter.connect(this.zoneLP);
    this.zoneLP.connect(this.zoneGain);
    this.zoneGain.connect(ctx.destination);
    const [f, g] = ZONE_MIX[this.zoneKey];
    this.zoneLP.frequency.value = f;
    this.zoneGain.gain.value = g;
    this._applyVolume(true);
    this._detectTimer = setInterval(() => this._detect(), 900);
  }

  _detect() {
    if (!this.ctx || this.surroundSeen || this.video.paused) return;
    for (const a of this.analysers) {
      a.getFloatTimeDomainData(this._buf);
      let s = 0;
      for (let i = 0; i < this._buf.length; i++) s += this._buf[i] * this._buf[i];
      if (s / this._buf.length > 1e-7) {
        this.surroundSeen = true;
        this.ambient.gain.setTargetAtTime(0, this.ctx.currentTime, 0.3);
        return;
      }
    }
  }

  newSource() {
    this.surroundSeen = false;
    if (this.ambient) this.ambient.gain.setTargetAtTime(0.32, this.ctx.currentTime, 0.1);
  }

  setVolumes(personal, house) {
    if (personal != null) this.personal = clamp(personal, 0, 1);
    if (house != null) this.house = clamp(house, 0, 1);
    this._applyVolume(false);
  }

  _applyVolume(now) {
    if (!this.ctx) return;
    const v = this.personal * this.personal * this.house * 2.2;
    if (now) this.master.gain.value = v;
    else this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05);
  }

  // zone: listener zone; doors: openness map.
  setZone(zone, doors) {
    let key;
    if (zone === 'theater' || zone === 'tunnel' || zone === 'booth' || zone === 'stair') key = zone;
    else if (zone === 'corrE') key = doors.thW || doors.thE ? 'corrOpen' : 'corrClosed';
    else key = 'silent';
    if (key === this.zoneKey) return;
    this.zoneKey = key;
    if (!this.ctx) return;
    const [f, g] = ZONE_MIX[key];
    const t = this.ctx.currentTime;
    this.zoneLP.frequency.setTargetAtTime(f, t, 0.18);
    this.zoneGain.gain.setTargetAtTime(g, t, 0.18);
  }

  setListener(pos, fwd, up) {
    if (!this.ctx) return;
    const L = this.ctx.listener;
    if (L.positionX) {
      const t = this.ctx.currentTime;
      L.positionX.setTargetAtTime(pos.x, t, 0.02);
      L.positionY.setTargetAtTime(pos.y, t, 0.02);
      L.positionZ.setTargetAtTime(pos.z, t, 0.02);
      L.forwardX.setTargetAtTime(fwd.x, t, 0.02);
      L.forwardY.setTargetAtTime(fwd.y, t, 0.02);
      L.forwardZ.setTargetAtTime(fwd.z, t, 0.02);
      L.upX.setTargetAtTime(up.x, t, 0.02);
      L.upY.setTargetAtTime(up.y, t, 0.02);
      L.upZ.setTargetAtTime(up.z, t, 0.02);
    } else {
      L.setPosition(pos.x, pos.y, pos.z);
      L.setOrientation(fwd.x, fwd.y, fwd.z, up.x, up.y, up.z);
    }
  }

  // Video-only mode listens from the best seat in the house.
  bestSeat() {
    return { x: TH.cx, y: rowY(4) + EYE_SEAT, z: seatZ(4) - 0.12 };
  }
}

/**
 * Synthesised sound effects (no audio files): Web Audio noise and oscillators.
 * Sounds only play when enabled in settings; the AudioContext is created on first use,
 * which always follows a user action (a drop, a click).
 */

import { store } from '../state/store';

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;

function audio(): AudioContext | null {
  if (!store.get().settings.sound) return null;
  try {
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function noiseBuffer(ac: AudioContext): AudioBuffer {
  if (noise && noise.sampleRate === ac.sampleRate) return noise;
  const len = Math.floor(ac.sampleRate * 2);
  noise = ac.createBuffer(1, len, ac.sampleRate);
  const data = noise.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  return noise;
}

/** Filtered noise with an attack/decay envelope. */
function hiss(ac: AudioContext, at: number, duration: number, level: number, freq: number): void {
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer(ac);
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const band = ac.createBiquadFilter();
  band.type = 'bandpass';
  band.frequency.setValueAtTime(freq, at);
  band.frequency.exponentialRampToValueAtTime(freq * 0.55, at + duration);
  band.Q.value = 0.8;
  const high = ac.createBiquadFilter();
  high.type = 'highpass';
  high.frequency.value = 900;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(level, at + 0.015);
  gain.gain.exponentialRampToValueAtTime(level * 0.35, at + duration * 0.3);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
  src.connect(band).connect(high).connect(gain).connect(ac.destination);
  src.start(at, Math.random());
  src.stop(at + duration + 0.05);
}

/** A short low thump, like a tiny component popping. */
function pop(ac: AudioContext, at: number, level: number): void {
  const osc = ac.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(160, at);
  osc.frequency.exponentialRampToValueAtTime(45, at + 0.09);
  const gain = ac.createGain();
  gain.gain.setValueAtTime(level, at);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.12);
  osc.connect(gain).connect(ac.destination);
  osc.start(at);
  osc.stop(at + 0.15);
}

/** A component burning out: a pop, then a sizzling hiss with a few crackles. */
export function playBurn(): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  pop(ac, t, 0.5);
  hiss(ac, t + 0.02, 1.4, 0.32, 4200);
  for (let i = 0; i < 4; i++) hiss(ac, t + 0.12 + Math.random() * 0.8, 0.05, 0.25, 2500 + Math.random() * 2000);
}

/** The meter's fuse blowing: a sharp snap and a brief hiss. */
export function playFuse(): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.01;
  pop(ac, t, 0.35);
  hiss(ac, t, 0.35, 0.22, 5000);
}

/** A valve letting the air of a cylinder out through its silencer. */
export function playAir(): void {
  const ac = audio();
  if (!ac) return;
  hiss(ac, ac.currentTime + 0.005, 0.22, 0.12, 3800);
}

/** The dial clicking into a position. */
export function playClick(): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  hiss(ac, t, 0.03, 0.12, 3000);
}

/** The meter's continuity beep: a short, piercing square tone. */
export function playBeep(): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.005;
  const osc = ac.createOscillator();
  osc.type = 'square';
  osc.frequency.value = 2700;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(0.05, t + 0.01);
  gain.gain.setValueAtTime(0.05, t + 0.32);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.36);
  osc.connect(gain).connect(ac.destination);
  osc.start(t);
  osc.stop(t + 0.4);
}

/** Success: a soft three-note bell, rising (C, E, G). */
export function playChime(): void {
  const ac = audio();
  if (!ac) return;
  const t = ac.currentTime + 0.02;
  [1046.5, 1318.5, 1568].forEach((f, i) => {
    const at = t + i * 0.11;
    for (const [mult, level] of [[1, 0.16], [2.76, 0.03]] as const) {
      // A sine with a quieter inharmonic overtone sounds like a small bell.
      const osc = ac.createOscillator();
      osc.type = 'sine';
      osc.frequency.value = f * mult;
      const gain = ac.createGain();
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(level, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + (mult === 1 ? 1.1 : 0.4));
      osc.connect(gain).connect(ac.destination);
      osc.start(at);
      osc.stop(at + 1.2);
    }
  });
}

/** The electric bell, while it rings. */
let bell: { ac: AudioContext; src: AudioBufferSourceNode; out: GainNode } | null = null;
let bellSound: AudioBuffer | null = null;

/** Half a second of a hammer beating a metal bell 20 times a second. Every tone fits in whole, so it loops without a seam. */
function bellBuffer(ac: AudioContext): AudioBuffer {
  if (bellSound && bellSound.sampleRate === ac.sampleRate) return bellSound;
  const len = Math.round(ac.sampleRate / 2);
  bellSound = ac.createBuffer(1, len, ac.sampleRate);
  const data = bellSound.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const at = i / ac.sampleRate;
    const hit = at % 0.05;
    const beat = Math.min(1, hit / 0.0015) * (0.25 + 0.75 * Math.exp(-hit / 0.018));
    let v = 0;
    for (const [f, a] of [[1860, 0.5], [2794, 0.3], [4438, 0.25], [6122, 0.12]]) v += a * Math.sin(2 * Math.PI * f * at);
    data[i] = v * beat;
  }
  return bellSound;
}

/** An electric doorbell: rings for as long as it is on, then dies away. */
export function setBell(on: boolean): void {
  if (!on || !store.get().settings.sound) {
    if (!bell) return;
    const { ac, src, out } = bell;
    bell = null;
    const at = ac.currentTime;
    out.gain.cancelScheduledValues(at);
    out.gain.setTargetAtTime(0, at, 0.08);
    src.stop(at + 0.5);
    return;
  }
  if (bell) return;
  const ac = audio();
  if (!ac) return;
  const src = ac.createBufferSource();
  src.buffer = bellBuffer(ac);
  src.loop = true;
  const out = ac.createGain();
  out.gain.value = 0.12;
  src.connect(out).connect(ac.destination);
  src.start();
  bell = { ac, src, out };
}

/** The running motor's hum, while one is on: its nodes, to ramp down and stop. */
let hum: { stop(): void; level(n: number): void } | null = null;

/**
 * A small motor (a pump) humming while it runs: the 100 Hz buzz of a mains motor, its 50 Hz
 * body and some fan noise. It spins up when the first motor starts and runs down when the last
 * stops; n is how many run.
 */
export function setMotorHum(n: number): void {
  const ac = n > 0 ? audio() : ctx;
  if (n <= 0 || !ac || !store.get().settings.sound) {
    hum?.stop();
    hum = null;
    return;
  }
  if (hum) {
    hum.level(n);
    return;
  }
  const t = ac.currentTime + 0.01;
  const out = ac.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.connect(ac.destination);
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 420;
  lp.connect(out);
  const buzz = ac.createOscillator();
  buzz.type = 'sawtooth';
  buzz.frequency.setValueAtTime(30, t);
  buzz.frequency.exponentialRampToValueAtTime(100, t + 0.7); // spins up
  const buzzGain = ac.createGain();
  buzzGain.gain.value = 0.5;
  buzz.connect(buzzGain).connect(lp);
  const body = ac.createOscillator();
  body.type = 'sine';
  body.frequency.setValueAtTime(15, t);
  body.frequency.exponentialRampToValueAtTime(50, t + 0.7);
  body.connect(lp);
  const fan = ac.createBufferSource();
  fan.buffer = noiseBuffer(ac);
  fan.loop = true;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 900;
  bp.Q.value = 0.8;
  const fanGain = ac.createGain();
  fanGain.gain.value = 0.25;
  fan.connect(bp).connect(fanGain).connect(out);
  const level = (k: number): void => {
    const at = ac.currentTime + 0.01;
    out.gain.cancelScheduledValues(at);
    out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), at);
    out.gain.exponentialRampToValueAtTime(Math.min(0.05 + 0.02 * (k - 1), 0.09), at + 0.6);
  };
  level(n);
  buzz.start(t);
  body.start(t);
  fan.start(t);
  hum = {
    level,
    stop() {
      const at = ac.currentTime + 0.01;
      out.gain.cancelScheduledValues(at);
      out.gain.setValueAtTime(Math.max(out.gain.value, 0.0001), at);
      out.gain.exponentialRampToValueAtTime(0.0001, at + 0.8); // runs down
      buzz.frequency.cancelScheduledValues(at);
      buzz.frequency.setValueAtTime(buzz.frequency.value, at);
      buzz.frequency.exponentialRampToValueAtTime(30, at + 0.8);
      for (const s of [buzz, body, fan]) s.stop(at + 0.85);
    },
  };
}

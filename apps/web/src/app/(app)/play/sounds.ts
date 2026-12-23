"use client";
/** Sounds made in the browser (no audio files). Low volume; the mute button and Calm mode turn them off. */

let ctx: AudioContext | null = null;
let enabled = true;
export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function beep(freq: number, dur: number, type: OscillatorType = "square", vol = 0.03, freq2?: number, delayMs = 0) {
  if (!enabled || typeof window === "undefined") return;
  setTimeout(() => {
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      ctx = ctx ?? new AC();
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = type;
      o.frequency.value = freq;
      if (freq2) o.frequency.linearRampToValueAtTime(freq2, ctx.currentTime + dur);
      g.gain.value = vol;
      g.gain.linearRampToValueAtTime(0, ctx.currentTime + dur);
      o.connect(g);
      g.connect(ctx.destination);
      o.start();
      o.stop(ctx.currentTime + dur);
    } catch {
      /* no audio available: fine */
    }
  }, delayMs);
}

export type Sfx = "hit" | "coin" | "click" | "bonk" | "clear" | "lvl" | "ouch" | "buy" | "crit";
export function sfx(name: Sfx) {
  switch (name) {
    case "hit": beep(300, 0.08, "sawtooth", 0.04, 120); beep(120, 0.1, "square", 0.05, 60, 110); break;
    case "coin": beep(988, 0.06); beep(1319, 0.12, "square", 0.03, undefined, 70); break;
    case "click": beep(660, 0.04); break;
    case "bonk": beep(180, 0.15, "triangle", 0.05, 120); break;
    case "clear": [523, 659, 784, 1047].forEach((f, i) => beep(f, i === 3 ? 0.25 : 0.1, "square", 0.04, undefined, i * 110)); break;
    case "lvl": [523, 659, 784, 1047, 1319].forEach((f, i) => beep(f, 0.1, "square", 0.04, undefined, i * 80)); break;
    case "ouch": beep(220, 0.25, "sawtooth", 0.05, 70); break;
    case "buy": beep(784, 0.06); beep(1175, 0.14, "square", 0.04, undefined, 80); break;
    case "crit": beep(1047, 0.2, "square", 0.04, undefined, 160); break;
  }
}

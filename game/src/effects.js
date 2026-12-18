// effects.js — juice: WebAudio sound (no audio files), floating damage numbers,
// confetti, hero shake, card pop-in and attack lunges. The canvas renderer
// reads this state each frame; nothing here touches game rules.

export class Effects {
  constructor() {
    this.floaters = [];   // {x, y, text, color, born}
    this.particles = [];  // confetti {x, y, vx, vy, color, size, rot, vr, born}
    this.shakes = {};     // side -> start time (ms)
    this.pops = {};       // card uid -> start time (ms)
    this.lunges = {};     // card uid -> {dx, dy, start}
  }

  floater(x, y, text, color = '#ffffff') {
    this.floaters.push({ x, y, text, color, born: performance.now() });
  }

  shake(side) { this.shakes[side] = performance.now(); }
  pop(uid) { this.pops[uid] = performance.now(); }
  lunge(uid, dx, dy) { this.lunges[uid] = { dx, dy, start: performance.now() }; }

  confetti(width = 1280) {
    const colors = ['#ff7a2f', '#2fb7ff', '#4ade6a', '#ffd23f', '#ffffff'];
    for (let i = 0; i < 160; i++) {
      this.particles.push({
        x: Math.random() * width,
        y: -20 - Math.random() * 260,
        vx: (Math.random() - 0.5) * 90,
        vy: 130 + Math.random() * 170,
        color: colors[i % colors.length],
        size: 5 + Math.random() * 7,
        rot: Math.random() * Math.PI,
        vr: (Math.random() - 0.5) * 9,
        born: performance.now(),
      });
    }
  }

  // Offset for a board card right now (pop-in scale handled separately).
  cardOffset(uid, now) {
    const l = this.lunges[uid];
    if (!l) return { dx: 0, dy: 0 };
    const t = (now - l.start) / 420;
    if (t >= 1) { delete this.lunges[uid]; return { dx: 0, dy: 0 }; }
    const k = Math.sin(Math.min(1, t) * Math.PI); // out and back
    return { dx: l.dx * k, dy: l.dy * k };
  }

  cardScale(uid, now) {
    const start = this.pops[uid];
    if (start === undefined) return 1;
    const t = (now - start) / 320;
    if (t >= 1) { delete this.pops[uid]; return 1; }
    return 0.6 + 0.4 * (1 - Math.pow(1 - t, 3)); // ease-out cubic
  }

  shakeOffset(side, now) {
    const start = this.shakes[side];
    if (start === undefined) return 0;
    const t = (now - start) / 450;
    if (t >= 1) { delete this.shakes[side]; return 0; }
    return Math.sin(t * Math.PI * 6) * 9 * (1 - t);
  }

  drawOverlay(ctx, now) {
    // Confetti
    this.particles = this.particles.filter((p) => now - p.born < 4200 && p.y < 840);
    for (const p of this.particles) {
      const dt = 1 / 60;
      p.x += p.vx * dt; p.y += p.vy * dt; p.rot += p.vr * dt; p.vy += 60 * dt;
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2);
      ctx.restore();
    }
    // Floating numbers rise and fade.
    this.floaters = this.floaters.filter((f) => now - f.born < 1150);
    for (const f of this.floaters) {
      const t = (now - f.born) / 1150;
      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.font = '900 34px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = 'rgba(0,0,0,0.75)';
      const y = f.y - t * 64;
      ctx.strokeText(f.text, f.x, y);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, y);
      ctx.restore();
    }
  }

  get busy() {
    return this.floaters.length > 0 || this.particles.length > 0 ||
      Object.keys(this.lunges).length > 0 || Object.keys(this.pops).length > 0;
  }
}

// Tiny oscillator synth: each event is a short arpeggio of sine/triangle notes.
export const Sound = {
  ctx: null,
  muted: false,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (AC) this.ctx = new AC();
    }
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  tone(freq, delay = 0, dur = 0.14, type = 'triangle', gain = 0.12) {
    if (this.muted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t0 = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, t0);
    amp.gain.setValueAtTime(gain, t0);
    amp.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(amp).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.02);
  },
  play()    { this.tone(523, 0, 0.12); this.tone(784, 0.07, 0.16); },
  draw()    { this.tone(392, 0, 0.09, 'sine', 0.07); },
  attack()  { this.tone(196, 0, 0.16, 'sawtooth', 0.08); this.tone(98, 0.05, 0.2, 'sawtooth', 0.09); },
  hurt()    { this.tone(147, 0, 0.22, 'square', 0.07); },
  heal()    { this.tone(659, 0, 0.14, 'sine'); this.tone(880, 0.09, 0.2, 'sine'); },
  spell()   { this.tone(880, 0, 0.12, 'sine', 0.09); this.tone(1175, 0.06, 0.18, 'sine', 0.09); },
  death()   { this.tone(330, 0, 0.18, 'triangle', 0.1); this.tone(165, 0.1, 0.26, 'triangle', 0.1); },
  turn()    { this.tone(440, 0, 0.1, 'sine', 0.07); },
  win()     { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, i * 0.13, 0.3)); },
  lose()    { [392, 330, 262, 196].forEach((f, i) => this.tone(f, i * 0.16, 0.32)); },
  click()   { this.tone(700, 0, 0.05, 'sine', 0.05); },
};

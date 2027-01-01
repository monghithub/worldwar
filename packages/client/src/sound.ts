/** Sonido sintetizado: no descarga nada. Arranca con el primer gesto, como exigen los navegadores. */
let ctx: AudioContext | null = null, out: GainNode, hum: { gain: GainNode; filter: BiquadFilterNode } | null = null;
let level = Number(localStorage.getItem('worldwar.volume') ?? 0.5);
export const volume = () => level;
export function setVolume(v: number): void { level = v; localStorage.setItem('worldwar.volume', String(v)); if (ctx) out.gain.setTargetAtTime(v, ctx.currentTime, 0.05); }

function noise(seconds: number): AudioBufferSourceNode {
  const b = ctx!.createBuffer(1, ctx!.sampleRate * seconds, ctx!.sampleRate), d = b.getChannelData(0);
  let last = 0; for (let i = 0; i < d.length; i++) { last = last * 0.96 + (Math.random() * 2 - 1) * 0.04; d[i] = last * 8; }
  const n = ctx!.createBufferSource(); n.buffer = b; return n;
}
function start(): void {
  if (ctx) { void ctx.resume(); return; }
  ctx = new AudioContext(); out = ctx.createGain(); out.gain.value = level; out.connect(ctx.destination);
  const n = noise(6), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  n.loop = true; filter.type = 'lowpass'; filter.frequency.value = 200; gain.gain.value = 0;
  n.connect(filter).connect(gain).connect(out); n.start(); hum = { gain, filter };
  for (const f of [55, 82.4]) { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = f; g.gain.value = 0.012; o.connect(g).connect(out); o.start(); }
}
addEventListener('pointerdown', start, { capture: true }); addEventListener('keydown', start, { capture: true });

/** Cerca del suelo suena el viento; en el espacio, casi nada. */
export function ambience(altitude: number): void {
  if (!ctx || !hum) return;
  const near = Math.max(0, Math.min(1, 1 - Math.log10(altitude / 4e5) / 2));
  hum.gain.gain.setTargetAtTime(0.02 + near * 0.12, ctx.currentTime, 0.4); hum.filter.frequency.setTargetAtTime(120 + near * 600, ctx.currentTime, 0.4);
}
function tone(freq: number, to: number, seconds: number, gain: number, type: OscillatorType = 'sine', delay = 0): void {
  const t = ctx!.currentTime + delay, o = ctx!.createOscillator(), g = ctx!.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t); o.frequency.exponentialRampToValueAtTime(to, t + seconds);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(gain, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  o.connect(g).connect(out); o.start(t); o.stop(t + seconds + 0.05);
}
function blast(size: number): void {
  const n = noise(2.5), f = ctx!.createBiquadFilter(), g = ctx!.createGain(), t = ctx!.currentTime;
  f.type = 'lowpass'; f.frequency.setValueAtTime(900, t); f.frequency.exponentialRampToValueAtTime(40, t + 2); g.gain.setValueAtTime(0.5 * size, t); g.gain.exponentialRampToValueAtTime(0.001, t + 2.4);
  n.connect(f).connect(g).connect(out); n.start(); tone(70, 28, 1.6, 0.5 * size);
}
const last = new Map<string, number>();
export function play(kind: 'click' | 'good' | 'bad' | 'info' | 'launch' | 'blast' | 'nuke' | 'siren' | 'call'): void {
  if (!ctx || level === 0) return;
  // A velocidad ×30 llegan muchos avisos juntos
  const now = performance.now(); if (now - (last.get(kind) ?? -1e9) < (kind === 'click' ? 40 : 400)) return; last.set(kind, now);
  switch (kind) {
    case 'click': tone(900, 600, 0.05, 0.05, 'triangle'); break;
    case 'info': tone(660, 660, 0.14, 0.07); break;
    case 'good': tone(523, 523, 0.16, 0.08); tone(784, 784, 0.25, 0.08, 'sine', 0.11); break;
    case 'bad': tone(330, 311, 0.2, 0.09, 'triangle'); tone(247, 233, 0.3, 0.09, 'triangle', 0.15); break;
    case 'call': for (const d of [0, 0.13, 0.5, 0.63]) tone(1150, 1150, 0.1, 0.06, 'square', d); break;
    case 'launch': { const n = noise(2), f = ctx.createBiquadFilter(), g = ctx.createGain(), t = ctx.currentTime; f.type = 'bandpass'; f.frequency.setValueAtTime(200, t); f.frequency.exponentialRampToValueAtTime(1500, t + 1.8); g.gain.setValueAtTime(0.25, t); g.gain.exponentialRampToValueAtTime(0.001, t + 1.9); n.connect(f).connect(g).connect(out); n.start(); break; }
    case 'blast': blast(0.6); break;
    case 'nuke': blast(1.3); tone(38, 20, 4, 0.6); break;
    case 'siren': for (let i = 0; i < 3; i++) { tone(440, 760, 0.7, 0.05, 'sawtooth', i * 1.4); tone(760, 440, 0.7, 0.05, 'sawtooth', i * 1.4 + 0.7); }
  }
}
/** Elige el sonido de un aviso por lo que cuenta. */
export function forEvent(text: string, lvl: string): void {
  play(/Detonación nuclear/.test(text) ? 'nuke' : /estratégico|oleada|Erupción solar|Comienza el asalto/i.test(text) ? 'siren' : /Impacto|Explosión|destruid/i.test(text) ? 'blast' : /Lanzamiento|en órbita|en camino|ha lanzado/i.test(text) ? 'launch' : lvl === 'good' || lvl === 'bad' ? lvl : 'info');
}

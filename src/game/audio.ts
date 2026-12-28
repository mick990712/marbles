export class GameAudio {
  private context: AudioContext | null = null;
  private muted: boolean;

  constructor(muted = false) { this.muted = muted; }
  setMuted(muted: boolean): void { this.muted = muted; }
  get isMuted(): boolean { return this.muted; }

  unlock(): void {
    if (this.muted) return;
    this.context ??= new AudioContext();
    if (this.context.state === 'suspended') void this.context.resume();
  }

  play(kind: 'bounce' | 'hit' | 'critical' | 'star' | 'wave' | 'recall' | 'pickup' | 'clear' | 'fall'): void {
    if (this.muted || !this.context) return;
    const now = this.context.currentTime;
    const frequencies: Record<typeof kind, number> = {
      bounce: 240, hit: 420, critical: 760, star: 880, wave: 165, recall: 330, pickup: 620, clear: 520, fall: 110,
    };
    const oscillator = this.context.createOscillator();
    const gain = this.context.createGain();
    oscillator.type = kind === 'wave' ? 'triangle' : 'sine';
    oscillator.frequency.setValueAtTime(frequencies[kind], now);
    oscillator.frequency.exponentialRampToValueAtTime(frequencies[kind] * 0.68, now + 0.12);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(kind === 'critical' || kind === 'star' ? 0.12 : 0.07, now + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
    oscillator.connect(gain); gain.connect(this.context.destination);
    oscillator.start(now); oscillator.stop(now + 0.19);
  }
}

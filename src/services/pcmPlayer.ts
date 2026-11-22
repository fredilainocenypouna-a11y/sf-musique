/**
 * Lecteur audio « universel » : FFmpeg envoie du PCM brut, joué par Web Audio.
 * Il imite la partie utile de HTMLMediaElement (currentTime, play, pause, volume…) pour servir d'horloge à la lecture des images,
 * sans dépendre d'aucun codec de Chromium. Sans piste audio (ou si l'audio échoue), une horloge silencieuse prend le relais.
 */
const RATE = 48000;

export class PcmPlayer {
  paused = true;
  duration = 0;
  playbackRate = 1; // non pris en charge : la vitesse reste 1×
  error: string | null = null;
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;
  private startCtx = -1; // heure (AudioContext) correspondant à 0 s de la vidéo
  private scheduled = 0; // nombre d'échantillons déjà programmés
  private ctrl = new AbortController();
  private disposed = false;
  private done = false;
  private silent = false;
  private silentBase = 0;
  private silentFrom = 0;
  private _volume = 1;
  private _muted = false;

  constructor(private url: string, duration: number) {
    this.duration = duration;
    try {
      this.ctx = new AudioContext({ sampleRate: RATE });
      this.gain = this.ctx.createGain();
      this.gain.connect(this.ctx.destination);
      this.ctx.suspend().catch(() => {});
    } catch (e) {
      this.silent = true; // pas d'audio disponible : horloge silencieuse
    }
    this.load();
  }

  get volume() { return this._volume; }
  set volume(v: number) { this._volume = v; this.applyGain(); }
  get muted() { return this._muted; }
  set muted(m: boolean) { this._muted = m; this.applyGain(); }
  private applyGain() { if (this.gain) this.gain.gain.value = this._muted ? 0 : this._volume; }

  get currentTime(): number {
    if (this.silent || !this.ctx) {
      return this.silentBase + (this.paused ? 0 : (performance.now() - this.silentFrom) / 1000);
    }
    if (this.startCtx < 0) return 0;
    return Math.max(0, this.ctx.currentTime - this.startCtx);
  }
  set currentTime(_t: number) { /* la recherche se fait en relançant le flux depuis le nouvel instant */ }

  /** Fin de lecture : tout l'audio reçu a été joué (ou, sans audio, la durée est atteinte). */
  get ended(): boolean {
    if (this.silent || !this.ctx) return this.duration > 0 && this.currentTime >= this.duration - 0.05;
    return this.done && this.scheduled > 0 && this.currentTime >= this.scheduled / RATE - 0.05;
  }

  async play(): Promise<void> {
    this.paused = false;
    if (this.silent || !this.ctx) { this.silentFrom = performance.now(); return; }
    await this.ctx.resume();
  }

  pause(): void {
    if (this.paused) return;
    if (this.silent || !this.ctx) { this.silentBase = this.currentTime; this.paused = true; return; }
    this.paused = true;
    this.ctx.suspend().catch(() => {});
  }

  requestPictureInPicture(): Promise<never> { return Promise.reject(new Error('Image dans l’image indisponible en mode de compatibilité')); }

  dispose() {
    this.disposed = true;
    this.ctrl.abort();
    try { this.ctx?.close(); } catch { /* ignore */ }
  }

  private goSilent() {
    if (this.silent) return;
    this.silent = true;
    this.silentBase = this.startCtx >= 0 && this.ctx ? Math.max(0, this.ctx.currentTime - this.startCtx) : 0;
    this.silentFrom = performance.now();
  }

  private async load() {
    if (!this.ctx || !this.gain) return;
    try {
      const r = await fetch(this.url, { signal: this.ctrl.signal, cache: 'no-store' });
      if (!r.ok || !r.body) throw new Error(`HTTP ${r.status}`);
      const reader = r.body.getReader();
      let carry = new Uint8Array(0);
      for (;;) {
        const { value, done } = await reader.read();
        if (this.disposed) return;
        if (done || !value) break;
        let bytes = value;
        if (carry.length) { const m = new Uint8Array(carry.length + value.length); m.set(carry); m.set(value, carry.length); bytes = m; }
        const usable = bytes.length - (bytes.length % 8); // 2 canaux × 4 octets
        carry = bytes.slice(usable);
        if (usable === 0) continue;
        const frames = usable / 8;
        const f32 = new Float32Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + usable));
        const buf = this.ctx.createBuffer(2, frames, RATE);
        const L = buf.getChannelData(0), R = buf.getChannelData(1);
        for (let i = 0; i < frames; i++) { L[i] = f32[2 * i]; R[i] = f32[2 * i + 1]; }
        if (this.startCtx < 0) this.startCtx = this.ctx.currentTime + 0.12;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.gain);
        src.start(this.startCtx + this.scheduled / RATE);
        this.scheduled += frames;
        // Ne pas programmer plus de 15 s d'avance
        while (!this.disposed && this.startCtx + this.scheduled / RATE - this.ctx.currentTime > 15) await new Promise((res) => setTimeout(res, 100));
      }
      this.done = true;
    } catch (e) {
      if (this.disposed) return;
      this.error = e instanceof Error ? e.message : String(e);
      this.goSilent(); // vidéo sans audio ou audio illisible : on continue en silence
    }
  }
}

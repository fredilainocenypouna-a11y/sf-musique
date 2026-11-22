import { FrameAnalysis, analyseFrame } from './karaokeEngine';
import { t } from '../i18n';

/** Accès au micro pour le karaoké : réglages adaptés au chant, mesure à ~25 images par seconde. */

export interface MicDevice {
  id: string;
  label: string;
}

export type MicErrorKind = 'unsupported' | 'denied' | 'nodevice' | 'busy' | 'other';

export class MicError extends Error {
  constructor(public kind: MicErrorKind) {
    super(kind);
  }
}

export function describeMicError(kind: MicErrorKind): string {
  switch (kind) {
    case 'unsupported':
      return t("Le micro n'est pas disponible dans cet environnement.");
    case 'denied':
      return t("L'accès au micro est refusé. Autorise-le dans les réglages de confidentialité de Windows (Microphone), puis réessaie.");
    case 'nodevice':
      return t("Aucun micro détecté. Branche un micro ou un casque, puis réessaie.");
    case 'busy':
      return t("Le micro est utilisé par une autre application. Ferme-la, puis réessaie.");
    default:
      return t("Impossible d'activer le micro pour le moment.");
  }
}

export function classifyMicError(err: any): MicErrorKind {
  const n = err?.name || '';
  if (n === 'NotAllowedError' || n === 'PermissionDeniedError' || n === 'SecurityError') return 'denied';
  if (n === 'NotFoundError' || n === 'DevicesNotFoundError' || n === 'OverconstrainedError') return 'nodevice';
  if (n === 'NotReadableError' || n === 'TrackStartError' || n === 'AbortError') return 'busy';
  return 'other';
}

export async function listMicrophones(): Promise<MicDevice[]> {
  try {
    const devices = await navigator.mediaDevices.enumerateDevices();
    return devices
      .filter((d) => d.kind === 'audioinput')
      .map((d, i) => ({ id: d.deviceId, label: d.label || `${t('Micro')} ${i + 1}` }));
  } catch {
    return [];
  }
}

const FRAME_MS = 40;
const FFT = 2048;

export class MicMeter {
  private ctx: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private timer = 0;
  private last = 0;
  private threshold = -45;
  private buffer = new Float32Array(FFT);

  constructor(private onFrame: (f: FrameAnalysis, dtMs: number, rawDb: number) => void) {}

  setThreshold(db: number) {
    this.threshold = db;
  }

  async start(deviceId?: string): Promise<void> {
    this.stop();
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) throw new MicError('unsupported');
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          deviceId: deviceId ? { exact: deviceId } : undefined,
          echoCancellation: true, // retire la musique qui sort des enceintes
          noiseSuppression: true,
          autoGainControl: false, // le gain automatique fausserait la mesure (il amplifie le silence)
          channelCount: 1,
        },
      });
    } catch (e) {
      throw new MicError(classifyMicError(e));
    }
    const Ctx = (window as any).AudioContext || (window as any).webkitAudioContext;
    this.ctx = new Ctx();
    void this.ctx!.resume().catch(() => {});
    this.analyser = this.ctx!.createAnalyser();
    this.analyser.fftSize = FFT;
    this.analyser.smoothingTimeConstant = 0;
    this.ctx!.createMediaStreamSource(this.stream).connect(this.analyser);
    this.last = performance.now();
    this.timer = window.setInterval(() => {
      if (!this.analyser || !this.ctx) return;
      const now = performance.now();
      const dt = Math.min(120, now - this.last);
      this.last = now;
      this.analyser.getFloatTimeDomainData(this.buffer);
      const frame = analyseFrame(this.buffer, this.ctx.sampleRate, this.threshold);
      this.onFrame(frame, dt, frame.db);
    }, FRAME_MS);
  }

  stop() {
    if (this.timer) window.clearInterval(this.timer);
    this.timer = 0;
    this.stream?.getTracks().forEach((tr) => tr.stop());
    this.stream = null;
    if (this.ctx && this.ctx.state !== 'closed') void this.ctx.close().catch(() => {});
    this.ctx = null;
    this.analyser = null;
  }

  get running() {
    return !!this.stream;
  }
}

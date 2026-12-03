// Regra "Vídeo travado" (CONTEXT.md): o vídeo está travado quando para de avançar por
// STALL_MS. Módulo puro: recebe amostras, não lê o <video>.

/** Tempo sem avanço até considerar o vídeo travado. */
export const STALL_MS = 2000;

export interface Sample {
  /** Frames exibidos (ver `frameCount`), ou null se o navegador não informa. */
  frames: number | null;
  /** `currentTime` do <video>, em segundos. */
  time: number;
  /** Instante da amostra, em ms. */
  at: number;
}

/**
 * Escolhe o contador de frames. Firefox: `totalVideoFrames` fica em 0 para câmera/placa e
 * `currentTime` segue andando com a imagem congelada; só `mozPaintedFrames` para junto
 * (medido com a CM630 em 2026-12-03). Chromium: `totalVideoFrames`.
 */
export function frameCount(painted: number | undefined, total: number | undefined): number | null {
  if (typeof painted === 'number') return painted;
  return typeof total === 'number' ? total : null;
}

export interface StallState {
  frames: number | null;
  time: number;
  /** O contador de frames já mudou alguma vez: passa a ser o sinal confiável. */
  framesCounted: boolean;
  lastAdvanceAt: number;
}

export function startWatch(sample: Sample): StallState {
  return { frames: sample.frames, time: sample.time, framesCounted: false, lastAdvanceAt: sample.at };
}

/**
 * Registra uma amostra. O contador de frames é o sinal principal (um frame congelado não
 * conta); `currentTime` só vale enquanto o contador nunca mudou, pois em alguns navegadores
 * ele segue o relógio mesmo sem frames novos — ou o contador não existe.
 */
export function observe(state: StallState, sample: Sample): StallState {
  const framesChanged = sample.frames !== null && state.frames !== null && sample.frames !== state.frames;
  const framesCounted = state.framesCounted || framesChanged;
  const advanced = framesCounted ? framesChanged : sample.time !== state.time;
  return {
    frames: sample.frames,
    time: sample.time,
    framesCounted,
    lastAdvanceAt: advanced ? sample.at : state.lastAdvanceAt,
  };
}

export function isStalled(state: StallState, now: number): boolean {
  return now - state.lastAdvanceAt >= STALL_MS;
}

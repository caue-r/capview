// Vigia do vídeo: amostra o <video> e avisa quando ele trava ou a trilha acaba.
// Só lê contadores do elemento, sem tocar nos frames (latência baixa, ADR).
import { type Sample, frameCount, isStalled, observe, startWatch } from './stall';

const SAMPLE_MS = 500;

function sampleOf(video: HTMLVideoElement): Sample {
  return {
    frames: frameCount(
      (video as HTMLVideoElement & { mozPaintedFrames?: number }).mozPaintedFrames,
      video.getVideoPlaybackQuality?.().totalVideoFrames,
    ),
    time: video.currentTime,
    at: performance.now(),
  };
}

/** Chama `onStall` uma vez quando o vídeo trava; devolve a função que para o vigia. */
export function watchVideo(video: HTMLVideoElement, track: MediaStreamTrack, onStall: () => void): () => void {
  let state = startWatch(sampleOf(video));
  let done = false;

  const fire = () => {
    if (done) return;
    stop();
    onStall();
  };

  const tick = () => {
    // Aba oculta: o navegador pode deixar de pintar frames. Recomeça a contagem ao voltar.
    if (document.hidden) {
      state = startWatch(sampleOf(video));
      return;
    }
    if (video.paused) void video.play().catch(() => undefined);
    const sample = sampleOf(video);
    state = observe(state, sample);
    if (isStalled(state, sample.at)) fire();
  };

  const timer = window.setInterval(tick, SAMPLE_MS);
  track.addEventListener('ended', fire);

  function stop(): void {
    done = true;
    window.clearInterval(timer);
    track.removeEventListener('ended', fire);
  }
  return stop;
}

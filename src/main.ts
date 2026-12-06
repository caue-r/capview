// Composição da página: liga fonte, áudio e controles.
import { AudioOutput } from './audio';
import { autoHide } from './autoHide';
import { isChromium } from './browser';
import { describeMode } from './captureMode';
import { Controls } from './controls';
import { readPref, writePref } from './prefs';
import { shortcutFor } from './shortcuts';
import { type Devices, describeMediaError, listDevices, openAudio, openVideo, stopStream } from './source';
import { pairAudio } from './sourceRules';
import { createToast } from './toast';
import { DEFAULT_VOLUME, type Volume, gainOf, setLevel, stepVolume, toggleMute } from './volume';
import { watchVideo } from './watchdog';

/** Intervalo entre tentativas de reabrir o vídeo depois de um travamento (ex.: mau contato). */
const RECOVER_RETRY_MS = 3000;

const screen = document.getElementById('screen') as HTMLVideoElement;
const status = document.getElementById('status') as HTMLElement;
const statusText = document.getElementById('status-text') as HTMLParagraphElement;
const unlock = document.getElementById('unlock') as HTMLButtonElement;
const showToast = createToast(document.getElementById('toast') as HTMLElement);

const audio = new AudioOutput();
let volume: Volume = DEFAULT_VOLUME;
let devices: Devices = { video: [], audio: [] };
let videoId = '';
let audioId = '';
let videoStream: MediaStream | null = null;
let audioStream: MediaStream | null = null;
// Descarta aberturas antigas quando o usuário troca de dispositivo antes da anterior terminar.
let videoRequest = 0;
let audioRequest = 0;
let stopWatch: (() => void) | null = null;
let recoverTimer = 0;
let recovering = false;

const controls = new Controls({
  onLevel: (level) => applyVolume(setLevel(level)),
  onToggleMute: () => applyVolume(toggleMute(volume)),
  onVideoDevice: (id) => void selectVideo(id),
  onAudioDevice: (id) => void selectAudio(id),
  onToggleFullscreen: () => void toggleFullscreen(),
});

/** `busy` anima a marca enquanto algo está em andamento (conectando). */
function showStatus(message: string | null, busy = false): void {
  statusText.textContent = message ?? '';
  status.hidden = message === null;
  status.toggleAttribute('data-busy', busy);
}

function applyVolume(next: Volume): void {
  volume = next;
  audio.setGain(gainOf(volume));
  controls.renderVolume(volume, audio.gainValue);
}

function renderAudio(): void {
  unlock.hidden = !(audioId && audio.needsGesture);
  controls.renderAudioState(!audioStream ? 'off' : audio.needsGesture ? 'suspended' : 'running');
}

/**
 * Devolve `true` se o vídeo abriu (e não foi substituído por outra escolha no meio).
 * `recovery`: reabertura após travamento. O stream antigo é fechado antes, sempre: a placa
 * não abre de novo enquanto ele segura o dispositivo (ADR 2026-12-06).
 */
async function selectVideo(id: string, connecting = 'Conectando à placa…', recovery = false): Promise<boolean> {
  const request = ++videoRequest;
  videoId = id;
  recovering = recovery;
  window.clearTimeout(recoverTimer);
  stopWatch?.();
  stopWatch = null;
  stopStream(videoStream);
  videoStream = null;
  showStatus(connecting, true);
  try {
    const stream = await openVideo(id);
    if (request !== videoRequest) {
      stopStream(stream);
      return false;
    }
    recovering = false;
    videoStream = stream;
    screen.srcObject = stream;
    await screen.play().catch(() => undefined);
    const track = stream.getVideoTracks()[0];
    controls.renderMode(describeMode(track?.getSettings() ?? {}));
    if (track) stopWatch = watchVideo(screen, track, () => void recoverVideo(request));
    showStatus(null);
    return true;
  } catch (err) {
    if (request === videoRequest) showStatus(describeMediaError(err));
    return false;
  }
}

/**
 * O Firefox só atende `getUserMedia` com a janela em foco: sem foco, a reabertura fica
 * esperando um clique. Ver ADR, decisão de 2026-12-05.
 */
function recoveringMessage(): string {
  return document.hasFocus() ? 'Vídeo travou. Reconectando…' : 'Vídeo travou. Clique na janela para reconectar.';
}

/** Vídeo travou: reabre o mesmo dispositivo (nunca outro) até voltar. O áudio segue intacto. */
async function recoverVideo(stalledRequest: number): Promise<void> {
  // Outra escolha de vídeo já assumiu: nada a recuperar.
  if (stalledRequest !== videoRequest) return;
  const ok = await selectVideo(videoId, recoveringMessage(), true);
  if (!ok && videoRequest === stalledRequest + 1) {
    const failed = videoRequest;
    recoverTimer = window.setTimeout(() => void recoverVideo(failed), RECOVER_RETRY_MS);
  }
}

async function selectAudio(id: string): Promise<void> {
  const request = ++audioRequest;
  audioId = id;
  stopStream(audioStream);
  audioStream = null;
  audio.setStream(null);
  renderAudio();
  if (!id) return;
  try {
    const stream = await openAudio(id);
    if (request !== audioRequest) return stopStream(stream);
    audioStream = stream;
    audio.setStream(stream);
    renderAudio();
  } catch (err) {
    if (request === audioRequest) showStatus(describeMediaError(err));
  }
}

function onShortcut(event: KeyboardEvent): void {
  // Com um seletor em foco, as teclas navegam nas opções dele.
  if (event.target instanceof HTMLSelectElement) return;
  const action = shortcutFor(event);
  if (!action) return;
  // Evita que as setas também movam o slider em foco ou rolem a página.
  event.preventDefault();
  switch (action) {
    case 'volumeUp':
    case 'volumeDown':
      applyVolume(stepVolume(volume, action === 'volumeUp' ? 1 : -1));
      showToast(`Volume ${volume.level}%`);
      break;
    case 'toggleMute':
      applyVolume(toggleMute(volume));
      showToast(volume.muted ? 'Mudo' : 'Som ativado');
      break;
    case 'toggleFullscreen':
      void toggleFullscreen();
      break;
  }
}

async function toggleFullscreen(): Promise<void> {
  if (document.fullscreenElement) await document.exitFullscreen();
  else await document.documentElement.requestFullscreen();
}

async function start(): Promise<void> {
  showStatus('Conectando à placa…', true);
  try {
    devices = await listDevices();
  } catch (err) {
    showStatus(describeMediaError(err));
    return;
  }
  const video = devices.video[0];
  if (!video) {
    showStatus('Nenhuma placa de captura encontrada.');
    return;
  }
  videoId = video.deviceId;
  audioId = pairAudio(video, devices.audio) ?? '';
  controls.renderDevices(devices.video, devices.audio, videoId, audioId);
  await Promise.all([selectVideo(videoId), selectAudio(audioId)]);
}

// Qualquer gesto libera o áudio; o botão só deixa isso explícito.
const resumeAudio = () => {
  if (audio.needsGesture) void audio.resume();
};
document.addEventListener('pointerdown', resumeAudio);
// Firefox só libera o AudioContext em alguns tipos de evento; click é aceito em todos.
document.addEventListener('click', resumeAudio);
document.addEventListener('keydown', resumeAudio);
document.addEventListener('keydown', onShortcut);
autoHide(document.getElementById('app') as HTMLElement, document.getElementById('controls') as HTMLElement);
audio.onStateChange(renderAudio);
window.addEventListener('focus', () => {
  if (recovering) showStatus(recoveringMessage(), true);
});
document.addEventListener('fullscreenchange', () => controls.renderFullscreen(!!document.fullscreenElement));

const BROWSER_HINT_PREF = 'browserHintDismissed';
const browserHint = document.getElementById('browser-hint') as HTMLElement;
browserHint.hidden = !isChromium(navigator.userAgent) || readPref(BROWSER_HINT_PREF) === '1';
document.getElementById('browser-hint-close')?.addEventListener('click', () => {
  browserHint.hidden = true;
  writePref(BROWSER_HINT_PREF, '1');
});

screen.muted = true;
applyVolume(volume);
void start();

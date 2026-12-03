import { expect, test } from '@playwright/test';

// Vídeo travado (mau contato): o vigia percebe e reabre o vídeo sozinho, sem F5.

// Garante que o contador usado pelo vigia (ver `frameCount`) avança de verdade neste navegador:
// no Firefox, `totalVideoFrames` fica em 0 com câmera e `currentTime` anda mesmo congelado.
test('contador de frames do vigia avança com o vídeo rodando', async ({ page }) => {
  await page.goto('/');
  const screen = page.locator('#screen');
  const count = () =>
    screen.evaluate((v: HTMLVideoElement & { mozPaintedFrames?: number }) =>
      typeof v.mozPaintedFrames === 'number' ? v.mozPaintedFrames : v.getVideoPlaybackQuality().totalVideoFrames,
    );
  await expect.poll(() => screen.evaluate((v: HTMLVideoElement) => v.readyState >= 2)).toBe(true);
  const first = await count();
  await expect.poll(count, { timeout: 5000 }).toBeGreaterThan(first);
});

test('vídeo que para de receber frames é reaberto sozinho', async ({ page }) => {
  await page.goto('/');
  const screen = page.locator('#screen');
  await expect.poll(() => screen.evaluate((v: HTMLVideoElement) => v.readyState >= 2 && v.videoWidth > 0)).toBe(true);

  // Congela: a trilha para de entregar frames, mas não dispara `ended` (como um mau contato).
  await screen.evaluate((v: HTMLVideoElement) => {
    const stream = v.srcObject as MediaStream;
    (window as unknown as { frozen: MediaStream }).frozen = stream;
    stream.getVideoTracks()[0].stop();
  });

  await expect
    .poll(
      () =>
        screen.evaluate((v: HTMLVideoElement) => {
          const stream = v.srcObject as MediaStream | null;
          const fresh = stream !== (window as unknown as { frozen: MediaStream }).frozen;
          return fresh && stream?.getVideoTracks()[0]?.readyState === 'live' && !v.paused;
        }),
      { timeout: 10_000 },
    )
    .toBe(true);
  await expect(page.locator('#status')).toBeHidden();
});

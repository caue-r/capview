import { expect, test } from '@playwright/test';

// Vídeo travado (mau contato): o vigia percebe e reabre o vídeo sozinho, sem F5.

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

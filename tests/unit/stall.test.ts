import { describe, expect, it } from 'vitest';
import { STALL_MS, type Sample, frameCount, isStalled, observe, startWatch } from '../../src/stall';

const at = (ms: number, frames: number | null, time: number): Sample => ({ at: ms, frames, time });

function run(samples: Sample[]) {
  let state = startWatch(samples[0]);
  for (const s of samples.slice(1)) state = observe(state, s);
  return state;
}

describe('vídeo travado', () => {
  it('frames avançando não é travamento', () => {
    const state = run([at(0, 0, 0), at(1000, 60, 1), at(2000, 120, 2), at(3000, 180, 3)]);
    expect(isStalled(state, 3000)).toBe(false);
  });

  it('frame congelado por STALL_MS é travamento, mesmo com currentTime andando', () => {
    const state = run([at(0, 0, 0), at(500, 30, 0.5), at(1000, 30, 1), at(2000, 30, 2), at(2500, 30, 2.5)]);
    expect(isStalled(state, 2499)).toBe(false);
    expect(isStalled(state, 500 + STALL_MS)).toBe(true);
  });

  it('sem contador de frames, usa currentTime', () => {
    expect(isStalled(run([at(0, null, 0), at(1000, null, 1), at(2500, null, 2.5)]), 2500)).toBe(false);
    expect(isStalled(run([at(0, null, 1), at(1000, null, 1), at(2500, null, 1)]), 2500)).toBe(true);
  });

  it('contador que nunca muda não condena um vídeo cujo tempo anda', () => {
    const state = run([at(0, 0, 0), at(1000, 0, 1), at(2500, 0, 2.5)]);
    expect(isStalled(state, 2500)).toBe(false);
  });

  it('nada avançando desde o início é travamento', () => {
    expect(isStalled(run([at(0, 0, 0), at(1000, 0, 0), at(2000, 0, 0)]), 2000)).toBe(true);
  });

  it('contador reiniciado (fonte nova) conta como avanço', () => {
    const state = run([at(0, 100, 0), at(500, 130, 0.5), at(2400, 5, 0)]);
    expect(isStalled(state, 2400)).toBe(false);
  });

  it('Firefox: frames pintados parados com currentTime andando é travamento (caso real da CM630)', () => {
    const f = (ms: number, time: number) => at(ms, frameCount(35589, 0), time);
    const state = run([at(0, frameCount(35500, 0), 1035), f(500, 1035.5), f(1000, 1036), f(2500, 1037.5)]);
    expect(isStalled(state, 2500)).toBe(true);
  });
});

describe('contador de frames', () => {
  it('prefere mozPaintedFrames (Firefox), senão totalVideoFrames, senão nenhum', () => {
    expect(frameCount(35589, 0)).toBe(35589);
    expect(frameCount(undefined, 120)).toBe(120);
    expect(frameCount(undefined, undefined)).toBeNull();
  });
});

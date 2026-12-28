import { describe, expect, it } from 'vitest';
import { ORBS } from '../src/game/data';
import { bounceLimit, calculateHarmonies, starMultiplier, starSpeedMultiplier } from '../src/game/harmonies';
import type { OrbLoadout } from '../src/game/types';

describe('意境與星級', () => {
  it('相同墨珠升星不會重複計算意境件數', () => {
    const loadout: OrbLoadout[] = [{ id: 'bamboo', stars: 3 }, { id: 'bamboo', stars: 2 }];
    const result = calculateHarmonies(loadout);
    expect(result.counts.wind).toBe(1);
    expect(result.activeLayers).toBe(0);
  });

  it('達到二層與三層意境門檻時逐層啟動', () => {
    const two: OrbLoadout[] = [{ id: 'bamboo', stars: 1 }, { id: 'ember', stars: 1 }];
    const three: OrbLoadout[] = [...two, { id: 'swift', stars: 1 }];
    expect(calculateHarmonies(two).counts.wind).toBe(2);
    expect(calculateHarmonies(two).activeLayers).toBe(1);
    expect(calculateHarmonies(three).activeLayers).toBe(2);
  });

  it('一至三星倍率遞增', () => {
    expect(starMultiplier(1)).toBe(1);
    expect(starMultiplier(2)).toBeGreaterThan(starMultiplier(1));
    expect(starMultiplier(3)).toBeGreaterThan(starMultiplier(2));
  });

  it('高星彈速倍率逐星提升', () => {
    expect(starSpeedMultiplier(1)).toBe(1);
    expect(starSpeedMultiplier(2)).toBeGreaterThan(starSpeedMultiplier(1));
    expect(starSpeedMultiplier(3)).toBeGreaterThan(starSpeedMultiplier(2));
  });

  it('疾筆生風三層把彈射上限由十二次提升至十六次', () => {
    expect(bounceLimit(2)).toBe(12);
    expect(bounceLimit(3)).toBe(16);
  });

  it('七種墨珠採用指定基礎彈速', () => {
    expect(Object.fromEntries(Object.values(ORBS).map((orb) => [orb.id, orb.baseSpeed]))).toEqual({
      bamboo: 580, ember: 540, tide: 540, fan: 580, swift: 680, focus: 580, gold: 580,
    });
  });
});

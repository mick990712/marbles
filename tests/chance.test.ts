import { describe, expect, it } from 'vitest';
import {
  BUFF_TILE_ROUNDS,
  CHANCE_BOUNCE_BLOCK_LIMIT,
  CHANCE_BUFF_TILE_LIMIT,
  CHANCE_ORB_SPAWN_RATE,
  MAX_HP,
  MAX_ORB_SPEED,
  MAX_SHIELD,
  NORMAL_HEAL_VALUE,
} from '../src/game/constants';
import {
  appendWithinLimit,
  getActivePowerMultiplier,
  getFireRateDelays,
  getReloadCountdownScale,
  getVolleyCountdownScale,
  remainingBuffRounds,
  resolvePotionPickup,
  rollChanceReward,
  shouldSpawnChanceOrb,
  updateBuffGrace,
} from '../src/game/chance';
import { ORBS } from '../src/game/data';

describe('機緣光團獎勵與增益', () => {
  it.each([
    [0, 'BOUNCE_BLOCK'], [0.249, 'BOUNCE_BLOCK'],
    [0.25, 'FIRE_RATE_TILE'], [0.499, 'FIRE_RATE_TILE'],
    [0.5, 'POWER_TILE'], [0.749, 'POWER_TILE'],
    [0.75, 'POTION'], [0.999, 'POTION'],
  ] as const)('機率邊界 %s 對應 %s', (roll, expected) => {
    expect(rollChanceReward(() => roll)).toBe(expected);
  });

  it('每回合以 25% 機率最多生成一顆機緣光團', () => {
    expect(CHANCE_ORB_SPAWN_RATE).toBe(0.25);
    expect(shouldSpawnChanceOrb(false, () => 0.249)).toBe(true);
    expect(shouldSpawnChanceOrb(false, () => 0.25)).toBe(false);
    expect(shouldSpawnChanceOrb(true, () => 0)).toBe(false);
  });

  it('方塊依類型限制數量並以最舊項目換新，回合倒數含當前回合', () => {
    expect(CHANCE_BOUNCE_BLOCK_LIMIT).toBe(3);
    expect(CHANCE_BUFF_TILE_LIMIT).toBe(2);
    expect(BUFF_TILE_ROUNDS).toBe(3);
    expect(appendWithinLimit(['a', 'b', 'c'], 'd', CHANCE_BOUNCE_BLOCK_LIMIT)).toEqual(['b', 'c', 'd']);
    expect(appendWithinLimit(['a', 'b'], 'c', CHANCE_BUFF_TILE_LIMIT)).toEqual(['b', 'c']);
    expect(remainingBuffRounds(9, 7)).toBe(BUFF_TILE_ROUNDS);
    expect(remainingBuffRounds(9, 8)).toBe(2);
    expect(remainingBuffRounds(9, 9)).toBe(1);
    expect(remainingBuffRounds(9, 10)).toBe(0);
  });

  it('疾風陣磚改變裝填、連射與回收時間，不改變飛行速度', () => {
    expect(getFireRateDelays(true)).toEqual({ reloadDelay: 0.18, orbInterval: 0.084, recoverySpeed: 925 });
    expect(getFireRateDelays(false)).toEqual({ reloadDelay: 0.3, orbInterval: 0.14, recoverySpeed: 740 });
    expect(0.3 / getReloadCountdownScale(true)).toBeCloseTo(0.18);
    expect(0.14 / getVolleyCountdownScale(true)).toBeCloseTo(0.084);
    expect(getReloadCountdownScale(false)).toBe(1);
    expect(getVolleyCountdownScale(false)).toBe(1);
    expect(ORBS.swift.baseSpeed).toBe(680);
    expect(MAX_ORB_SPEED).toBe(820);
  });

  it('離開陣磚後保留 0.25 秒增益，寬限結束即回復原倍率', () => {
    let grace = updateBuffGrace(0, true, 1 / 120);
    expect(grace).toBe(0.25);
    expect(getActivePowerMultiplier(grace > 0)).toBe(1.35);
    grace = updateBuffGrace(grace, false, 0.24);
    expect(grace).toBeGreaterThan(0);
    grace = updateBuffGrace(grace, false, 0.02);
    expect(grace).toBe(0);
    expect(getActivePowerMultiplier(grace > 0)).toBe(1);
  });

  it('玉露甘露至少回復 25 點，超量轉護盾且不超過上限', () => {
    expect(MAX_HP).toBe(5);
    expect(NORMAL_HEAL_VALUE).toBe(1);
    expect(Math.max(25, Math.ceil(MAX_HP * 0.35))).toBe(25);
    expect(resolvePotionPickup(2, 0)).toEqual({ hp: 5, shield: 1, healed: 3, shieldGained: 1 });
    expect(resolvePotionPickup(MAX_HP, 0).shield).toBe(MAX_SHIELD);
    expect(resolvePotionPickup(MAX_HP, MAX_SHIELD).shield).toBe(MAX_SHIELD);
    expect(MAX_SHIELD).toBe(1);
  });
});

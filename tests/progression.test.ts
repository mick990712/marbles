import { describe, expect, it } from 'vitest';
import { MAX_LEVEL, MAX_LOADOUT, XP_THRESHOLDS } from '../src/game/constants';
import { getInitialOrbChoices, getLevelUpChoices } from '../src/game/data';
import { advanceExperience, nextExperienceThreshold } from '../src/game/progression';
import type { OrbLoadout } from '../src/game/types';

describe('開局選珠與十二次構築', () => {
  it('開局從七種墨珠抽出三個不重複候選', () => {
    const options = getInitialOrbChoices(() => 0.5);
    expect(options).toHaveLength(3);
    expect(new Set(options.map((option) => option.id)).size).toBe(3);
    expect(options.every((option) => option.type === 'orb')).toBe(true);
  });

  describe('經驗值等級佇列', () => {
    it('首級門檻較低，從一級到十二級恰好排入十一個升級', () => {
      expect(nextExperienceThreshold(1)).toBe(30);
      expect(nextExperienceThreshold(MAX_LEVEL)).toBe(XP_THRESHOLDS[MAX_LEVEL - 1]);
      const justBefore = advanceExperience(1, 0, XP_THRESHOLDS[1] - 1);
      expect(justBefore.level).toBe(1);
      const allLevels = advanceExperience(1, 0, XP_THRESHOLDS[MAX_LEVEL - 1]);
      expect(allLevels.level).toBe(MAX_LEVEL);
      expect(allLevels.levelsGained).toBe(MAX_LEVEL - 1);
    });

    it('滿級後的溢位經驗仍明確保留供轉換', () => {
      const progress = advanceExperience(MAX_LEVEL, XP_THRESHOLDS[MAX_LEVEL - 1], 57);
      expect(progress.levelsGained).toBe(0);
      expect(progress.overflowXp).toBe(57);
    });
  });

  it('少於四種時提供解鎖機會，滿四種後只提供升星且不超過三星', () => {
    const loadout: OrbLoadout[] = [{ id: 'bamboo', stars: 1 }];
    const partial = getLevelUpChoices(loadout, () => 0.5);
    expect(partial.some((option) => option.type === 'orb')).toBe(true);
    expect(new Set(partial.map((option) => `${option.type}:${option.id}`)).size).toBe(partial.length);

    const full: OrbLoadout[] = [
      { id: 'bamboo', stars: 1 }, { id: 'ember', stars: 1 },
      { id: 'tide', stars: 1 }, { id: 'fan', stars: 1 },
    ];
    const upgrades = getLevelUpChoices(full, () => 0.5);
    expect(upgrades.every((option) => option.type === 'star')).toBe(true);
    expect(upgrades.every((option) => full.some((orb) => orb.id === option.id && orb.stars < 3))).toBe(true);
  });

  it('一次首選加十一級選擇可構成四種全三星，選擇總數正好十二', () => {
    expect(XP_THRESHOLDS).toHaveLength(MAX_LEVEL);
    const loadout: OrbLoadout[] = [{ id: 'bamboo', stars: 1 }];
    let selections = 1;
    while (loadout.length < MAX_LOADOUT) {
      const unlock = getLevelUpChoices(loadout, () => 0.5).find((option) => option.type === 'orb');
      expect(unlock).toBeDefined();
      if (!unlock) break;
      loadout.push({ id: unlock.id as OrbLoadout['id'], stars: 1 });
      selections++;
    }
    while (loadout.some((orb) => orb.stars < 3)) {
      const upgrade = getLevelUpChoices(loadout, () => 0.5).find((option) => option.type === 'star');
      expect(upgrade).toBeDefined();
      const target = loadout.find((orb) => orb.id === upgrade?.id);
      if (!target || target.stars >= 3) break;
      target.stars = (target.stars + 1) as 2 | 3;
      selections++;
    }
    expect(loadout).toHaveLength(4);
    expect(loadout.every((orb) => orb.stars === 3)).toBe(true);
    expect(selections).toBe(12);
  });
});

import { describe, expect, it } from 'vitest';
import { MAX_LEVEL, XP_THRESHOLDS, WAVE_BATCH_SIZE } from '../src/game/constants';
import { campaignExperienceThrough, createWave, takeSpawnBatch, totalCampaignExperience } from '../src/game/waves';

describe('十五回合分批波次', () => {
  it('每回合建出分批佇列，首領在第 5、10、15 回合', () => {
    expect(createWave(1, 1).spawnQueue).toHaveLength(14);
    expect(createWave(1, 1).spawnBatchSize).toBe(WAVE_BATCH_SIZE);
    expect(createWave(1, 5).boss).toBe('石門巨鎮');
    expect(createWave(2, 5).boss).toBe('萬紙妖塔');
    expect(createWave(3, 5).boss).toBe('斷橋殘影');
    expect(createWave(3, 5).spawnQueue[0].kind).toBe('boss');
    expect(createWave(3, 5).spawnQueue.length).toBeGreaterThan(WAVE_BATCH_SIZE);
  });

  it('首批只放出五名，其餘敵人保留到後續戰鬥補入', () => {
    const wave = createWave(1, 1);
    const { batch, remaining } = takeSpawnBatch(wave.spawnQueue, wave.spawnBatchSize);
    expect(batch).toHaveLength(5);
    expect(remaining).toHaveLength(wave.spawnQueue.length - 5);
  });

  it('全部敵人經驗至少是升至 12 級門檻的 130%', () => {
    const requiredExperience = XP_THRESHOLDS[MAX_LEVEL - 1];
    expect(totalCampaignExperience()).toBeGreaterThanOrEqual(requiredExperience * 1.3);
    expect(campaignExperienceThrough(12)).toBeLessThan(requiredExperience);
    expect(campaignExperienceThrough(13)).toBeGreaterThanOrEqual(requiredExperience);
  });
});

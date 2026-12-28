import { WAVE_BATCH_SIZE, WAVE_SAFE_ENEMY_COUNT, WAVE_SPAWN_INTERVAL } from './constants';
import type { EnemyKind, EnemySpawn, WaveConfig } from './types';

const BOSSES = ['石門巨鎮', '萬紙妖塔', '斷橋殘影'];
const ROUND_COUNTS = [14, 18, 22, 26];
const SPAWN_ORDER: Exclude<EnemyKind, 'boss'>[] = ['paper', 'inkling', 'inkstone', 'sentinel'];
const BASE_HP: Record<Exclude<EnemyKind, 'boss'>, number> = {
  paper: 22, inkling: 34, inkstone: 72, sentinel: 42, seal: 48,
};
const BASE_XP: Record<Exclude<EnemyKind, 'boss'>, number> = {
  paper: 6, inkling: 7, inkstone: 9, sentinel: 8, seal: 8,
};
const ACT_XP_MULTIPLIER = [1, 1.4, 1.8];
const BOSS_GUARDS = 12;

function createMinion(kind: Exclude<EnemyKind, 'boss'>, hpScale: number, xpScale: number): EnemySpawn {
  return {
    kind,
    hp: Math.ceil(BASE_HP[kind] * hpScale),
    experience: Math.round(BASE_XP[kind] * xpScale),
  };
}

export function createWave(act: number, round: number): WaveConfig {
  const safeAct = Math.max(1, Math.min(3, Math.floor(act)));
  const safeRound = Math.max(1, Math.min(5, Math.floor(round)));
  const boss = safeRound === 5 ? BOSSES[safeAct - 1] : null;
  const hpScale = 1 + (safeAct - 1) * 0.65 + (safeRound - 1) * 0.18;
  const xpScale = ACT_XP_MULTIPLIER[safeAct - 1];
  const spawnQueue: EnemySpawn[] = [];

  if (boss) {
    spawnQueue.push({
      kind: 'boss',
      bossName: boss,
      hp: Math.ceil((560 + safeAct * 45) * hpScale),
      experience: Math.round(100 * xpScale),
    });
    for (let index = 0; index < BOSS_GUARDS; index++) {
      spawnQueue.push(createMinion(SPAWN_ORDER[index % SPAWN_ORDER.length], hpScale, xpScale));
    }
  } else {
    const count = ROUND_COUNTS[safeRound - 1];
    for (let index = 0; index < count; index++) {
      spawnQueue.push(createMinion(SPAWN_ORDER[index % SPAWN_ORDER.length], hpScale, xpScale));
    }
  }

  return {
    act: safeAct,
    round: safeRound,
    waveNumber: (safeAct - 1) * 5 + safeRound,
    boss,
    spawnQueue,
    hpScale,
    spawnBatchSize: WAVE_BATCH_SIZE,
    spawnInterval: WAVE_SPAWN_INTERVAL,
    safeEnemyCount: WAVE_SAFE_ENEMY_COUNT,
    totalExperience: spawnQueue.reduce((sum, enemy) => sum + enemy.experience, 0),
  };
}

export function takeSpawnBatch(queue: readonly EnemySpawn[], batchSize: number): { batch: EnemySpawn[]; remaining: EnemySpawn[] } {
  const count = Math.max(1, Math.floor(batchSize));
  return { batch: queue.slice(0, count), remaining: queue.slice(count) };
}

export function totalCampaignExperience(): number {
  let total = 0;
  for (let act = 1; act <= 3; act++) {
    for (let round = 1; round <= 5; round++) total += createWave(act, round).totalExperience;
  }
  return total;
}

export function campaignExperienceThrough(waveNumber: number): number {
  const maximumWave = Math.max(0, Math.min(15, Math.floor(waveNumber)));
  let total = 0;
  for (let wave = 1; wave <= maximumWave; wave++) {
    const act = Math.floor((wave - 1) / 5) + 1;
    const round = (wave - 1) % 5 + 1;
    total += createWave(act, round).totalExperience;
  }
  return total;
}

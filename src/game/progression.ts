import { MAX_LEVEL, XP_THRESHOLDS } from './constants';

export interface ExperienceProgression {
  level: number;
  xp: number;
  levelsGained: number;
  overflowXp: number;
}

export function nextExperienceThreshold(level: number): number {
  const safeLevel = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  return XP_THRESHOLDS[Math.min(MAX_LEVEL - 1, safeLevel)];
}

export function advanceExperience(level: number, xp: number, gained: number): ExperienceProgression {
  let nextLevel = Math.max(1, Math.min(MAX_LEVEL, Math.floor(level)));
  const nextXp = Math.max(0, xp) + Math.max(0, gained);
  let levelsGained = 0;
  while (nextLevel < MAX_LEVEL && nextXp >= XP_THRESHOLDS[nextLevel]) {
    nextLevel++;
    levelsGained++;
  }
  return {
    level: nextLevel,
    xp: nextXp,
    levelsGained,
    overflowXp: nextLevel === MAX_LEVEL ? Math.max(0, nextXp - XP_THRESHOLDS[MAX_LEVEL - 1]) : 0,
  };
}

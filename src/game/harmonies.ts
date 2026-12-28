import { HARMONIES, ORBS } from './data';
import type { HarmonyId, OrbLoadout } from './types';

export interface HarmonyResult { counts: Record<HarmonyId, number>; activeLayers: number; names: string[] }

export function calculateHarmonies(loadout: readonly OrbLoadout[]): HarmonyResult {
  const counts: Record<HarmonyId, number> = { wind: 0, flame: 0, formation: 0, stillness: 0 };
  const unique = new Set(loadout.map((orb) => orb.id));
  for (const id of unique) for (const tag of ORBS[id].tags) counts[tag] += 1;
  const names: string[] = [];
  let activeLayers = 0;
  for (const harmony of HARMONIES) {
    const count = counts[harmony.id];
    if (count >= 2) { activeLayers += 1; names.push(`${harmony.name} 二層`); }
    if (count >= 3) { activeLayers += 1; names.push(`${harmony.name} 三層`); }
  }
  return { counts, activeLayers, names };
}

export function starMultiplier(stars: number): number {
  if (stars <= 1) return 1;
  if (stars === 2) return 1.45;
  return 2.15;
}

export function starSpeedMultiplier(stars: number): number {
  if (stars <= 1) return 1;
  if (stars === 2) return 1.08;
  return 1.16;
}

export function bounceLimit(windLayers: number): number {
  return windLayers >= 3 ? 16 : 12;
}

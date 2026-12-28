import {
  BUFF_TILE_GRACE,
  CHANCE_ORB_SPAWN_RATE,
  FIRE_RATE_ORB_INTERVAL,
  FIRE_RATE_RELOAD_DELAY,
  FIRE_RATE_RECOVERY_SPEED,
  MAX_HP,
  MAX_SHIELD,
  ORB_FIRE_INTERVAL,
  POWER_TILE_MULTIPLIER,
  POTION_HEAL_FRACTION,
  POTION_MIN_HEAL,
  RELOAD_DELAY,
  RECOVERY_SPEED,
} from './constants';
import type { ChanceRewardId } from './types';

export interface FireRateDelays {
  reloadDelay: number;
  orbInterval: number;
  recoverySpeed: number;
}

export interface PotionPickupResult {
  hp: number;
  shield: number;
  healed: number;
  shieldGained: number;
}

export function rollChanceReward(rng: () => number = Math.random): ChanceRewardId {
  const roll = rng();
  if (roll < 0.25) return 'BOUNCE_BLOCK';
  if (roll < 0.5) return 'FIRE_RATE_TILE';
  if (roll < 0.75) return 'POWER_TILE';
  return 'POTION';
}

export function shouldSpawnChanceOrb(hasChanceOrb: boolean, rng: () => number = Math.random): boolean {
  return !hasChanceOrb && rng() < CHANCE_ORB_SPAWN_RATE;
}

export function appendWithinLimit<T>(items: readonly T[], item: T, limit: number): T[] {
  const safeLimit = Math.max(0, Math.floor(limit));
  if (safeLimit === 0) return [];
  return [...items.slice(Math.max(0, items.length - safeLimit + 1)), item];
}

export function remainingBuffRounds(expiresWave: number, currentWave: number): number {
  return Math.max(0, expiresWave - currentWave + 1);
}

export function updateBuffGrace(remaining: number, inside: boolean, dt: number): number {
  return inside ? BUFF_TILE_GRACE : Math.max(0, remaining - Math.max(0, dt));
}

export function getFireRateDelays(active: boolean): FireRateDelays {
  return active
    ? { reloadDelay: FIRE_RATE_RELOAD_DELAY, orbInterval: FIRE_RATE_ORB_INTERVAL, recoverySpeed: FIRE_RATE_RECOVERY_SPEED }
    : { reloadDelay: RELOAD_DELAY, orbInterval: ORB_FIRE_INTERVAL, recoverySpeed: RECOVERY_SPEED };
}

export function getReloadCountdownScale(active: boolean): number {
  return RELOAD_DELAY / getFireRateDelays(active).reloadDelay;
}

export function getVolleyCountdownScale(active: boolean): number {
  return ORB_FIRE_INTERVAL / getFireRateDelays(active).orbInterval;
}

export function getActivePowerMultiplier(active: boolean): number {
  return active ? POWER_TILE_MULTIPLIER : 1;
}

export function resolvePotionPickup(hp: number, shield: number): PotionPickupResult {
  const healAmount = Math.max(POTION_MIN_HEAL, Math.ceil(MAX_HP * POTION_HEAL_FRACTION));
  const healed = Math.min(healAmount, Math.max(0, MAX_HP - hp));
  const nextHp = Math.min(MAX_HP, hp + healed);
  const shieldGained = Math.min(healAmount - healed, Math.max(0, MAX_SHIELD - shield));
  return { hp: nextHp, shield: Math.min(MAX_SHIELD, shield + shieldGained), healed, shieldGained };
}

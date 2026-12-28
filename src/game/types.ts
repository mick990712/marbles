export type GameState = 'TITLE' | 'WAVE_PLAY' | 'REWARD' | 'PAUSED' | 'VICTORY' | 'GAMEOVER';
export type WavePhase = 'RELOADING' | 'FIRING' | 'RECOVERING';
export type MainOrbId = 'bamboo' | 'ember' | 'tide' | 'fan';
export type SupportOrbId = 'swift' | 'focus' | 'gold';
export type OrbId = MainOrbId | SupportOrbId;
export type HarmonyId = 'wind' | 'flame' | 'formation' | 'stillness';
export type TileId = 'windstone' | 'mirror' | 'inkstone';
export type ScrollId = 'inkwave' | 'waterfall' | 'resonance' | 'spring';
export type ChanceRewardId = 'BOUNCE_BLOCK' | 'FIRE_RATE_TILE' | 'POWER_TILE' | 'POTION';
export type ChanceBuffTileId = 'FIRE_RATE_TILE' | 'POWER_TILE';

export interface Vec2 { x: number; y: number }
export interface OrbDefinition {
  id: OrbId; name: string; kind: 'main' | 'support'; role: string; color: string;
  damage: number; baseSpeed: number; tags: HarmonyId[]; description: string;
}
export interface OrbLoadout { id: OrbId; stars: 1 | 2 | 3 }
export interface HarmonyDefinition { id: HarmonyId; name: string; thresholds: [string, string]; description: string }
export interface Enemy {
  id: number; x: number; y: number; width: number; height: number; hp: number; maxHp: number;
  speed: number; kind: EnemyKind; color: string; bossName?: string;
  fireTimer: number; slowTimer: number; slowStacks: number; marked: boolean; experience: number;
  burnTimer: number; burnTick: number; burnDamage: number;
}
export type EnemyKind = 'inkling' | 'paper' | 'seal' | 'inkstone' | 'sentinel' | 'boss';
export interface EnemySpawn { kind: EnemyKind; hp: number; experience: number; bossName?: string }
export interface Orb {
  id: number; x: number; y: number; vx: number; vy: number; radius: number; damage: number;
  color: string; loadoutId: OrbId; stars: number; generation: number; main: boolean;
  hits: Map<number, number>; tileHits: Map<number, number>; chanceHits: Map<number, number>; blockHits: Map<number, number>;
  bounces: number; pierceCount: number; alive: boolean; temporaryStar: number; blockDamageBonus: boolean;
}
export type Drop =
  | { x: number; y: number; vy: number; alive: boolean; kind: 'heal' | 'experience'; value: number }
  | { x: number; y: number; vy: number; alive: boolean; kind: 'rare-heal'; value: number; landed: boolean; remainingTime: number };
export interface ChanceOrb { id: number; x: number; y: number; hp: number; maxHp: number; lifeRemaining: number; flashTimer: number }
export interface ChanceBounceBlock { id: number; x: number; y: number; width: number; height: number; flashTimer: number }
export interface ChanceBuffTile { id: number; type: ChanceBuffTileId; x: number; y: number; expiresWave: number; flashTimer: number }
export interface ChanceBuffTileView extends ChanceBuffTile { remainingWaves: number }
export interface EnemyShot { x: number; y: number; vx: number; vy: number; delay: number; alive: boolean }
export interface Particle { x: number; y: number; vx: number; vy: number; life: number; maxLife: number; color: string; radius: number }
export interface FloatingText { x: number; y: number; text: string; color: string; life: number; maxLife: number }
export interface WaveConfig {
  act: number; round: number; waveNumber: number; boss: string | null; spawnQueue: EnemySpawn[];
  hpScale: number; spawnBatchSize: number; spawnInterval: number; safeEnemyCount: number; totalExperience: number;
}
export interface ScrollDefinition { id: ScrollId; name: string; description: string }
export interface TileDefinition { id: TileId; name: string; description: string }
export interface RewardChoice { type: 'star' | 'orb' | 'scroll' | 'tile'; id: string; title: string; description: string }
export interface GameSnapshot {
  state: GameState; phase: WavePhase; act: number; round: number; hp: number; maxHp: number; shield: number; maxShield: number;
  score: number; best: number; loadout: OrbLoadout[]; harmony: string; activeLayers: number;
  fired: number; cooldown: number; recoverReady: boolean; speedMode: number; muted: boolean;
  message: string; boss: string | null; level: number; xp: number; nextXp: number;
  selectionCount: number; pendingLevelUps: number; selectionKind: 'initial' | 'level-up' | null;
  selectionOptions: RewardChoice[]; remainingEnemies: number; waveNumber: number;
  activeFireRate: boolean; activePower: boolean; buffTiles: ChanceBuffTileView[];
}

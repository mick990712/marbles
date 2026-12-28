import { BUFF_TILE_ROUNDS, CHANCE_BOUNCE_BLOCK_LIMIT, CHANCE_BOUNCE_BLOCK_SIZE, CHANCE_BUFF_TILE_LIMIT, CHANCE_BUFF_TILE_SIZE, CHANCE_ORB_HP_MULTIPLIER, CHANCE_ORB_LIFETIME, CHANCE_ORB_MAX_DELAY, CHANCE_ORB_MIN_DELAY, CHANCE_ORB_SIZE, COLORS, FIXED_STEP, HEIGHT, MAX_FRAME_DT, MAX_HP, MAX_LEVEL, MAX_LOADOUT, MAX_ORBS, MAX_ORB_SPEED, MAX_PARTICLES, MAX_SHADOWS, MAX_SHADOW_SPEED, MAX_SHIELD, MIN_ORB_VERTICAL_RATIO, NORMAL_HEAL_VALUE, ORB_FIRE_INTERVAL, ORB_RADIUS, PLAYER_MAX_X, PLAYER_MAX_Y, PLAYER_MIN_X, PLAYER_MIN_Y, PLAYER_MOVE_SPEED, PLAYER_RADIUS, PLAYER_Y, POTION_FALL_SPEED, POTION_MAX_LIFE, RELOAD_DELAY, WALL_MARGIN, WIDTH } from './constants';
import { appendWithinLimit, getActivePowerMultiplier as powerMultiplierForActiveTile, getFireRateDelays, getReloadCountdownScale, getVolleyCountdownScale, remainingBuffRounds, resolvePotionPickup, shouldSpawnChanceOrb, updateBuffGrace, rollChanceReward } from './chance';
import { getInitialOrbChoices, getLevelUpChoices, ORBS, SCROLLS, TILES } from './data';
import { bounceLimit, calculateHarmonies, starMultiplier, starSpeedMultiplier } from './harmonies';
import { capVelocity, moveWithSubsteps, normalize, reflectFromWall, resolveCircleRect } from './physics';
import { createWave, takeSpawnBatch } from './waves';
import { GameRenderer, type RenderScene } from './renderer';
import { getLauncherMuzzleWorld } from './launcher';
import { advanceExperience, nextExperienceThreshold } from './progression';
import { GameAudio } from './audio';
import { readRecord, writeRecord, type SavedRecord } from './storage';
import type { ChanceBuffTile, ChanceBuffTileId, ChanceBounceBlock, ChanceOrb, ChanceRewardId, Drop, Enemy, EnemyShot, EnemySpawn, FloatingText, GameSnapshot, GameState, Orb, OrbId, OrbLoadout, Particle, RewardChoice, TileId, Vec2, WaveConfig, WavePhase } from './types';
import type { GameUI } from './ui';

export class GameEngine {
  private readonly renderer: GameRenderer;
  private state: GameState = 'TITLE';
  private phase: WavePhase = 'RELOADING';
  private act = 1; private round = 1; private hp = MAX_HP; private shield = 0; private readonly maxHp = MAX_HP; private readonly maxShield = MAX_SHIELD;
  private score = 0; private loadout: OrbLoadout[] = [];
  private level = 1; private xp = 0; private pendingLevelUps = 0; private selectionCount = 0;
  private selectionKind: GameSnapshot['selectionKind'] = null; private selectionOptions: RewardChoice[] = [];
  private returnState: GameState = 'WAVE_PLAY'; private returnPhase: WavePhase = 'RELOADING';
  private overflowConverted = 0; private damageBonus = 0;
  private goldMarkUsed = false;
  private waveConfig: WaveConfig | null = null; private spawnQueue: EnemySpawn[] = []; private spawnTimer = 0; private spawnedThisWave = 0;
  private orbs: Orb[] = []; private enemies: Enemy[] = []; private drops: Drop[] = []; private enemyShots: EnemyShot[] = []; private particles: Particle[] = []; private floatingTexts: FloatingText[] = [];
  private tiles: Array<{ id: TileId; x: number; y: number }> = [];
  private chanceOrb: ChanceOrb | null = null; private chanceSpawnTimer: number | null = null;
  private bounceBlocks: ChanceBounceBlock[] = []; private buffTiles: ChanceBuffTile[] = [];
  private fireRateGrace = 0; private powerGrace = 0; private nextChanceId = 0; private nextEventTileId = 0;
  private visualTime = 0;
  private scrolls = new Set<string>();
  private playerX = WIDTH / 2; private playerY = PLAYER_Y; private aimAngle = -Math.PI / 2;
  private cooldown = 0; private flightTime = 0; private speedMode = 1; private message = '';
  private accumulator = 0; private previousTime = 0; private frameId = 0; private lastUiTime = 0;
  private readonly keys = new Set<string>(); private readonly record: SavedRecord;
  private enemyId = 0; private nextOrbId = 0;
  private kiteTimer = 0;
  private reloadTimer = 0;
  private volleyQueue: OrbLoadout[] = []; private volleyTimer = 0;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly ui: GameUI, private readonly audio: GameAudio) {
    this.renderer = new GameRenderer(canvas);
    this.record = readRecord(); this.audio.setMuted(this.record.muted);
    this.bindInput(canvas);
    document.addEventListener('visibilitychange', this.onVisibilityChange);
    this.publish();
    this.frameId = requestAnimationFrame(this.frame);
  }

  start(): void {
    this.audio.unlock(); this.reset(); this.state = 'REWARD'; this.selectionKind = 'initial';
    this.selectionOptions = getInitialOrbChoices(); this.publish();
  }
  restart(): void { this.start(); }
  togglePause(): void {
    if (this.state === 'WAVE_PLAY') { this.state = 'PAUSED'; this.keys.clear(); }
    else if (this.state === 'PAUSED') { this.state = 'WAVE_PLAY'; this.keys.clear(); this.previousTime = performance.now(); }
    this.publish();
  }
  toggleMute(): void {
    this.record.muted = !this.record.muted; this.audio.setMuted(this.record.muted); writeRecord(this.record); this.publish();
  }
  setSpeed(speed: number): void { this.speedMode = speed === 2 ? 2 : 1; this.publish(); }
  useRecall(): void {
    if (this.state !== 'WAVE_PLAY' || this.phase !== 'FIRING' || this.cooldown > 0) return;
    const available = this.orbs.filter((orb) => orb.alive && orb.main && Math.hypot(orb.x - this.playerX, orb.y - this.playerY) < 112);
    if (!available.length) { this.message = '感應圈內沒有可回鋒的主墨珠。'; this.cooldown = Math.max(this.cooldown, 0.35); this.audio.play('bounce'); return; }
    for (const orb of available) {
      const target = this.enemies.reduce<Enemy | null>((nearest, enemy) => !nearest || Math.hypot(enemy.x - orb.x, enemy.y - orb.y) < Math.hypot(nearest.x - orb.x, nearest.y - orb.y) ? enemy : nearest, null);
      const direction = target ? { x: target.x - orb.x, y: target.y - orb.y } : { x: 0, y: -1 };
      const length = Math.hypot(direction.x, direction.y) || 1;
      const speed = Math.hypot(orb.vx, orb.vy);
      orb.vx = direction.x / length * speed; orb.vy = direction.y / length * speed;
      orb.bounces = 0; orb.temporaryStar = Math.min(3, orb.stars + 1);
      this.burst(orb.x, orb.y, COLORS.blue, 18);
    }
    this.cooldown = 6; this.message = `回鋒引墨：引回 ${available.length} 顆墨珠。`; this.audio.play('recall');
  }
  recover(): void {
    if (this.state !== 'WAVE_PLAY' || this.phase !== 'FIRING' || this.flightTime < 8) return;
    this.enterRecovering();
  }
  chooseReward(selection: string): void {
    if (this.state !== 'REWARD') return;
    const choice = this.selectionOptions.find((item) => `${item.type}:${item.id}` === selection);
    if (!choice) return;
    if (this.selectionKind === 'initial') {
      if (choice.type !== 'orb' || this.loadout.length !== 0) return;
      this.loadout.push({ id: choice.id as OrbId, stars: 1 });
      this.selectionCount = 1;
      this.selectionKind = null;
      this.selectionOptions = [];
      this.state = 'WAVE_PLAY';
      this.beginRound();
      this.publish();
      return;
    }
    if (this.selectionKind !== 'level-up') return;
    if (choice.type === 'star') {
      const orb = this.loadout.find((item) => item.id === choice.id);
      if (!orb || orb.stars >= 3) return;
      orb.stars = (orb.stars + 1) as 2 | 3;
      this.audio.play('star');
    } else if (choice.type === 'orb') {
      const orbId = choice.id as OrbId;
      if (this.loadout.length >= MAX_LOADOUT || this.loadout.some((item) => item.id === orbId)) return;
      this.loadout.push({ id: orbId, stars: 1 });
    } else return;
    this.selectionCount++;
    this.pendingLevelUps = Math.max(0, this.pendingLevelUps - 1);
    if (this.pendingLevelUps > 0) {
      this.selectionOptions = getLevelUpChoices(this.loadout);
      this.publish();
      return;
    }
    this.selectionKind = null;
    this.selectionOptions = [];
    this.state = this.returnState;
    this.phase = this.returnPhase;
    this.publish();
  }
  private reset(): void {
    this.state = 'TITLE'; this.phase = 'RELOADING'; this.act = 1; this.round = 1; this.hp = this.maxHp; this.shield = 0;
    this.score = 0; this.loadout = []; this.level = 1; this.xp = 0; this.pendingLevelUps = 0; this.selectionCount = 0;
    this.selectionKind = null; this.selectionOptions = []; this.overflowConverted = 0; this.damageBonus = 0; this.goldMarkUsed = false;
    this.waveConfig = null; this.spawnQueue = []; this.spawnTimer = 0; this.spawnedThisWave = 0; this.volleyQueue = []; this.volleyTimer = 0; this.reloadTimer = RELOAD_DELAY;
    this.orbs = []; this.enemies = []; this.drops = []; this.enemyShots = []; this.particles = []; this.floatingTexts = [];
    this.tiles = []; this.scrolls.clear(); this.playerX = WIDTH / 2; this.playerY = PLAYER_Y; this.cooldown = 0; this.flightTime = 0; this.message = '';
    this.chanceOrb = null; this.chanceSpawnTimer = null; this.bounceBlocks = []; this.buffTiles = [];
    this.fireRateGrace = 0; this.powerGrace = 0; this.nextChanceId = 0; this.nextEventTileId = 0; this.visualTime = 0;
    this.kiteTimer = 0;
    this.keys.clear();
    this.aimAngle = -Math.PI / 2;
  }

  private beginRound(): void {
    this.phase = 'RELOADING'; this.reloadTimer = RELOAD_DELAY;
    const waveNumber = (this.act - 1) * 5 + this.round;
    this.buffTiles = this.buffTiles.filter((tile) => tile.expiresWave >= waveNumber);
    this.fireRateGrace = 0; this.powerGrace = 0;
    this.chanceOrb = null;
    this.chanceSpawnTimer = shouldSpawnChanceOrb(false) ? CHANCE_ORB_MIN_DELAY + Math.random() * (CHANCE_ORB_MAX_DELAY - CHANCE_ORB_MIN_DELAY) : null;
    this.orbs = []; this.drops = this.drops.filter((drop) => drop.kind === 'rare-heal'); this.enemyShots = []; this.flightTime = 0; this.message = '';
    this.waveConfig = createWave(this.act, this.round);
    this.spawnQueue = [...this.waveConfig.spawnQueue];
    this.spawnTimer = this.waveConfig.spawnInterval;
    this.spawnedThisWave = 0;
    this.volleyQueue = [];
    this.enemies = [];
    this.spawnNextBatch();
    this.record.farthest = Math.max(this.record.farthest, (this.act - 1) * 5 + this.round); writeRecord(this.record);
  }

  private updateChanceEvent(dt: number): void {
    for (const block of this.bounceBlocks) block.flashTimer = Math.max(0, block.flashTimer - dt);
    for (const tile of this.buffTiles) tile.flashTimer = Math.max(0, tile.flashTimer - dt);
    if (this.chanceSpawnTimer !== null) {
      this.chanceSpawnTimer -= dt;
      if (this.chanceSpawnTimer <= 0) {
        this.chanceSpawnTimer = null;
        this.chanceOrb = this.createChanceOrb();
        if (!this.chanceOrb) this.message = '機緣光團尋覓無處可落，化墨散去。';
        else this.message = '機緣光團現身，擊破可得奇遇。';
      }
    }
    if (!this.chanceOrb) return;
    this.chanceOrb.lifeRemaining -= dt;
    this.chanceOrb.flashTimer = Math.max(0, this.chanceOrb.flashTimer - dt);
    if (this.chanceOrb.lifeRemaining <= 0) {
      this.burst(this.chanceOrb.x, this.chanceOrb.y, COLORS.gold, 10);
      this.chanceOrb = null;
      this.message = '機緣光團逾時化墨，未留下獎勵。';
    }
  }

  private createChanceOrb(): ChanceOrb | null {
    const spawns = this.waveConfig?.spawnQueue ?? [];
    const ordinary = spawns.find((spawn) => spawn.kind === 'inkling') ?? spawns.find((spawn) => spawn.kind !== 'boss');
    const hp = Math.round((ordinary?.hp ?? 34) * CHANCE_ORB_HP_MULTIPLIER);
    for (let attempt = 0; attempt < 20; attempt++) {
      const x = 70 + Math.random() * 400;
      const y = 160 + Math.random() * 320;
      if (!this.isMidfieldOpen(x, y, CHANCE_ORB_SIZE, CHANCE_ORB_SIZE, this.bounceBlocks)) continue;
      return { id: ++this.nextChanceId, x, y, hp, maxHp: hp, lifeRemaining: CHANCE_ORB_LIFETIME, flashTimer: 0 };
    }
    return null;
  }

  private isMidfieldOpen(x: number, y: number, width: number, height: number, blocks: readonly ChanceBounceBlock[]): boolean {
    const overlaps = (other: { x: number; y: number; width: number; height: number }): boolean =>
      Math.abs(x - other.x) < (width + other.width) / 2 && Math.abs(y - other.y) < (height + other.height) / 2;
    return !this.tiles.some((tile) => overlaps({ ...tile, width: 52, height: 52 }))
      && !blocks.some(overlaps)
      && !this.enemies.some(overlaps);
  }

  private grantChanceReward(chance: ChanceOrb): void {
    const reward = rollChanceReward();
    const names: Record<ChanceRewardId, string> = {
      BOUNCE_BLOCK: '墨玉彈石',
      FIRE_RATE_TILE: '疾風陣磚',
      POWER_TILE: '鎮嶽力磚',
      POTION: '玉露甘露',
    };
    let granted = false;
    if (reward === 'BOUNCE_BLOCK') granted = this.spawnChanceBounceBlock(chance.x, chance.y);
    else if (reward === 'FIRE_RATE_TILE' || reward === 'POWER_TILE') granted = this.spawnChanceBuffTile(reward, chance.x, chance.y);
    else {
      const value = Math.max(25, Math.ceil(this.maxHp * 0.35));
      this.drops.push({
        kind: 'rare-heal', x: chance.x, y: chance.y, vy: POTION_FALL_SPEED, alive: true,
        value, landed: false, remainingTime: POTION_MAX_LIFE,
      });
      granted = true;
    }
    this.burst(chance.x, chance.y, COLORS.gold, 28);
    this.audio.play('star');
    this.addFloatingText(chance.x, chance.y - 28, granted ? `機緣：${names[reward]}` : `${names[reward]}無處可落`, COLORS.gold);
    this.message = granted ? `獲得機緣獎勵：${names[reward]}。` : `${names[reward]}未能落定，請再尋空位。`;
  }

  private spawnChanceBounceBlock(x: number, y: number): boolean {
    const oldestId = this.bounceBlocks.length >= CHANCE_BOUNCE_BLOCK_LIMIT ? this.bounceBlocks[0]?.id : undefined;
    const retained = this.bounceBlocks.filter((block) => block.id !== oldestId);
    for (let attempt = 0; attempt < 20; attempt++) {
      const blockX = Math.max(70 + CHANCE_BOUNCE_BLOCK_SIZE.width / 2, Math.min(470 - CHANCE_BOUNCE_BLOCK_SIZE.width / 2, x + (Math.random() - 0.5) * 140));
      const blockY = Math.max(180 + CHANCE_BOUNCE_BLOCK_SIZE.height / 2, Math.min(500 - CHANCE_BOUNCE_BLOCK_SIZE.height / 2, y + (Math.random() - 0.5) * 100));
      if (!this.isMidfieldOpen(blockX, blockY, CHANCE_BOUNCE_BLOCK_SIZE.width, CHANCE_BOUNCE_BLOCK_SIZE.height, retained)) continue;
      const block: ChanceBounceBlock = {
        id: ++this.nextEventTileId, x: blockX, y: blockY,
        ...CHANCE_BOUNCE_BLOCK_SIZE, flashTimer: 0,
      };
      this.bounceBlocks = appendWithinLimit(retained, block, CHANCE_BOUNCE_BLOCK_LIMIT);
      return true;
    }
    return false;
  }

  private spawnChanceBuffTile(type: ChanceBuffTileId, x: number, y: number): boolean {
    const sameType = this.buffTiles.filter((tile) => tile.type === type);
    const oldestId = sameType.length >= CHANCE_BUFF_TILE_LIMIT ? sameType[0]?.id : undefined;
    const retained = this.buffTiles.filter((tile) => tile.id !== oldestId);
    const keptSameType = retained.filter((tile) => tile.type === type);
    for (let attempt = 0; attempt < 20; attempt++) {
      const tileX = Math.max(68 + CHANCE_BUFF_TILE_SIZE / 2, Math.min(472 - CHANCE_BUFF_TILE_SIZE / 2, x + (Math.random() - 0.5) * 220));
      const mappedY = 612 + (y - 160) / 320 * (878 - 612);
      const tileY = Math.max(612 + CHANCE_BUFF_TILE_SIZE / 2, Math.min(878 - CHANCE_BUFF_TILE_SIZE / 2, mappedY + (Math.random() - 0.5) * 80));
      if (Math.hypot(tileX - this.playerX, tileY - this.playerY) < PLAYER_RADIUS + CHANCE_BUFF_TILE_SIZE / 2 + 12) continue;
      if (!this.isBuffTileSpaceOpen(tileX, tileY, retained)) continue;
      const tile: ChanceBuffTile = {
        id: ++this.nextEventTileId, type, x: tileX, y: tileY,
        expiresWave: (this.act - 1) * 5 + this.round + BUFF_TILE_ROUNDS - 1,
        flashTimer: 0,
      };
      this.buffTiles = [...retained.filter((item) => item.type !== type), ...appendWithinLimit(keptSameType, tile, CHANCE_BUFF_TILE_LIMIT)];
      return true;
    }
    return false;
  }

  private isBuffTileSpaceOpen(x: number, y: number, otherBuffTiles: readonly ChanceBuffTile[]): boolean {
    const half = CHANCE_BUFF_TILE_SIZE / 2;
    const overlaps = (other: { x: number; y: number; width: number; height: number }): boolean =>
      Math.abs(x - other.x) < (CHANCE_BUFF_TILE_SIZE + other.width) / 2
      && Math.abs(y - other.y) < (CHANCE_BUFF_TILE_SIZE + other.height) / 2;
    return x - half >= 68 && x + half <= 472 && y - half >= 612 && y + half <= 878
      && !this.tiles.some((tile) => overlaps({ ...tile, width: 52, height: 52 }))
      && !this.bounceBlocks.some(overlaps)
      && !otherBuffTiles.some((tile) => overlaps({ ...tile, width: CHANCE_BUFF_TILE_SIZE, height: CHANCE_BUFF_TILE_SIZE }))
      && !this.enemies.some(overlaps);
  }

  private updateActiveBuffs(dt: number): void {
    const inside = (tile: ChanceBuffTile): boolean =>
      Math.abs(this.playerX - tile.x) <= CHANCE_BUFF_TILE_SIZE / 2
      && Math.abs(this.playerY - tile.y) <= CHANCE_BUFF_TILE_SIZE / 2;
    const fireRateInside = this.buffTiles.some((tile) => tile.type === 'FIRE_RATE_TILE' && inside(tile));
    const powerInside = this.buffTiles.some((tile) => tile.type === 'POWER_TILE' && inside(tile));
    this.fireRateGrace = updateBuffGrace(this.fireRateGrace, fireRateInside, dt);
    this.powerGrace = updateBuffGrace(this.powerGrace, powerInside, dt);
  }

  private getActivePowerMultiplier(): number {
    return powerMultiplierForActiveTile(this.powerGrace > 0);
  }

  private getFireRateTiming() {
    return getFireRateDelays(this.fireRateGrace > 0);
  }

  private damagePlayer(amount: number): void {
    const absorbed = Math.min(this.shield, amount);
    this.shield -= absorbed;
    this.hp = Math.max(0, this.hp - (amount - absorbed));
  }

  private damageChanceOrb(damage: number, powerAlreadyApplied = false): void {
    const chance = this.chanceOrb;
    if (!chance) return;
    chance.hp -= powerAlreadyApplied ? damage : damage * this.getActivePowerMultiplier();
    chance.flashTimer = 0.12;
    this.burst(chance.x, chance.y, COLORS.gold, 3);
    if (chance.hp <= 0) {
      this.chanceOrb = null;
      this.grantChanceReward(chance);
    }
  }

  private damageChanceOrbAt(x: number, y: number, radius: number, damage: number, powerAlreadyApplied = true): void {
    const chance = this.chanceOrb;
    if (!chance || Math.hypot(chance.x - x, chance.y - y) > radius + CHANCE_ORB_SIZE / 2) return;
    this.damageChanceOrb(damage, powerAlreadyApplied);
  }

  private makeEnemy(spawn: EnemySpawn, x: number, y: number): Enemy {
    const dimensions: Record<Enemy['kind'], [number, number]> = {
      paper: [34, 40], inkling: [40, 38], inkstone: [52, 48], sentinel: [42, 42], seal: [44, 42], boss: [112, 78],
    };
    const speeds: Record<Enemy['kind'], number> = {
      paper: 25, inkling: 14, inkstone: 6, sentinel: 10, seal: 11, boss: 8,
    };
    const colors: Record<Enemy['kind'], string> = {
      paper: COLORS.pale, inkling: COLORS.ink, inkstone: COLORS.gray, sentinel: COLORS.vermilion, seal: COLORS.vermilion, boss: COLORS.ink,
    };
    const [width, height] = dimensions[spawn.kind];
    return {
      id: ++this.enemyId, x, y, width, height, hp: spawn.hp, maxHp: spawn.hp, speed: speeds[spawn.kind],
      kind: spawn.kind, color: colors[spawn.kind], bossName: spawn.bossName, fireTimer: spawn.kind === 'sentinel' ? 2.4 : 4,
      slowTimer: 0, slowStacks: 0, marked: false, experience: spawn.experience, burnTimer: 0, burnTick: 0, burnDamage: 0,
    };
  }

  private spawnNextBatch(): void {
    if (!this.waveConfig || this.spawnQueue.length === 0) return;
    const { batch, remaining } = takeSpawnBatch(this.spawnQueue, this.waveConfig.spawnBatchSize);
    this.spawnQueue = remaining;
    for (const spawn of batch) {
      const spawnIndex = this.spawnedThisWave++;
      let x = 58 + ((spawnIndex * 173) % (WIDTH - 116));
      let y = 58 - Math.floor(spawnIndex / 5) * 28;
      if (spawn.kind === 'boss') { x = WIDTH / 2; y = 150; }
      else if (this.waveConfig.boss) y = 245 + (spawnIndex % 3) * 54;
      this.enemies.push(this.makeEnemy(spawn, x, y));
    }
    this.spawnTimer = this.waveConfig.spawnInterval;
  }

  private updateSpawnQueue(dt: number): void {
    if (this.phase !== 'FIRING' || !this.waveConfig || this.spawnQueue.length === 0) return;
    this.spawnTimer -= dt;
    if (this.enemies.length < this.waveConfig.safeEnemyCount || this.spawnTimer <= 0) this.spawnNextBatch();
  }

  private launchOrb(loadout: OrbLoadout, windActive: boolean): void {
    const definition = ORBS[loadout.id];
    const direction = { x: Math.cos(this.aimAngle), y: Math.sin(this.aimAngle) };
    const muzzle = getLauncherMuzzleWorld(this.aimAngle, this.playerX, this.playerY);
    const speed = Math.min(MAX_ORB_SPEED, definition.baseSpeed * starSpeedMultiplier(loadout.stars) * (windActive ? 1.12 : 1));
    this.orbs.push({
      id: ++this.nextOrbId, x: muzzle.x, y: muzzle.y,
      vx: direction.x * speed, vy: direction.y * speed, radius: ORB_RADIUS,
      damage: definition.damage, color: definition.color, loadoutId: loadout.id, stars: loadout.stars, generation: 0,
      main: definition.kind === 'main', hits: new Map(), tileHits: new Map(), chanceHits: new Map(), blockHits: new Map(),
      bounces: 0, pierceCount: 0, alive: true, temporaryStar: loadout.stars, blockDamageBonus: false,
    });
  }

  private beginVolley(): void {
    if (this.loadout.length === 0) return;
    this.phase = 'FIRING';
    this.flightTime = 0;
    this.volleyQueue = this.loadout.slice(1).map((orb) => ({ ...orb }));
    this.volleyTimer = ORB_FIRE_INTERVAL;
    this.launchOrb(this.loadout[0], calculateHarmonies(this.loadout).counts.wind >= 2);
    this.audio.play('bounce');
  }

  private updateVolley(dt: number): void {
    if (this.volleyQueue.length === 0) return;
    this.volleyTimer -= dt * getVolleyCountdownScale(this.fireRateGrace > 0);
    while (this.volleyTimer <= 0 && this.volleyQueue.length > 0) {
      const next = this.volleyQueue.shift();
      if (next) this.launchOrb(next, calculateHarmonies(this.loadout).counts.wind >= 2);
      this.volleyTimer += ORB_FIRE_INTERVAL;
    }
  }

  private clampAim(x: number, y: number): Vec2 {
    let angle = Math.atan2(y, x);
    if (angle > 0) angle -= Math.PI * 2;
    const minimumAngle = Math.asin(MIN_ORB_VERTICAL_RATIO);
    const min = -Math.PI + minimumAngle; const max = -minimumAngle;
    const clamped = Math.max(min, Math.min(max, angle));
    return { x: Math.cos(clamped), y: Math.sin(clamped) };
  }

  private updateAimAngle(point: Vec2): void {
    const dx = point.x - this.playerX;
    const dy = point.y - (this.playerY - 18);
    const length = Math.hypot(dx, dy);
    if (length < 1) return;
    const direction = this.clampAim(dx / length, dy / length);
    this.aimAngle = Math.atan2(direction.y, direction.x);
  }

  private update(dt: number): void {
    if (this.state !== 'WAVE_PLAY') return;
    const step = dt * this.speedMode;
    this.visualTime += step;
    this.cooldown = Math.max(0, this.cooldown - step);
    const horizontal = Number(this.keys.has('ArrowRight') || this.keys.has('KeyD'))
      - Number(this.keys.has('ArrowLeft') || this.keys.has('KeyA'));
    const vertical = Number(this.keys.has('ArrowDown') || this.keys.has('KeyS'))
      - Number(this.keys.has('ArrowUp') || this.keys.has('KeyW'));
    const movementLength = Math.hypot(horizontal, vertical);
    if (movementLength > 0) {
      const direction = normalize(horizontal, vertical);
      this.playerX = this.clampPlayerX(this.playerX + direction.x * PLAYER_MOVE_SPEED * step);
      this.playerY = this.clampPlayerY(this.playerY + direction.y * PLAYER_MOVE_SPEED * step);
    }
    this.updateActiveBuffs(step);
    this.updateChanceEvent(step);
    this.updateParticles(step); this.updateDrops(step); this.updateFloatingTexts(step); this.updateEnemies(step); this.updateEnemyShots(step);
    if (this.phase === 'RELOADING') {
      this.reloadTimer -= step * getReloadCountdownScale(this.fireRateGrace > 0);
      if (this.reloadTimer <= 0) this.beginVolley();
    } else if (this.phase === 'FIRING') {
      this.flightTime += step; this.updateSpawnQueue(step); this.updateVolley(step); this.updateOrbs(step);
      this.updatePaperKite(step);
      if (!this.enemies.length && this.spawnQueue.length === 0 && this.volleyQueue.length === 0) this.enterRecovering();
      else if (this.flightTime > 8 && this.orbs.every((orb) => !orb.alive) && this.volleyQueue.length === 0) this.enterRecovering();
    } else if (this.phase === 'RECOVERING') {
      let allHome = true;
      for (const orb of this.orbs) if (orb.alive) {
        const dx = this.playerX - orb.x; const dy = this.playerY - orb.y; const length = Math.hypot(dx, dy);
        if (length < 18) orb.alive = false;
        else {
          allHome = false;
          const recoverySpeed = this.getFireRateTiming().recoverySpeed;
          orb.x += dx / length * Math.min(length, recoverySpeed * step);
          orb.y += dy / length * Math.min(length, recoverySpeed * step);
        }
      }
      if (allHome || !this.orbs.some((orb) => orb.alive)) {
        this.orbs = [];
        if (this.enemies.length || this.spawnQueue.length > 0) {
          this.phase = 'RELOADING'; this.reloadTimer = RELOAD_DELAY; this.message = '墨珠已收，下一輪將自動起射。';
        } else if (this.drops.some((drop) => drop.kind === 'experience')) {
          this.phase = 'RECOVERING'; this.message = '經驗靈珠正在回收。';
        } else this.finishRound();
      }
    }
    if (this.hp <= 0) { this.state = 'GAMEOVER'; this.audio.play('fall'); }
    else if (this.state === 'WAVE_PLAY' && this.pendingLevelUps > 0) this.openLevelUpSelection();
  }

  private updateOrbs(dt: number): void {
    for (const orb of [...this.orbs]) {
      if (!orb.alive || this.phase !== 'FIRING') continue;
      moveWithSubsteps(orb, dt, orb.radius, (substep) => this.updateOrbSubstep(orb, substep));
    }
  }

  private updateOrbSubstep(orb: Orb, dt: number): boolean {
    this.tickCooldownMap(orb.hits, dt);
    this.tickCooldownMap(orb.tileHits, dt);
    this.tickCooldownMap(orb.chanceHits, dt);
    this.tickCooldownMap(orb.blockHits, dt);
    if (orb.x < WALL_MARGIN + orb.radius) {
      orb.x = WALL_MARGIN + orb.radius;
      const velocity = reflectFromWall(orb.vx, orb.vy, 1, 0);
      orb.vx = velocity.x; orb.vy = velocity.y; this.bounce(orb);
      if (this.phase === 'RECOVERING') return false;
    } else if (orb.x > WIDTH - WALL_MARGIN - orb.radius) {
      orb.x = WIDTH - WALL_MARGIN - orb.radius;
      const velocity = reflectFromWall(orb.vx, orb.vy, -1, 0);
      orb.vx = velocity.x; orb.vy = velocity.y; this.bounce(orb);
      if (this.phase === 'RECOVERING') return false;
    }
    if (orb.y < 35) {
      orb.y = 35;
      const velocity = reflectFromWall(orb.vx, orb.vy, 0, 1);
      orb.vx = velocity.x; orb.vy = velocity.y; this.bounce(orb);
      if (this.phase === 'RECOVERING') return false;
    }
    for (let index = 0; index < this.tiles.length; index++) {
      const tile = this.tiles[index];
      if (orb.tileHits.has(index)) continue;
      const hit = resolveCircleRect(orb, { x: tile.x, y: tile.y, width: 52, height: 52 });
      if (!hit) continue;
      orb.tileHits.set(index, 0.2);
      if (tile.id === 'windstone') { orb.vx *= 1.04; orb.vy *= 1.04; orb.damage *= 1.08; }
      if (tile.id === 'inkstone') this.cooldown = Math.max(0, this.cooldown - 0.12);
      if (tile.id === 'mirror') this.splitOrb(orb);
      this.bounce(orb); this.burst(orb.x, orb.y, COLORS.gold, 3);
      if (this.phase === 'RECOVERING') return false;
    }
    for (const block of this.bounceBlocks) {
      if (orb.blockHits.has(block.id)) continue;
      const hit = resolveCircleRect(orb, block);
      if (!hit) continue;
      orb.blockHits.set(block.id, 0.18);
      if (!orb.blockDamageBonus) {
        orb.damage *= 1.1;
        orb.blockDamageBonus = true;
      }
      block.flashTimer = 0.16;
      this.bounce(orb);
      this.burst(orb.x, orb.y, COLORS.gold, 8);
      this.audio.play('critical');
      if (this.phase === 'RECOVERING') return false;
    }
    if (this.chanceOrb && !orb.chanceHits.has(this.chanceOrb.id)) {
      const chance = this.chanceOrb;
      const hit = resolveCircleRect(orb, { x: chance.x, y: chance.y, width: CHANCE_ORB_SIZE, height: CHANCE_ORB_SIZE }, orb.loadoutId !== 'bamboo');
      if (hit) {
        orb.chanceHits.set(chance.id, 0.14);
        this.damageChanceOrb(orb.damage * starMultiplier(orb.temporaryStar) * (1 + this.damageBonus));
        if (orb.loadoutId !== 'bamboo') this.bounce(orb);
        if (this.phase === 'RECOVERING') return false;
      }
    }
    for (const enemy of [...this.enemies]) {
      if (!orb.alive || orb.hits.has(enemy.id)) continue;
      if (!resolveCircleRect(orb, enemy, orb.loadoutId !== 'bamboo')) continue;
      orb.hits.set(enemy.id, 0.15);
      this.hitEnemy(orb, enemy);
      if (orb.loadoutId !== 'bamboo') this.bounce(orb);
      if (this.phase === 'RECOVERING') return false;
    }
    if (orb.y > HEIGHT - 25) {
      if (orb.generation > 0) orb.alive = false;
      else this.enterRecovering();
      return false;
    }
    return true;
  }

  private tickCooldownMap(cooldowns: Map<number, number>, dt: number): void {
    for (const [id, remaining] of cooldowns) {
      if (remaining <= dt) cooldowns.delete(id);
      else cooldowns.set(id, remaining - dt);
    }
  }

  private hitEnemy(orb: Orb, enemy: Enemy): void {
    let damage = orb.damage * starMultiplier(orb.temporaryStar) * (1 + this.damageBonus) * this.getActivePowerMultiplier();
    const harmony = calculateHarmonies(this.loadout);
    if (harmony.counts.wind >= 3 && orb.loadoutId === 'bamboo') damage *= 1.25;
    if (this.scrolls.has('resonance')) damage *= 1 + harmony.activeLayers * 0.08;
    if (enemy.marked) damage *= 1.3;
    enemy.hp -= damage;
    if (harmony.counts.flame >= 2 && Math.random() < (this.scrolls.has('spring') ? 0.3 : 0.2)) {
      this.applyBurn(enemy, damage * (harmony.counts.flame >= 3 ? 0.18 : 0.12), 1.8);
    }
    if (orb.loadoutId === 'gold' && !this.goldMarkUsed) { enemy.marked = true; this.goldMarkUsed = true; }
    if (orb.loadoutId === 'focus') this.cooldown = Math.max(0, this.cooldown - 0.28);
    if (orb.loadoutId === 'tide') {
      if (harmony.counts.stillness >= 2) {
        enemy.slowStacks = Math.min(3, enemy.slowStacks + 1);
        enemy.slowTimer = Math.min(8, enemy.slowTimer + 2.5);
      } else {
        enemy.slowStacks = 1;
        enemy.slowTimer = 2.5;
      }
      if (orb.stars >= 2 && Math.random() < 0.12) this.hp = Math.min(this.maxHp, this.hp + 1);
      if (orb.stars >= 3 && enemy.y > this.playerY - 180) enemy.y = Math.max(130, enemy.y - 65);
    }
    if (orb.loadoutId === 'ember') {
      const radius = orb.stars >= 2 ? 82 : 58;
      for (const near of this.enemies) if (Math.hypot(near.x - enemy.x, near.y - enemy.y) < radius) {
        if (near !== enemy) near.hp -= damage * (harmony.counts.flame >= 3 ? 0.75 : 0.5);
        this.applyBurn(near, damage * (orb.stars >= 2 ? 0.12 : 0.07), orb.stars >= 2 ? 3.2 : 1.8);
      }
      this.burst(enemy.x, enemy.y, COLORS.vermilion, 10);
    }
    if (orb.loadoutId === 'fan' && orb.generation === 0 && Math.random() < (orb.stars >= 3 ? 0.48 : 0.28) + (harmony.counts.formation >= 2 ? 0.1 : 0) + (this.scrolls.has('spring') ? 0.1 : 0)) this.splitOrb(orb);
    if (orb.loadoutId === 'bamboo') {
      orb.pierceCount++;
      if (orb.stars >= 2) orb.damage += 1.5;
      if (orb.stars >= 3 && orb.pierceCount % 3 === 0) this.triggerBambooRift(enemy.x, enemy.y, damage);
    }
    this.damageChanceOrbAt(enemy.x, enemy.y, orb.loadoutId === 'ember' ? 82 : 18, damage);
    this.burst(enemy.x, enemy.y, orb.color, 4); this.audio.play('hit');
    if (enemy.hp <= 0) this.killEnemy(enemy);
  }

  private killEnemy(enemy: Enemy): void {
    const index = this.enemies.indexOf(enemy);
    if (index < 0) return;
    this.enemies.splice(index, 1); this.score += enemy.kind === 'boss' ? 500 : 100;
    this.record.best = Math.max(this.record.best, this.score); writeRecord(this.record);
    if (this.scrolls.has('waterfall')) this.verticalWave(enemy.x);
    this.drops.push({ x: enemy.x, y: enemy.y, vy: 0, alive: true, kind: 'experience', value: enemy.experience });
    if (Math.random() < (this.scrolls.has('spring') ? 0.28 : 0.17)) {
      this.drops.push({ x: enemy.x, y: enemy.y, vy: 90, alive: true, kind: 'heal', value: NORMAL_HEAL_VALUE });
    }
    this.addFloatingText(enemy.x, enemy.y - 20, `+${enemy.experience} 經驗`, COLORS.gold);
    this.burst(enemy.x, enemy.y, enemy.color, 12);
    if (enemy.kind === 'boss' && this.act === 3 && this.round === 5 && this.enemies.length === 0) this.audio.play('clear');
  }

  private bounce(orb: Orb): void {
    const capped = capVelocity(orb.vx, orb.vy);
    orb.vx = capped.x;
    orb.vy = capped.y;
    orb.bounces += 1; this.audio.play('bounce');
    const windLayers = calculateHarmonies(this.loadout).counts.wind;
    if (orb.bounces >= bounceLimit(windLayers)) this.enterRecovering();
    if (orb.loadoutId === 'ember' && orb.stars >= 3 && orb.bounces % 4 === 0) this.triggerFireLotus(orb.x, orb.y, orb.damage * this.getActivePowerMultiplier());
    if (this.scrolls.has('inkwave') && orb.bounces % 5 === 0) this.horizontalWave(orb.y);
  }

  private applyBurn(enemy: Enemy, damage: number, duration: number): void {
    enemy.burnTimer = Math.max(enemy.burnTimer, duration);
    enemy.burnDamage = Math.max(enemy.burnDamage, damage / this.getActivePowerMultiplier());
    enemy.burnTick = Math.min(enemy.burnTick, 0.45);
  }

  private triggerBambooRift(x: number, y: number, damage: number): void {
    for (const enemy of [...this.enemies]) {
      if (Math.hypot(enemy.x - x, enemy.y - y) > 102) continue;
      enemy.hp -= damage * 0.62;
      if (enemy.hp <= 0) this.killEnemy(enemy);
    }
    this.damageChanceOrbAt(x, y, 102, damage * 0.62);
    this.burst(x, y, COLORS.green, 24);
    this.audio.play('wave');
  }

  private triggerFireLotus(x: number, y: number, damage: number): void {
    for (const enemy of [...this.enemies]) {
      if (Math.hypot(enemy.x - x, enemy.y - y) > 148) continue;
      enemy.hp -= damage * 1.15;
      this.applyBurn(enemy, damage * 0.16, 2.4);
      if (enemy.hp <= 0) this.killEnemy(enemy);
    }
    this.damageChanceOrbAt(x, y, 148, damage * 1.15);
    this.burst(x, y, COLORS.vermilion, 28);
    this.audio.play('wave');
  }

  private updatePaperKite(dt: number): void {
    const fan = this.loadout.find((item) => item.id === 'fan' && item.stars >= 2);
    if (!fan || !this.enemies.length) return;
    this.kiteTimer -= dt;
    if (this.kiteTimer > 0) return;
    const formation = calculateHarmonies(this.loadout).counts.formation;
    this.kiteTimer = formation >= 3 ? 0.85 : 1.15;
    const target = this.enemies.reduce((nearest, enemy) => !nearest || enemy.y > nearest.y ? enemy : nearest, null as Enemy | null);
    if (!target) return;
    const damage = ORBS.fan.damage * (fan.stars >= 3 ? 0.9 : 0.62) * (formation >= 3 ? 1.35 : 1) * this.getActivePowerMultiplier();
    target.hp -= damage;
    this.damageChanceOrbAt(target.x, target.y, 18, damage);
    this.burst(target.x, target.y, COLORS.gray, 3); this.audio.play('hit');
    if (target.hp <= 0) this.killEnemy(target);
  }

  private splitOrb(source: Orb): void {
    const formation = calculateHarmonies(this.loadout).counts.formation;
    const shadowLimit = formation >= 2 ? MAX_SHADOWS : Math.floor(MAX_SHADOWS * 0.75);
    const shadows = this.orbs.filter((orb) => orb.generation > 0 && orb.alive).length;
    if (source.generation >= 1 || shadows >= shadowLimit || this.orbs.length >= MAX_ORBS) return;
    const speed = Math.min(MAX_SHADOW_SPEED, MAX_ORB_SPEED);
    for (const angle of [-0.3, 0.3]) {
      if (this.orbs.length >= MAX_ORBS || this.orbs.filter((orb) => orb.generation > 0 && orb.alive).length >= shadowLimit) break;
      const baseAngle = Math.atan2(source.vy, source.vx) + angle;
      this.orbs.push({
        ...source, id: ++this.nextOrbId, vx: Math.cos(baseAngle) * speed, vy: Math.sin(baseAngle) * speed,
        damage: source.damage * (source.stars >= 3 ? 0.72 : 0.55), generation: 1, main: false,
        hits: new Map(), tileHits: new Map(), chanceHits: new Map(), blockHits: new Map(),
        bounces: source.bounces, pierceCount: 0, alive: true,
      });
    }
  }

  private updateEnemies(dt: number): void {
    for (const enemy of [...this.enemies]) {
      if (enemy.burnTimer > 0) {
        enemy.burnTimer = Math.max(0, enemy.burnTimer - dt);
        enemy.burnTick -= dt;
        if (enemy.burnTick <= 0) {
          enemy.burnTick = 0.45;
          enemy.hp -= enemy.burnDamage * this.getActivePowerMultiplier();
          this.burst(enemy.x, enemy.y, COLORS.vermilion, 2);
          if (enemy.hp <= 0) { this.killEnemy(enemy); continue; }
        }
      }
      enemy.slowTimer = Math.max(0, enemy.slowTimer - dt);
      if (enemy.slowTimer === 0) enemy.slowStacks = 0;
      const slowFactor = enemy.slowStacks > 0 ? Math.max(0.35, 0.65 - enemy.slowStacks * 0.1) : 1;
      enemy.y += enemy.speed * slowFactor * dt;
      if (enemy.kind === 'boss') {
        enemy.fireTimer -= dt;
        if (enemy.bossName === '斷橋殘影') {
          if (enemy.fireTimer <= 0) {
            enemy.x = 95 + Math.random() * 350;
            enemy.fireTimer = 4;
            this.fireInkScreen();
          }
        } else if (enemy.fireTimer <= 0) {
          enemy.fireTimer = enemy.bossName === '萬紙妖塔' ? 3.2 : 5;
          if (enemy.bossName === '萬紙妖塔') {
            this.fireBossVolley(enemy);
          } else if (enemy.bossName === '斷橋殘影') this.fireInkScreen();
        }
      } else if (enemy.kind === 'sentinel') {
        enemy.fireTimer -= dt;
        if (enemy.fireTimer <= 0) {
          enemy.fireTimer = 2.8;
          this.fireEnemyShot(enemy);
        }
      }
      if (enemy.y > PLAYER_Y - 35) {
        this.damagePlayer(1); enemy.y = 240; enemy.hp = Math.max(1, enemy.hp - 10); this.burst(this.playerX, this.playerY, COLORS.vermilion, 16);
      }
    }
  }

  private fireEnemyShot(enemy: Enemy): void {
    const angle = Math.atan2(this.playerY - enemy.y, this.playerX - enemy.x);
    this.enemyShots.push({
      x: enemy.x, y: enemy.y + enemy.height / 2,
      vx: Math.cos(angle) * 230, vy: Math.sin(angle) * 230, delay: 0.28, alive: true,
    });
  }

  private fireBossVolley(enemy: Enemy): void {
    const base = Math.atan2(this.playerY - enemy.y, this.playerX - enemy.x);
    for (const offset of [-0.24, 0, 0.24]) {
      const angle = base + offset;
      this.enemyShots.push({ x: enemy.x, y: enemy.y + enemy.height / 2, vx: Math.cos(angle) * 210, vy: Math.sin(angle) * 210, delay: 0.7, alive: true });
    }
  }

  private fireInkScreen(): void {
    for (let x = 35; x < WIDTH - 20; x += 38) {
      this.enemyShots.push({ x, y: this.playerY - 155, vx: 0, vy: 135, delay: 0.55, alive: true });
    }
    this.burst(WIDTH / 2, this.playerY - 155, COLORS.vermilion, 28);
  }

  private updateEnemyShots(dt: number): void {
    for (const shot of this.enemyShots) {
      if (shot.delay > 0) { shot.delay = Math.max(0, shot.delay - dt); continue; }
      shot.x += shot.vx * dt; shot.y += shot.vy * dt;
      if (Math.hypot(shot.x - this.playerX, shot.y - this.playerY) < PLAYER_RADIUS + 8) {
        shot.alive = false; this.damagePlayer(1); this.burst(this.playerX, this.playerY, COLORS.vermilion, 10);
      }
      if (shot.x < -15 || shot.x > WIDTH + 15 || shot.y > HEIGHT) shot.alive = false;
    }
    this.enemyShots = this.enemyShots.filter((shot) => shot.alive);
  }

  private updateDrops(dt: number): void {
    for (const drop of this.drops) {
      if (!drop.alive) continue;
      if (drop.kind === 'experience') {
        const dx = this.playerX - drop.x;
        const dy = this.playerY - drop.y;
        const distance = Math.hypot(dx, dy) || 1;
        const speed = Math.min(900, 260 + distance * 1.15);
        drop.x += dx / distance * speed * dt;
        drop.y += dy / distance * speed * dt;
        if (distance < PLAYER_RADIUS + 8) {
          drop.alive = false; this.awardExperience(drop.value); this.audio.play('pickup');
          this.burst(this.playerX, this.playerY - 12, COLORS.gold, 6);
        }
        continue;
      }
      if (drop.kind === 'rare-heal') {
        if (!drop.landed) {
          drop.y = Math.min(860, drop.y + POTION_FALL_SPEED * dt);
          if (drop.y >= 860) drop.landed = true;
        } else {
          drop.remainingTime -= dt;
          if (drop.remainingTime <= 0) {
            drop.alive = false;
            this.burst(drop.x, drop.y, COLORS.green, 8);
            continue;
          }
        }
        if (Math.hypot(drop.x - this.playerX, drop.y - this.playerY) < PLAYER_RADIUS + 18) {
          const pickup = resolvePotionPickup(this.hp, this.shield);
          this.hp = pickup.hp;
          this.shield = pickup.shield;
          drop.alive = false;
          this.audio.play('pickup');
          this.burst(drop.x, drop.y, COLORS.green, 18);
          this.addFloatingText(drop.x, drop.y - 20, `氣血 +${pickup.healed}${pickup.shieldGained ? `・護盾 +${pickup.shieldGained}` : ''}`, COLORS.green);
        }
        continue;
      }
      drop.y += drop.vy * dt;
      if (Math.hypot(drop.x - this.playerX, drop.y - this.playerY) < PLAYER_RADIUS + 12) {
        drop.alive = false; this.hp = Math.min(this.maxHp, this.hp + drop.value); this.audio.play('pickup'); this.burst(drop.x, drop.y, COLORS.blue, 12);
      } else if (drop.y > HEIGHT) drop.alive = false;
    }
    this.drops = this.drops.filter((drop) => drop.alive);
  }

  private awardExperience(amount: number): void {
    const progression = advanceExperience(this.level, this.xp, amount);
    this.level = progression.level;
    this.xp = progression.xp;
    this.pendingLevelUps += progression.levelsGained;
    if (this.level === MAX_LEVEL) {
      const overflow = Math.floor((progression.overflowXp - this.overflowConverted) / 25);
      if (overflow > 0) {
        this.overflowConverted += overflow * 25;
        for (let i = 0; i < overflow; i++) {
          if (this.hp < this.maxHp) this.hp++;
          else this.damageBonus = Math.min(0.5, this.damageBonus + 0.02);
        }
        this.message = `滿級溢位經驗化為氣血／增傷（全體增傷 ${Math.round(this.damageBonus * 100)}%）。`;
      }
    }
    this.addFloatingText(this.playerX, this.playerY - 54, `經驗 +${amount}`, COLORS.gold);
  }

  private openLevelUpSelection(): void {
    if (this.pendingLevelUps <= 0) return;
    this.returnState = this.state;
    this.returnPhase = this.phase;
    this.state = 'REWARD';
    this.selectionKind = 'level-up';
    this.selectionOptions = getLevelUpChoices(this.loadout);
    this.keys.clear();
    if (this.selectionOptions.length === 0) {
      this.pendingLevelUps = 0;
      this.selectionKind = null;
      this.state = this.returnState;
      this.phase = this.returnPhase;
      this.message = '已無可選升級，溢位經驗已轉為增益。';
    }
  }

  private updateParticles(dt: number): void {
    for (const particle of this.particles) { particle.life -= dt; particle.x += particle.vx * dt; particle.y += particle.vy * dt; }
    this.particles = this.particles.filter((particle) => particle.life > 0);
  }

  private updateFloatingTexts(dt: number): void {
    for (const text of this.floatingTexts) { text.life -= dt; text.y -= 24 * dt; }
    this.floatingTexts = this.floatingTexts.filter((text) => text.life > 0);
  }

  private addFloatingText(x: number, y: number, text: string, color: string): void {
    if (this.floatingTexts.length >= 40) this.floatingTexts.shift();
    this.floatingTexts.push({ x, y, text, color, life: 0.9, maxLife: 0.9 });
  }

  private burst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count && this.particles.length < MAX_PARTICLES; i++) {
      const angle = Math.random() * Math.PI * 2; const speed = 25 + Math.random() * 110; const life = 0.25 + Math.random() * 0.5;
      this.particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life, maxLife: life, color, radius: 1 + Math.random() * 3 });
    }
  }

  private horizontalWave(y: number): void {
    const damage = 24 * this.getActivePowerMultiplier();
    for (const enemy of [...this.enemies]) if (Math.abs(enemy.y - y) < 46) enemy.hp -= damage;
    for (const enemy of [...this.enemies]) if (enemy.hp <= 0) this.killEnemy(enemy);
    if (this.chanceOrb && Math.abs(this.chanceOrb.y - y) < 46) this.damageChanceOrb(damage, true);
    this.burst(WIDTH / 2, y, COLORS.blue, 24); this.audio.play('wave');
  }
  private verticalWave(x: number): void {
    const damage = 20 * this.getActivePowerMultiplier();
    for (const enemy of [...this.enemies]) if (Math.abs(enemy.x - x) < 38) enemy.hp -= damage;
    for (const enemy of [...this.enemies]) if (enemy.hp <= 0) this.killEnemy(enemy);
    if (this.chanceOrb && Math.abs(this.chanceOrb.x - x) < 38) this.damageChanceOrb(damage, true);
    this.burst(x, HEIGHT / 2, COLORS.blue, 18); this.audio.play('wave');
  }

  private enterRecovering(): void {
    if (this.phase === 'RECOVERING') return;
    this.phase = 'RECOVERING'; this.orbs = this.orbs.filter((orb) => orb.alive); this.volleyQueue = [];
  }
  private finishRound(): void {
    this.chanceOrb = null;
    this.chanceSpawnTimer = null;
    const bossReward = this.round === 5 ? this.grantBossTreasure() : '';
    if (this.act === 3 && this.round === 5) {
      this.state = 'VICTORY'; this.message = bossReward; this.audio.play('clear'); this.publish(); return;
    }
    if (this.round === 5) { this.act++; this.round = 1; }
    else this.round++;
    if (this.round === 1 && this.act > 1) {
      const harmony = calculateHarmonies(this.loadout);
      this.hp = Math.min(this.maxHp, this.hp + (harmony.counts.stillness >= 3 ? 2 : 1));
    }
    this.audio.play('clear');
    this.beginRound();
    this.message = bossReward;
    this.publish();
  }

  private grantBossTreasure(): string {
    const scrollIndices = this.act === 2 ? [1, 3] : [this.act - 1];
    const grantedScrolls = scrollIndices.map((index) => SCROLLS[index]).filter((scroll) => {
      if (this.scrolls.has(scroll.id)) return false;
      this.scrolls.add(scroll.id);
      return true;
    });
    const tile = TILES[this.act - 1];
    const x = 76 + 97 * (this.act - 1);
    this.tiles.push({ id: tile.id, x, y: 610 });
    const names = [...grantedScrolls.map((scroll) => scroll.name), tile.name].join('、');
    return `首領遺物已自動入局：${names}。`;
  }

  private bindInput(canvas: HTMLCanvasElement): void {
    canvas.addEventListener('pointermove', (event) => {
      if (this.state === 'WAVE_PLAY' && event.pointerType === 'mouse') {
        this.updateAimAngle(this.screenToWorld(event.clientX, event.clientY));
      }
    });
    window.addEventListener('keydown', (event) => {
      if (event.code.startsWith('Arrow') || event.code === 'Space') event.preventDefault();
      this.keys.add(event.code);
      if (event.repeat) return;
      if (event.code === 'Space' && this.state === 'WAVE_PLAY') this.useRecall();
      if (event.code === 'KeyP' || event.code === 'Escape') this.togglePause();
    });
    window.addEventListener('keyup', (event) => this.keys.delete(event.code));
  }

  screenToWorld(clientX: number, clientY: number): Vec2 {
    const bounds = this.canvas.getBoundingClientRect();
    return { x: (clientX - bounds.left) * WIDTH / bounds.width, y: (clientY - bounds.top) * HEIGHT / bounds.height };
  }

  private clampPlayerX(x: number): number { return Math.max(PLAYER_MIN_X, Math.min(PLAYER_MAX_X, x)); }
  private clampPlayerY(y: number): number { return Math.max(PLAYER_MIN_Y, Math.min(PLAYER_MAX_Y, y)); }
  private onVisibilityChange = (): void => {
    if (document.hidden && this.state === 'WAVE_PLAY') this.togglePause();
  };

  private frame = (time: number): void => {
    const elapsed = this.previousTime ? Math.min(MAX_FRAME_DT, (time - this.previousTime) / 1000) : 0;
    this.previousTime = time;
    if (this.state === 'WAVE_PLAY') {
      this.accumulator += elapsed;
      while (this.accumulator >= FIXED_STEP) { this.update(FIXED_STEP); this.accumulator -= FIXED_STEP; }
    }
    this.renderer.render(this.renderScene());
    if (time - this.lastUiTime > 100) { this.publish(); this.lastUiTime = time; }
    this.frameId = requestAnimationFrame(this.frame);
  };

  private renderScene(): RenderScene {
    return {
      state: this.state, orbs: this.orbs, enemies: this.enemies, enemyShots: this.enemyShots,
      particles: this.particles, floatingTexts: this.floatingTexts,
      playerX: this.playerX, playerY: this.playerY, hp: this.hp, maxHp: this.maxHp, aimAngle: this.aimAngle,
      shield: this.shield, maxShield: this.maxShield,
      aimRadius: ORB_RADIUS,
      recallReady: this.cooldown <= 0, drops: this.drops,
      tiles: this.tiles.map((tile) => ({ x: tile.x, y: tile.y, name: TILES.find((entry) => entry.id === tile.id)?.name ?? '' })),
      chanceOrb: this.chanceOrb, bounceBlocks: this.bounceBlocks,
      buffTiles: this.buffTiles.map((tile) => ({ ...tile, remainingWaves: remainingBuffRounds(tile.expiresWave, (this.act - 1) * 5 + this.round) })),
      activeFireRate: this.fireRateGrace > 0, activePower: this.powerGrace > 0, visualTime: this.visualTime,
      bossName: this.enemies.find((enemy) => enemy.kind === 'boss')?.bossName ?? null,
    };
  }

  private snapshot(): GameSnapshot {
    const harmony = calculateHarmonies(this.loadout);
    const remainingEnemies = this.enemies.length + this.spawnQueue.length;
    return {
      state: this.state, phase: this.phase, act: this.act, round: this.round, hp: this.hp, maxHp: this.maxHp, shield: this.shield, maxShield: this.maxShield, score: this.score,
      best: this.record.best, loadout: this.loadout.map((item) => ({ ...item })),
      harmony: harmony.names.join('・'), activeLayers: harmony.activeLayers, fired: this.orbs.filter((orb) => orb.alive).length,
      cooldown: this.cooldown, recoverReady: this.flightTime >= 8 && this.phase === 'FIRING', speedMode: this.speedMode,
      muted: this.record.muted, message: this.message, boss: this.waveConfig?.boss ?? null,
      level: this.level, xp: this.xp, nextXp: nextExperienceThreshold(this.level),
      selectionCount: this.selectionCount, pendingLevelUps: this.pendingLevelUps, selectionKind: this.selectionKind,
      selectionOptions: this.selectionOptions.map((option) => ({ ...option })),
      remainingEnemies, waveNumber: (this.act - 1) * 5 + this.round,
      activeFireRate: this.fireRateGrace > 0, activePower: this.powerGrace > 0,
      buffTiles: this.buffTiles.map((tile) => ({ ...tile, remainingWaves: remainingBuffRounds(tile.expiresWave, (this.act - 1) * 5 + this.round) })),
    };
  }
  private publish(): void { this.ui.update(this.snapshot()); }
  destroy(): void { cancelAnimationFrame(this.frameId); document.removeEventListener('visibilitychange', this.onVisibilityChange); }
}

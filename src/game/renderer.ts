import { CHANCE_ORB_FLASH_TIME, CHANCE_ORB_LIFETIME, CHANCE_ORB_SIZE, COLORS, CHANCE_BUFF_TILE_SIZE, HEIGHT, PLAYER_MIN_Y, WALL_MARGIN, WIDTH } from './constants';
import { getLauncherMuzzleWorld } from './launcher';
import type { ChanceBuffTileView, ChanceBounceBlock, ChanceOrb, Drop, Enemy, EnemyShot, FloatingText, Orb, Particle } from './types';

const AIM_PREVIEW_MAX_WALL_BOUNCES = 2;

export interface RenderScene {
  state: string; orbs: Orb[]; enemies: Enemy[]; particles: Particle[];
  enemyShots: EnemyShot[]; floatingTexts: FloatingText[];
  playerX: number; playerY: number; hp: number; maxHp: number; shield: number; maxShield: number; aimAngle: number; aimRadius: number;
  recallReady: boolean; drops: Drop[];
  chanceOrb: ChanceOrb | null; bounceBlocks: ChanceBounceBlock[]; buffTiles: ChanceBuffTileView[];
  activeFireRate: boolean; activePower: boolean; visualTime: number;
  tiles: Array<{ x: number; y: number; name: string }>;
  bossName: string | null;
}

export class GameRenderer {
  private readonly context: CanvasRenderingContext2D;
  private readonly paper: HTMLCanvasElement;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('此瀏覽器無法建立 Canvas 2D 繪圖環境。');
    this.context = context;
    this.paper = document.createElement('canvas');
    this.paper.width = WIDTH; this.paper.height = HEIGHT;
    this.drawPaper();
    this.resize();
    window.addEventListener('resize', this.resize);
  }

  private resize = (): void => {
    const bounds = this.canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    this.canvas.width = Math.round(bounds.width * dpr);
    this.canvas.height = Math.round(bounds.height * dpr);
    this.context.setTransform(this.canvas.width / WIDTH, 0, 0, this.canvas.height / HEIGHT, 0, 0);
  };

  private drawPaper(): void {
    const ctx = this.paper.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = COLORS.paper; ctx.fillRect(0, 0, WIDTH, HEIGHT);
    for (let i = 0; i < 520; i++) {
      const x = (i * 127.1) % WIDTH; const y = (i * 311.7) % HEIGHT;
      ctx.globalAlpha = 0.045 + (i % 4) * 0.01;
      ctx.fillStyle = i % 2 ? '#7C705E' : '#FFFDF7';
      ctx.fillRect(x, y, 1 + (i % 3), 1);
    }
    ctx.globalAlpha = 0.08; ctx.fillStyle = COLORS.gray;
    ctx.beginPath(); ctx.moveTo(0, 250); ctx.lineTo(90, 190); ctx.lineTo(163, 250); ctx.lineTo(252, 166);
    ctx.lineTo(354, 255); ctx.lineTo(436, 202); ctx.lineTo(WIDTH, 250); ctx.lineTo(WIDTH, 310); ctx.lineTo(0, 310); ctx.fill();
    ctx.globalAlpha = 1;
  }

  render(scene: RenderScene): void {
    const ctx = this.context;
    ctx.setTransform(this.canvas.width / WIDTH, 0, 0, this.canvas.height / HEIGHT, 0, 0);
    ctx.drawImage(this.paper, 0, 0);
    ctx.strokeStyle = 'rgba(30,32,34,.24)'; ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, WIDTH - 24, HEIGHT - 24);
    this.drawArenaMarks(ctx);
    for (const tile of scene.tiles) this.drawTile(ctx, tile.x, tile.y, tile.name);
    for (const block of scene.bounceBlocks) this.drawChanceBounceBlock(ctx, block);
    for (const tile of scene.buffTiles) this.drawChanceBuffTile(ctx, tile, scene.visualTime);
    if (scene.chanceOrb) this.drawChanceOrb(ctx, scene.chanceOrb, scene.visualTime);
    for (const enemy of scene.enemies) this.drawEnemy(ctx, enemy);
    for (const drop of scene.drops) if (drop.alive) this.drawDrop(ctx, drop, scene.visualTime);
    for (const shot of scene.enemyShots) this.drawEnemyShot(ctx, shot, scene.playerY);
    for (const particle of scene.particles) {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color; ctx.beginPath(); ctx.arc(particle.x, particle.y, particle.radius, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const text of scene.floatingTexts) {
      ctx.globalAlpha = Math.max(0, text.life / text.maxLife);
      ctx.fillStyle = text.color; ctx.font = 'bold 15px serif'; ctx.textAlign = 'center';
      ctx.fillText(text.text, text.x, text.y);
    }
    ctx.globalAlpha = 1;
    if (scene.state === 'WAVE_PLAY') {
      ctx.beginPath(); ctx.arc(scene.playerX, scene.playerY, 86, 0, Math.PI * 2);
      ctx.strokeStyle = scene.recallReady ? 'rgba(201,59,43,.26)' : 'rgba(47,107,126,.13)'; ctx.lineWidth = 2; ctx.stroke();
      if (scene.activeFireRate || scene.activePower) {
        ctx.beginPath(); ctx.arc(scene.playerX, scene.playerY + 10, 34, 0, Math.PI * 2);
        ctx.strokeStyle = scene.activePower ? 'rgba(201,59,43,.78)' : 'rgba(62,110,79,.78)';
        ctx.lineWidth = 3; ctx.stroke();
      }
    }
    this.drawPlayer(ctx, scene.playerX, scene.playerY, scene.hp, scene.maxHp, scene.shield, scene.maxShield, scene.aimAngle);
    for (const orb of scene.orbs) if (orb.alive) this.drawOrb(ctx, orb);
    if (scene.state === 'WAVE_PLAY') this.drawAim(ctx, scene.playerX, scene.playerY, scene.aimAngle, scene.aimRadius);
    if (scene.bossName) {
      ctx.fillStyle = COLORS.vermilion; ctx.font = 'bold 18px serif'; ctx.textAlign = 'center';
      ctx.fillText(`首領・${scene.bossName}`, WIDTH / 2, 48);
    }
    ctx.globalAlpha = 1;
  }

  private drawArenaMarks(ctx: CanvasRenderingContext2D): void {
    ctx.strokeStyle = 'rgba(30,32,34,.22)'; ctx.lineWidth = 1;
    ctx.setLineDash([4, 8]); ctx.beginPath(); ctx.moveTo(24, PLAYER_MIN_Y); ctx.lineTo(WIDTH - 24, PLAYER_MIN_Y); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = 'rgba(30,32,34,.5)'; ctx.font = '10px serif'; ctx.textAlign = 'left'; ctx.fillText('走位安全區', 28, PLAYER_MIN_Y - 7);
    ctx.setLineDash([3, 10]); ctx.strokeStyle = 'rgba(30,32,34,.15)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(28, 790); ctx.lineTo(WIDTH - 28, 790); ctx.stroke(); ctx.setLineDash([]);
    ctx.fillStyle = COLORS.vermilion; ctx.fillRect(WIDTH - 42, HEIGHT - 72, 18, 18);
    ctx.fillStyle = COLORS.paper; ctx.font = '12px serif'; ctx.textAlign = 'center'; ctx.fillText('玄', WIDTH - 33, HEIGHT - 58);
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, enemy: Enemy): void {
    ctx.save(); ctx.translate(enemy.x, enemy.y);
    ctx.fillStyle = enemy.color; ctx.strokeStyle = COLORS.ink; ctx.lineWidth = 2;
    if (enemy.kind === 'paper') {
      ctx.beginPath(); ctx.moveTo(0, -enemy.height / 2); ctx.lineTo(enemy.width / 2, 0); ctx.lineTo(0, enemy.height / 2); ctx.lineTo(-enemy.width / 2, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (enemy.kind === 'boss') {
      ctx.beginPath(); ctx.roundRect(-enemy.width / 2, -enemy.height / 2, enemy.width, enemy.height, 8); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COLORS.paper; ctx.font = 'bold 13px serif'; ctx.textAlign = 'center'; ctx.fillText('鎮', 0, 5);
    } else if (enemy.kind === 'inkstone') {
      ctx.beginPath(); ctx.roundRect(-enemy.width / 2, -enemy.height / 2, enemy.width, enemy.height, 4); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = COLORS.pale; ctx.beginPath(); ctx.moveTo(-12, -8); ctx.lineTo(12, 8); ctx.stroke();
    } else if (enemy.kind === 'sentinel') {
      ctx.beginPath(); ctx.moveTo(0, -enemy.height / 2); ctx.lineTo(enemy.width / 2, enemy.height / 2); ctx.lineTo(-enemy.width / 2, enemy.height / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = COLORS.paper; ctx.beginPath(); ctx.arc(0, 4, 4, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.beginPath(); ctx.arc(0, 0, enemy.width / 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.strokeStyle = COLORS.paper; ctx.beginPath(); ctx.moveTo(-5, -2); ctx.lineTo(5, 2); ctx.stroke();
    }
    if (enemy.marked) { ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, enemy.width / 2 + 5, 0, Math.PI * 2); ctx.stroke(); }
    ctx.fillStyle = '#D6D0C5'; ctx.fillRect(-enemy.width / 2, enemy.height / 2 + 5, enemy.width, 4);
    ctx.fillStyle = COLORS.vermilion; ctx.fillRect(-enemy.width / 2, enemy.height / 2 + 5, enemy.width * Math.max(0, enemy.hp / enemy.maxHp), 4);
    ctx.restore();
  }

  private drawOrb(ctx: CanvasRenderingContext2D, orb: Orb): void {
    ctx.save(); ctx.shadowColor = orb.color; ctx.shadowBlur = orb.main ? 12 : 5;
    ctx.fillStyle = orb.color; ctx.beginPath(); ctx.arc(orb.x, orb.y, orb.radius, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = COLORS.paper; ctx.lineWidth = 1.5; ctx.stroke(); ctx.shadowBlur = 0;
    if (orb.main) {
      ctx.fillStyle = COLORS.gold;
      for (let i = 0; i < orb.stars; i++) { ctx.beginPath(); ctx.arc(orb.x - (orb.stars - 1) * 3 + i * 6, orb.y - orb.radius - 3, 1.7, 0, Math.PI * 2); ctx.fill(); }
    }
    ctx.restore();
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, x: number, y: number, hp: number, maxHp: number, shield: number, maxShield: number, aimAngle: number): void {
    ctx.fillStyle = COLORS.ink; ctx.beginPath(); ctx.moveTo(x, y - 22); ctx.lineTo(x + 25, y + 18); ctx.lineTo(x - 25, y + 18); ctx.closePath(); ctx.fill();
    ctx.fillStyle = COLORS.paper; ctx.fillRect(x - 25, y + 25, 50, 5);
    ctx.fillStyle = COLORS.vermilion; ctx.fillRect(x - 25, y + 25, 50 * Math.max(0, hp / maxHp), 5);
    if (shield > 0) {
      ctx.fillStyle = 'rgba(47,107,126,.2)'; ctx.fillRect(x - 25, y + 32, 50, 4);
      ctx.fillStyle = COLORS.blue; ctx.fillRect(x - 25, y + 32, 50 * Math.min(1, shield / Math.max(1, maxShield)), 4);
    }
    ctx.save(); ctx.translate(x, y - 18); ctx.rotate(aimAngle);
    ctx.fillStyle = COLORS.ink; ctx.fillRect(0, -5, 30, 10);
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2; ctx.strokeRect(4, -3, 22, 6);
    ctx.fillStyle = COLORS.vermilion; ctx.beginPath(); ctx.arc(30, 0, 3, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  private drawAim(ctx: CanvasRenderingContext2D, playerX: number, playerY: number, aimAngle: number, radius: number): void {
    let x = getLauncherMuzzleWorld(aimAngle, playerX, playerY).x;
    let y = getLauncherMuzzleWorld(aimAngle, playerX, playerY).y;
    let vx = Math.cos(aimAngle); let vy = Math.sin(aimAngle);
    if (vy >= -0.02) return;
    ctx.setLineDash([7, 7]); ctx.strokeStyle = COLORS.vermilion; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(x, y);
    let wallBounces = 0;
    for (;;) {
      const topDistance = (35 - y) / vy;
      const left = WALL_MARGIN + radius;
      const right = WIDTH - WALL_MARGIN - radius;
      const wallDistance = vx < 0 ? (left - x) / vx : (right - x) / vx;
      if (wallDistance > 0 && wallDistance < topDistance) {
        x += vx * wallDistance; y += vy * wallDistance; ctx.lineTo(x, y);
        if (wallBounces >= AIM_PREVIEW_MAX_WALL_BOUNCES) break;
        wallBounces++;
        vx *= -1;
      } else {
        x += vx * topDistance; y = 35; ctx.lineTo(x, y); break;
      }
    }
    ctx.stroke(); ctx.setLineDash([]);
  }

  private drawDrop(ctx: CanvasRenderingContext2D, drop: Drop, visualTime: number): void {
    if (drop.kind === 'rare-heal') {
      if (drop.landed && drop.remainingTime <= 2 && Math.floor(visualTime * 8) % 2 === 0) return;
      ctx.save();
      ctx.shadowColor = COLORS.gold; ctx.shadowBlur = 12;
      ctx.fillStyle = '#7EADB0'; ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(drop.x - 8, drop.y - 12); ctx.lineTo(drop.x - 5, drop.y - 17);
      ctx.lineTo(drop.x + 5, drop.y - 17); ctx.lineTo(drop.x + 8, drop.y - 12);
      ctx.lineTo(drop.x + 12, drop.y + 7); ctx.quadraticCurveTo(drop.x, drop.y + 16, drop.x - 12, drop.y + 7);
      ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.shadowBlur = 0; ctx.fillStyle = COLORS.gold; ctx.fillRect(drop.x - 3, drop.y - 7, 6, 12);
      ctx.fillRect(drop.x - 6, drop.y - 4, 12, 6);
      ctx.restore();
      return;
    }
    const color = drop.kind === 'experience' ? COLORS.gold : '#7EADB0';
    const edge = drop.kind === 'experience' ? '#725115' : '#315F62';
    ctx.fillStyle = color; ctx.strokeStyle = edge; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(drop.x, drop.y - 10); ctx.quadraticCurveTo(drop.x + 12, drop.y + 3, drop.x, drop.y + 10); ctx.quadraticCurveTo(drop.x - 12, drop.y + 3, drop.x, drop.y - 10); ctx.fill(); ctx.stroke();
    if (drop.kind === 'experience') {
      ctx.fillStyle = COLORS.paper; ctx.beginPath(); ctx.arc(drop.x, drop.y, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  private drawEnemyShot(ctx: CanvasRenderingContext2D, shot: EnemyShot, playerY: number): void {
    if (shot.delay > 0) {
      ctx.save(); ctx.globalAlpha = 0.22; ctx.strokeStyle = COLORS.vermilion; ctx.lineWidth = 2;
      ctx.setLineDash([5, 7]); ctx.beginPath(); ctx.moveTo(shot.x, shot.y); ctx.lineTo(shot.x + shot.vx * 0.25, playerY - 10); ctx.stroke();
      ctx.setLineDash([]); ctx.restore(); return;
    }
    ctx.fillStyle = COLORS.vermilion; ctx.strokeStyle = '#6D211A'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(shot.x, shot.y, 7, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
  }

  private drawTile(ctx: CanvasRenderingContext2D, x: number, y: number, name: string): void {
    ctx.fillStyle = 'rgba(196,146,43,.28)'; ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2;
    ctx.fillRect(x - 25, y - 25, 50, 50); ctx.strokeRect(x - 25, y - 25, 50, 50);
    ctx.fillStyle = COLORS.ink; ctx.font = '11px serif'; ctx.textAlign = 'center'; ctx.fillText(name.slice(0, 2), x, y + 4);
  }

  private drawChanceOrb(ctx: CanvasRenderingContext2D, chance: ChanceOrb, visualTime: number): void {
    const flashing = chance.lifeRemaining <= CHANCE_ORB_FLASH_TIME && Math.floor(visualTime * 8) % 2 === 0;
    ctx.save(); ctx.translate(chance.x, chance.y); ctx.rotate(visualTime * 0.28);
    ctx.globalAlpha = flashing ? 0.48 : 1;
    ctx.shadowColor = COLORS.gold; ctx.shadowBlur = 20;
    const glow = ctx.createRadialGradient(0, 0, 3, 0, 0, CHANCE_ORB_SIZE * 0.8);
    glow.addColorStop(0, 'rgba(255,244,198,.94)'); glow.addColorStop(1, 'rgba(196,146,43,0)');
    ctx.fillStyle = glow; ctx.beginPath(); ctx.arc(0, 0, CHANCE_ORB_SIZE * 0.8, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0; ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, 23, 0, Math.PI * 2); ctx.stroke();
    ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, 18, Math.PI * 0.12, Math.PI * 1.45); ctx.stroke();
    ctx.fillStyle = '#FFF4C6'; ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.arc(0, 0, CHANCE_ORB_SIZE / 2, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.fillStyle = COLORS.gold; ctx.font = 'bold 18px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText('緣', 0, 1);
    ctx.rotate(-visualTime * 0.28);
    ctx.strokeStyle = 'rgba(107,112,116,.38)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, 29, -Math.PI / 2, Math.PI * 1.5); ctx.stroke();
    ctx.strokeStyle = COLORS.vermilion; ctx.beginPath(); ctx.arc(0, 0, 29, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * chance.lifeRemaining / CHANCE_ORB_LIFETIME); ctx.stroke();
    ctx.fillStyle = '#D6D0C5'; ctx.fillRect(-18, 25, 36, 4);
    ctx.fillStyle = COLORS.vermilion; ctx.fillRect(-18, 25, 36 * Math.max(0, chance.hp / chance.maxHp), 4);
    ctx.restore(); ctx.globalAlpha = 1;
  }

  private drawChanceBounceBlock(ctx: CanvasRenderingContext2D, block: ChanceBounceBlock): void {
    ctx.save(); ctx.translate(block.x, block.y);
    ctx.fillStyle = block.flashTimer > 0 ? '#D8C89B' : '#9FAEAA';
    ctx.strokeStyle = COLORS.ink; ctx.lineWidth = 2;
    ctx.fillRect(-block.width / 2, -block.height / 2, block.width, block.height);
    ctx.strokeRect(-block.width / 2, -block.height / 2, block.width, block.height);
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 1;
    ctx.strokeRect(-block.width / 2 + 4, -block.height / 2 + 4, block.width - 8, block.height - 8);
    ctx.beginPath(); ctx.moveTo(-block.width / 2 + 5, 0); ctx.lineTo(0, -block.height / 2 + 4); ctx.lineTo(block.width / 2 - 5, 0); ctx.stroke();
    ctx.restore();
  }

  private drawChanceBuffTile(ctx: CanvasRenderingContext2D, tile: ChanceBuffTileView, visualTime: number): void {
    const fireRate = tile.type === 'FIRE_RATE_TILE';
    const color = fireRate ? COLORS.green : COLORS.vermilion;
    ctx.save(); ctx.translate(tile.x, tile.y);
    ctx.globalAlpha = 0.82;
    ctx.fillStyle = fireRate ? 'rgba(47,107,126,.18)' : 'rgba(201,59,43,.16)';
    ctx.strokeStyle = tile.flashTimer > 0 ? COLORS.gold : color; ctx.lineWidth = 2;
    ctx.fillRect(-CHANCE_BUFF_TILE_SIZE / 2, -CHANCE_BUFF_TILE_SIZE / 2, CHANCE_BUFF_TILE_SIZE, CHANCE_BUFF_TILE_SIZE);
    ctx.strokeRect(-CHANCE_BUFF_TILE_SIZE / 2, -CHANCE_BUFF_TILE_SIZE / 2, CHANCE_BUFF_TILE_SIZE, CHANCE_BUFF_TILE_SIZE);
    ctx.strokeStyle = COLORS.gold; ctx.lineWidth = 1;
    ctx.strokeRect(-CHANCE_BUFF_TILE_SIZE / 2 + 5, -CHANCE_BUFF_TILE_SIZE / 2 + 5, CHANCE_BUFF_TILE_SIZE - 10, CHANCE_BUFF_TILE_SIZE - 10);
    ctx.rotate(visualTime * (fireRate ? 0.3 : -0.22));
    ctx.beginPath(); ctx.arc(0, 0, 20, 0.2, Math.PI * 1.72); ctx.stroke();
    ctx.rotate(-visualTime * (fireRate ? 0.3 : -0.22));
    ctx.fillStyle = color; ctx.font = 'bold 20px serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(fireRate ? '疾' : '力', 0, 0);
    ctx.font = '10px serif'; ctx.fillStyle = COLORS.ink; ctx.fillText(`餘${tile.remainingWaves}`, 0, 28);
    ctx.restore(); ctx.globalAlpha = 1;
  }

}

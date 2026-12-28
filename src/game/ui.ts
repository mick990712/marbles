import { HARMONIES, ORBS } from './data';
import type { GameSnapshot } from './types';
import { calculateHarmonies } from './harmonies';

export interface GameCommands {
  start(): void; restart(): void; togglePause(): void; toggleMute(): void;
  useRecall(): void; recover(): void; setSpeed(speed: number): void;
  chooseReward(selection: string): void;
}

export class GameUI {
  private readonly hud: HTMLElement;
  private readonly overlay: HTMLElement;
  private readonly muteButton: HTMLButtonElement;
  private overlayKey = '';

  constructor(private readonly commands: GameCommands) {
    const hud = document.querySelector<HTMLElement>('#hud');
    const overlay = document.querySelector<HTMLElement>('#overlay');
    const mute = document.querySelector<HTMLButtonElement>('#mute-button');
    if (!hud || !overlay || !mute) throw new Error('找不到遊戲介面必要節點。');
    this.hud = hud; this.overlay = overlay; this.muteButton = mute;
    mute.addEventListener('click', () => commands.toggleMute());
  }

  update(snapshot: GameSnapshot): void {
    this.muteButton.textContent = snapshot.muted ? '靜' : '音';
    this.hud.innerHTML = snapshot.state === 'TITLE' ? '' : this.renderHud(snapshot);
    const recall = this.hud.querySelector<HTMLButtonElement>('[data-action="recall"]');
    recall?.addEventListener('click', () => this.commands.useRecall());
    this.hud.querySelector<HTMLButtonElement>('[data-action="recover"]')?.addEventListener('click', () => this.commands.recover());
    this.hud.querySelector<HTMLButtonElement>('[data-action="pause"]')?.addEventListener('click', () => this.commands.togglePause());
    this.hud.querySelector<HTMLButtonElement>('[data-action="speed"]')?.addEventListener('click', () => this.commands.setSpeed(snapshot.speedMode === 1 ? 2 : 1));
    const optionKey = snapshot.selectionOptions.map((option) => `${option.type}:${option.id}`).join(',');
    const key = `${snapshot.state}:${snapshot.act}:${snapshot.round}:${snapshot.message}:${snapshot.boss ?? ''}:${snapshot.selectionKind}:${snapshot.selectionCount}:${snapshot.pendingLevelUps}:${optionKey}`;
    if (key !== this.overlayKey) {
      this.overlayKey = key;
      this.overlay.innerHTML = this.renderOverlay(snapshot);
      this.bindOverlay();
    }
  }

  private renderHud(s: GameSnapshot): string {
    const active = calculateHarmonies(s.loadout);
    const harmony = HARMONIES.filter((item) => active.counts[item.id] >= 2)
      .map((item) => `${item.name}：${item.thresholds[active.counts[item.id] >= 3 ? 1 : 0]}`).join('・') || '意境未啟';
    const phaseText = s.phase === 'RELOADING' ? '蓄墨中・將自動齊射' : s.phase === 'FIRING' ? `自動齊射・飛行 ${s.fired} 顆` : '收墨中';
    const buffTiles = s.buffTiles.map((tile) => `${tile.type === 'FIRE_RATE_TILE' ? '疾風陣磚' : '鎮嶽力磚'} 餘${tile.remainingWaves}`).join('・') || '無陣磚';
    const activeBuffs = [s.activeFireRate ? '疾陣 射速↑' : '', s.activePower ? '力陣 +35%' : ''].filter(Boolean).join('・') || '未踏陣';
    return `<div class="hud-row"><span>回合 ${s.waveNumber}/15（${s.act}-${s.round}）</span><span>敵餘 ${s.remainingEnemies}</span><span>氣血 ${s.hp}/${s.maxHp}${s.shield > 0 ? `・護盾 ${s.shield}/${s.maxShield}` : ''}</span></div>
      <div class="hud-row"><span>已選 ${s.loadout.length}/4 種：${s.loadout.map((item) => `${ORBS[item.id].name}${'★'.repeat(item.stars)}`).join('　') || '尚未選珠'}</span>
      <span class="harmony">${harmony}</span></div>
      <div class="hud-row"><span>等級 ${s.level}/12・經驗 ${s.xp}/${s.nextXp}</span><span>構築選擇 ${s.selectionCount}/12</span><span>紀錄 ${s.best}</span></div>
      <div class="hud-row"><span>${activeBuffs}</span><span>${buffTiles}</span></div>
      <div class="action-row"><button data-action="recall" ${s.cooldown > 0 ? 'disabled' : ''}>回鋒引墨 ${s.cooldown > 0 ? `${s.cooldown.toFixed(1)}秒` : '空白鍵'}</button>
      <button data-action="recover" ${s.recoverReady ? '' : 'disabled'}>一鍵收墨</button><button data-action="speed">${s.speedMode}×行速</button><button data-action="pause" aria-label="暫停">Ⅱ</button></div>
      <small>${s.message || phaseText}</small>`;
  }

  private recommendedChoiceKey(s: GameSnapshot): string | null {
    if (s.selectionKind === 'initial' || s.selectionOptions.length === 0) return null;
    const harmonyScore = (loadout: typeof s.loadout): number => {
      const harmony = calculateHarmonies(loadout);
      const progress = Object.values(harmony.counts).reduce((sum, count) => sum + Math.min(count, 2) * 0.1, 0);
      return harmony.activeLayers * 10 + progress;
    };
    const currentScore = harmonyScore(s.loadout);
    let recommended: string | null = null;
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const option of s.selectionOptions) {
      let projected = s.loadout;
      if (option.type === 'orb') {
        projected = [...s.loadout, { id: option.id as keyof typeof ORBS, stars: 1 }];
      } else if (option.type === 'star') {
        projected = s.loadout.map((orb) => orb.id === option.id ? { ...orb, stars: Math.min(3, orb.stars + 1) as 1 | 2 | 3 } : orb);
      }
      const optionScore = harmonyScore(projected) - currentScore + (option.type === 'star' ? 0.05 : 0);
      const key = `${option.type}:${option.id}`;
      if (optionScore > bestScore) { bestScore = optionScore; recommended = key; }
    }
    return recommended;
  }

  private renderOverlay(s: GameSnapshot): string {
    if (s.state === 'TITLE') return `<div class="card title-card"><p class="eyebrow">東風水墨・單機彈珠闖關</p><h2>玄墨彈局</h2><p>十五小局，三卷試煉。墨珠自動齊射，移步引墨成章。</p><button data-action="start" class="primary">落子開局</button><p class="fine">滑鼠移動瞄準・方向鍵／WASD 走位・空白鍵回鋒</p></div>`;
    if (s.state === 'REWARD') {
      const initial = s.selectionKind === 'initial';
      const options = s.selectionOptions;
      const title = initial ? '開局首選' : `升級構築・第 ${s.selectionCount + 1}/12 次`;
      const prompt = initial ? '從七種墨珠中選一，解鎖你的首發彈珠。' : `等級 ${s.level}/12${s.pendingLevelUps > 1 ? `・尚有 ${s.pendingLevelUps} 次升級待選` : ''}`;
      const recommended = this.recommendedChoiceKey(s);
      return `<div class="card reward-card"><p class="eyebrow">${title}</p><h2>${initial ? '以珠起局' : '擇一強化'}</h2>
        <p>${prompt}<br>已選 ${s.loadout.length}/4 種墨珠・構築選擇 ${s.selectionCount}/12</p>
        <div class="choice-list">${options.map((option) => `<button class="choice" data-choice="${option.type}:${option.id}"><strong>${option.title}${recommended === `${option.type}:${option.id}` ? '<em class="recommend-badge">推薦</em>' : ''}</strong><span>${option.description}</span></button>`).join('')}</div></div>`;
    }
    if (s.state === 'PAUSED') return `<div class="card compact"><p class="eyebrow">墨局暫歇</p><h2>留白片刻</h2><button class="primary" data-action="resume">繼續此局</button></div>`;
    if (s.state === 'VICTORY' || s.state === 'GAMEOVER') return `<div class="card compact"><p class="eyebrow">${s.state === 'VICTORY' ? '三卷已成' : '墨盡局終'}</p><h2>${s.state === 'VICTORY' ? '玄墨成章' : '此局止筆'}</h2><p>本局得分 ${s.score}　｜　最遠卷局 ${s.act}-${s.round}</p><button class="primary" data-action="restart">再開一局</button></div>`;
    return '';
  }

  private bindOverlay(): void {
    this.overlay.querySelector<HTMLButtonElement>('[data-action="start"]')?.addEventListener('click', () => this.commands.start());
    this.overlay.querySelector<HTMLButtonElement>('[data-action="restart"]')?.addEventListener('click', () => this.commands.restart());
    this.overlay.querySelector<HTMLButtonElement>('[data-action="resume"]')?.addEventListener('click', () => this.commands.togglePause());
    this.overlay.querySelectorAll<HTMLButtonElement>('[data-choice]').forEach((button) => {
      button.addEventListener('click', () => this.commands.chooseReward(button.dataset.choice ?? ''));
    });
  }
}

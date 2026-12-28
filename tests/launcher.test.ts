import { describe, expect, it } from 'vitest';
import { getLauncherMuzzleWorld } from '../src/game/launcher';
import { LAUNCHER_MUZZLE_OFFSET, PLAYER_Y } from '../src/game/constants';

describe('墨筆砲口世界座標', () => {
  it('砲口位置依同一瞄準角與玩家座標計算', () => {
    const angle = -Math.PI / 2;
    const playerX = 270;
    const muzzle = getLauncherMuzzleWorld(angle, playerX);
    expect(muzzle.x).toBeCloseTo(playerX);
    expect(muzzle.y).toBeCloseTo(PLAYER_Y - 18 - LAUNCHER_MUZZLE_OFFSET);
  });

  it('水平瞄準時砲口沿武器方向偏移', () => {
    const muzzle = getLauncherMuzzleWorld(0, 100);
    expect(muzzle.x).toBeCloseTo(100 + LAUNCHER_MUZZLE_OFFSET);
    expect(muzzle.y).toBeCloseTo(PLAYER_Y - 18);
  });

  it('砲口隨玩家上下移動，預覽與實射可共用同一世界座標', () => {
    const muzzle = getLauncherMuzzleWorld(-Math.PI / 2, 270, 640);
    expect(muzzle.y).toBeCloseTo(640 - 18 - LAUNCHER_MUZZLE_OFFSET);
  });
});

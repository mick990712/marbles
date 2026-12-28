import { LAUNCHER_MUZZLE_OFFSET, PLAYER_Y } from './constants';
import type { Vec2 } from './types';

export function getLauncherMuzzleWorld(aimAngle: number, playerX: number, playerY = PLAYER_Y): Vec2 {
  const pivotY = playerY - 18;
  return {
    x: playerX + Math.cos(aimAngle) * LAUNCHER_MUZZLE_OFFSET,
    y: pivotY + Math.sin(aimAngle) * LAUNCHER_MUZZLE_OFFSET,
  };
}

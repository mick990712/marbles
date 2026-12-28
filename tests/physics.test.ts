import { describe, expect, it } from 'vitest';
import { MAX_ORB_SPEED, MIN_ORB_VERTICAL_RATIO } from '../src/game/constants';
import { capVelocity, moveWithSubsteps, normalize, reflectVelocity, resolveCircleRect } from '../src/game/physics';

describe('彈射物理', () => {
  it('以碰撞法線反射速度向量', () => {
    const velocity = reflectVelocity(120, -40, 1, 0);
    expect(velocity.x).toBeCloseTo(-120);
    expect(velocity.y).toBeCloseTo(-40);
  });

  it('高速物件自動細分移動，避免單步穿隧', () => {
    const orb = { x: 0, y: 0, radius: 8, vx: 1200, vy: 0 };
    const count = moveWithSubsteps(orb, 1 / 60);
    expect(count).toBeGreaterThan(1);
    expect(count).toBeLessThanOrEqual(24);
    expect(orb.x).toBeCloseTo(20);
  });

  it('極端輸入限制在 24 個子步且每步不超過半徑 0.35 倍', () => {
    const orb = { x: 0, y: 0, radius: 8, vx: 10_000, vy: 0 };
    const count = moveWithSubsteps(orb, 1);
    expect(count).toBe(24);
    expect(orb.x).toBeCloseTo(24 * 8 * 0.35);
  });

  it('每個子步都執行碰撞檢查，快速圓體不會穿過窄障礙', () => {
    const orb = { x: 0, y: 0, radius: 4, vx: 1200, vy: 0 };
    const wall = { x: 6, y: 0, width: 2, height: 20 };
    let hit = false;
    let previousX = orb.x;
    const count = moveWithSubsteps(orb, 1 / 120, orb.radius, () => {
      expect(Math.abs(orb.x - previousX)).toBeLessThanOrEqual(orb.radius * 0.35 + 0.001);
      previousX = orb.x;
      if (resolveCircleRect(orb, wall)) {
        hit = true;
        return false;
      }
      return true;
    });
    expect(count).toBeLessThanOrEqual(24);
    expect(hit).toBe(true);
    expect(orb.vx).toBeLessThan(0);
  });

  it('近水平反彈會附加最小垂直角度', () => {
    const velocity = reflectVelocity(100, 1, 0, 1);
    expect(Math.abs(velocity.y) / Math.hypot(velocity.x, velocity.y)).toBeGreaterThanOrEqual(MIN_ORB_VERTICAL_RATIO);
  });

  it('所有加速後彈珠速度仍受全域上限約束', () => {
    const velocity = capVelocity(900, 0);
    expect(Math.hypot(velocity.x, velocity.y)).toBe(MAX_ORB_SPEED);
  });

  it('斜向走位向量正規化後不會比直線移動快', () => {
    const diagonal = normalize(1, 1);
    expect(diagonal.x).toBeCloseTo(1 / Math.SQRT2);
    expect(diagonal.y).toBeCloseTo(1 / Math.SQRT2);
    expect(Math.hypot(diagonal.x, diagonal.y)).toBeCloseTo(1);
  });

  it('圓形與矩形重疊時沿最近法線推出', () => {
    const orb = { x: 8, y: 0, radius: 10, vx: -1, vy: 3 };
    const normal = resolveCircleRect(orb, { x: 0, y: 0, width: 10, height: 10 });
    expect(normal).not.toBeNull();
    expect(orb.x).toBeGreaterThan(10);
  });
});

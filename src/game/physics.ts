import type { Vec2 } from './types';
import { MAX_ORB_SPEED, MAX_SUBSTEPS, MIN_ORB_VERTICAL_RATIO } from './constants';

export interface CircleBody extends Vec2 { radius: number; vx: number; vy: number }
export interface RectBody extends Vec2 { width: number; height: number }

export function normalize(x: number, y: number): Vec2 {
  const length = Math.hypot(x, y) || 1;
  return { x: x / length, y: y / length };
}

export function capVelocity(vx: number, vy: number, maximumSpeed = MAX_ORB_SPEED): Vec2 {
  const speed = Math.hypot(vx, vy);
  if (speed <= maximumSpeed || speed === 0) return { x: vx, y: vy };
  const scale = maximumSpeed / speed;
  return { x: vx * scale, y: vy * scale };
}

export function reflectVelocity(vx: number, vy: number, nx: number, ny: number, minimumVerticalRatio = MIN_ORB_VERTICAL_RATIO): Vec2 {
  const dot = vx * nx + vy * ny;
  let rx = vx - 2 * dot * nx;
  let ry = vy - 2 * dot * ny;
  const capped = capVelocity(rx, ry);
  rx = capped.x;
  ry = capped.y;
  const speed = Math.hypot(rx, ry);
  if (speed > 0 && Math.abs(ry) / speed < minimumVerticalRatio) {
    const sign = ry === 0 ? -1 : Math.sign(ry);
    ry = sign * speed * minimumVerticalRatio;
    rx = Math.sign(rx || 1) * Math.sqrt(Math.max(0, speed * speed - ry * ry));
  }
  return { x: rx, y: ry };
}

export function resolveCircleRect(circle: CircleBody, rect: RectBody, reflect = true): Vec2 | null {
  const left = rect.x - rect.width / 2;
  const right = rect.x + rect.width / 2;
  const top = rect.y - rect.height / 2;
  const bottom = rect.y + rect.height / 2;
  const closestX = Math.max(left, Math.min(circle.x, right));
  const closestY = Math.max(top, Math.min(circle.y, bottom));
  let dx = circle.x - closestX;
  let dy = circle.y - closestY;
  let distance = Math.hypot(dx, dy);
  if (distance >= circle.radius) return null;
  if (distance === 0) {
    const toLeft = Math.abs(circle.x - left);
    const toRight = Math.abs(right - circle.x);
    const toTop = Math.abs(circle.y - top);
    const toBottom = Math.abs(bottom - circle.y);
    const minimum = Math.min(toLeft, toRight, toTop, toBottom);
    if (minimum === toLeft) { dx = -1; dy = 0; }
    else if (minimum === toRight) { dx = 1; dy = 0; }
    else if (minimum === toTop) { dx = 0; dy = -1; }
    else { dx = 0; dy = 1; }
    distance = 0;
  }
  const normal = normalize(dx, dy);
  const penetration = circle.radius - distance;
  circle.x += normal.x * penetration;
  circle.y += normal.y * penetration;
  if (reflect) {
    const velocity = reflectVelocity(circle.vx, circle.vy, normal.x, normal.y);
    circle.vx = velocity.x;
    circle.vy = velocity.y;
  }
  return normal;
}

export function moveWithSubsteps(
  body: CircleBody,
  dt: number,
  radius = body.radius,
  onStep?: (step: number) => boolean | void,
): number {
  const maximumStepDistance = Math.max(0.01, radius * 0.35);
  let remaining = Math.max(0, dt);
  let completed = 0;
  while (remaining > 1e-8 && completed < MAX_SUBSTEPS) {
    const speed = Math.hypot(body.vx, body.vy);
    const step = speed > 0 ? Math.min(remaining, maximumStepDistance / speed) : remaining;
    body.x += body.vx * step;
    body.y += body.vy * step;
    remaining -= step;
    completed++;
    if (onStep?.(step) === false) break;
  }
  return completed;
}

export function reflectFromWall(vx: number, vy: number, normalX: number, normalY: number): Vec2 {
  return reflectVelocity(vx, vy, normalX, normalY);
}

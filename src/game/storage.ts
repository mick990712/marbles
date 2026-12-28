export interface SavedRecord { best: number; farthest: number; muted: boolean }
const KEY = 'xuanmo-marble-record-v1';
const EMPTY: SavedRecord = { best: 0, farthest: 0, muted: false };

export function readRecord(): SavedRecord {
  try {
    const value = localStorage.getItem(KEY);
    if (!value) return { ...EMPTY };
    const parsed: unknown = JSON.parse(value);
    if (typeof parsed !== 'object' || parsed === null) return { ...EMPTY };
    const candidate = parsed as Partial<SavedRecord>;
    return {
      best: Number.isFinite(candidate.best) ? Math.max(0, candidate.best ?? 0) : 0,
      farthest: Number.isFinite(candidate.farthest) ? Math.max(0, candidate.farthest ?? 0) : 0,
      muted: candidate.muted === true,
    };
  } catch {
    return { ...EMPTY };
  }
}

export function writeRecord(record: SavedRecord): void {
  try { localStorage.setItem(KEY, JSON.stringify(record)); }
  catch { /* 儲存空間不可用時仍可正常遊玩。 */ }
}

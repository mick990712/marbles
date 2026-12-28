import { MAX_LOADOUT } from './constants';
import type { HarmonyDefinition, OrbDefinition, OrbLoadout, RewardChoice, ScrollDefinition, TileDefinition } from './types';

export const ORBS: Record<OrbDefinition['id'], OrbDefinition> = {
  bamboo: { id: 'bamboo', name: '破竹青鋒', kind: 'main', role: '穿透', color: '#3E6E4F', damage: 15, baseSpeed: 580, tags: ['wind', 'formation'], description: '穿透紙傀；二星連續疊傷，三星每貫穿三敵斬出竹影。' },
  ember: { id: 'ember', name: '赤砂焚爐', kind: 'main', role: '爆裂', color: '#C93B2B', damage: 18, baseSpeed: 540, tags: ['flame', 'wind'], description: '命中引燃周圍；二星擴大餘燼，三星反彈四次綻放火蓮。' },
  tide: { id: 'tide', name: '寒潭玉鎮', kind: 'main', role: '控場', color: '#2F6B7E', damage: 12, baseSpeed: 540, tags: ['stillness', 'flame'], description: '命中遲緩敵人；高星可拾得甘露並震退近線敵人。' },
  fan: { id: 'fan', name: '幻墨摺扇', kind: 'main', role: '分裂', color: '#6B7074', damage: 10, baseSpeed: 580, tags: ['formation', 'stillness'], description: '命中時召來墨影；高星可喚紙鳶協射。' },
  swift: { id: 'swift', name: '疾墨飛點', kind: 'support', role: '迅疾', color: '#1E2022', damage: 7, baseSpeed: 680, tags: ['wind'], description: '高速連珠，簡潔可靠。' },
  focus: { id: 'focus', name: '凝神研墨', kind: 'support', role: '回鋒', color: '#2F6B7E', damage: 8, baseSpeed: 580, tags: ['stillness'], description: '命中時為回鋒引墨減少冷卻。' },
  gold: { id: 'gold', name: '點睛金砂', kind: 'support', role: '破綻', color: '#C4922B', damage: 9, baseSpeed: 580, tags: ['flame'], description: '每局首擊為敵人留下易傷印記。' },
};

export const HARMONIES: HarmonyDefinition[] = [
  { id: 'wind', name: '疾筆生風', thresholds: ['二層：墨珠速度提升', '三層：穿透傷害提升，彈射上限由 12 次增至 16 次'], description: '風行全場，催動飛珠。' },
  { id: 'flame', name: '焦墨熾火', thresholds: ['二層：攻擊有機率附焦痕', '三層：爆裂範圍傷害提升'], description: '焦墨留痕，餘燼相生。' },
  { id: 'formation', name: '灑豆成陣', thresholds: ['二層：墨影上限由 30 顆增至 40 顆', '三層：符靈協射傷害與頻率提升'], description: '一點成陣，紙影相隨。' },
  { id: 'stillness', name: '留白守靜', thresholds: ['二層：遲緩效果可疊加', '三層：每卷初始回復氣血'], description: '留白以守，靜中生泉。' },
];

export const SCROLLS: ScrollDefinition[] = [
  { id: 'inkwave', name: '橫卷墨浪', description: '墨珠每反彈 5 次，掃出貫穿全排的墨浪。' },
  { id: 'waterfall', name: '直幅飛瀑', description: '每擊敗敵人，落下一道貫穿整列的飛瀑。' },
  { id: 'resonance', name: '萬象共韻', description: '依已啟動意境層數提升全體傷害。' },
  { id: 'spring', name: '硯池生泉', description: '提高甘露掉落、焦痕觸發與墨影分裂機率。' },
];

export const TILES: TileDefinition[] = [
  { id: 'windstone', name: '順流風碑', description: '反彈後提速，並增強本次傷害。' },
  { id: 'mirror', name: '雙影折鏡', description: '碰撞時額外分裂墨影；有冷卻，不會無限分裂。' },
  { id: 'inkstone', name: '聚氣硯台', description: '碰撞時略微縮短回鋒冷卻。' },
];

function sampleChoices(candidates: RewardChoice[], random: () => number): RewardChoice[] {
  const shuffled = [...candidates];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const raw = Math.floor(random() * (index + 1));
    const other = Math.max(0, Math.min(index, raw));
    [shuffled[index], shuffled[other]] = [shuffled[other], shuffled[index]];
  }
  return shuffled.slice(0, 3);
}

export function getInitialOrbChoices(random: () => number = Math.random): RewardChoice[] {
  const candidates = Object.values(ORBS).map((orb) => ({
    type: 'orb' as const, id: orb.id, title: `迎入 ${orb.name}`, description: orb.description,
  }));
  return sampleChoices(candidates, random);
}

export function getLevelUpChoices(loadout: readonly OrbLoadout[], random: () => number = Math.random): RewardChoice[] {
  const existing = new Map(loadout.map((orb) => [orb.id, orb]));
  const candidates: RewardChoice[] = [];
  for (const id of Object.keys(ORBS) as OrbDefinition['id'][]) {
    const found = existing.get(id);
    if (found && found.stars < 3) {
      candidates.push({ type: 'star', id, title: `${ORBS[id].name} 升至 ${found.stars + 1} 星`, description: `提升傷害，解鎖${found.stars === 1 ? '二星' : '三星'}招式。` });
    } else if (!found && loadout.length < MAX_LOADOUT) {
      candidates.push({ type: 'orb', id, title: `迎入 ${ORBS[id].name}`, description: ORBS[id].description });
    }
  }
  const choices = sampleChoices(candidates, random);
  if (loadout.length < MAX_LOADOUT && !choices.some((choice) => choice.type === 'orb')) {
    const unlocks = candidates.filter((choice) => choice.type === 'orb');
    const selected = Math.max(0, Math.min(unlocks.length - 1, Math.floor(random() * unlocks.length)));
    if (choices.length === 3) choices[2] = unlocks[selected];
    else choices.push(unlocks[selected]);
  }
  return choices;
}

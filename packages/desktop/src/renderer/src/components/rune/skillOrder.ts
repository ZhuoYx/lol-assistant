import { CHAMPION_ID_MAP } from '@lol-assistant/shared';

// 卡尔玛、伊莉丝、奈德丽、乌迪尔、杰斯、厄斐琉斯有初始大招或特殊升级机制。
const specialLeveling = new Set([43, 60, 76, 77, 126, 523]);
const basics = ['Q', 'W', 'E'] as const;

/** 只补全标准 15 级路线，保留原始顺序，不把无效或缺失的加点向前挤。 */
export function resolveSkillOrder(championId: number, source: readonly string[]): string[] {
  const order: string[] = [];
  for (const key of source.slice(0, 18)) {
    if (typeof key !== 'string' || !/^[QWER]$/i.test(key)) break;
    order.push(key.toUpperCase());
  }
  if (
    source.length !== 15 ||
    order.length !== 15 ||
    !CHAMPION_ID_MAP[championId] ||
    specialLeveling.has(championId)
  )
    return order;

  const ranks: Record<string, number> = { Q: 0, W: 0, E: 0 };
  for (const [index, key] of order.entries()) {
    const level = index + 1;
    if (level === 6 || level === 11) {
      if (key !== 'R') return order;
      continue;
    }
    if (key === 'R') return order;
    ranks[key]++;
    if (ranks[key] > Math.min(5, Math.ceil(level / 2))) return order;
  }
  const remaining = basics.filter((key) => ranks[key] < 5);
  if (remaining.length !== 1) return order;
  return [...order, 'R', remaining[0], remaining[0]];
}

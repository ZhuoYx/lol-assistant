import type { ChampionCounters, CounterInfo } from '../types/scraper';

/** 两个来源都统计查询英雄的胜率。选人时查询的是敌方英雄，页面展示我方候选的胜率。 */
export function candidateMatchups(
  enemyId: number,
  rows: { championId: number; enemyWinPercent: number; sampleSize: number }[],
): Pick<ChampionCounters, 'hardCounters' | 'easyMatchups'> {
  const opponents = new Map<number, CounterInfo>();
  for (const { championId, enemyWinPercent, sampleSize } of rows) {
    if (!Number.isSafeInteger(championId) || championId <= 0 || championId === enemyId) continue;
    if (!Number.isFinite(enemyWinPercent) || enemyWinPercent < 0 || enemyWinPercent > 100) continue;
    if (enemyWinPercent === 50 || (opponents.get(championId)?.sampleSize ?? -1) >= sampleSize)
      continue;
    opponents.set(championId, { championId, winRate: 100 - enemyWinPercent, sampleSize });
  }
  const list = [...opponents.values()];
  return {
    hardCounters: list
      .filter((c) => c.winRate > 50)
      .sort((a, b) => b.winRate - a.winRate || b.sampleSize - a.sampleSize)
      .slice(0, 10),
    easyMatchups: list
      .filter((c) => c.winRate < 50)
      .sort((a, b) => a.winRate - b.winRate || b.sampleSize - a.sampleSize)
      .slice(0, 10),
  };
}

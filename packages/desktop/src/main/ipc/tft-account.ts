import { ipcMain } from 'electron';
import { QUEUE_TYPE_MAP, TFT_QUEUE_NAMES } from '@lol-assistant/shared';
import type { TftAccount, TftAccountMatch, TftAccountRank } from '@lol-assistant/shared';
import { lcuAPI } from '../lcu/api';

const RECENT_COUNT = 20;

type Row = Record<string, unknown>;
function row(value: unknown): Row {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Row) : {};
}

function rows(value: unknown): Row[] {
  return Array.isArray(value) ? value.map(row) : [];
}

function integer(value: unknown, min = 0, max = Number.MAX_SAFE_INTEGER) {
  const n = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  return typeof n === 'number' && Number.isSafeInteger(n) && n >= min && n <= max ? n : undefined;
}

function ranksOf(raw: unknown): TftAccountRank[] {
  const { queueMap, queues } = row(raw);
  const ranks: TftAccountRank[] = [];
  for (const queue of ['RANKED_TFT', 'RANKED_TFT_DOUBLE_UP'] as const) {
    const stats = row(row(queueMap)[queue] ?? rows(queues).find((q) => q.queueType === queue));
    if (typeof stats.tier !== 'string') continue;
    const tier = !stats.tier || stats.tier === 'NONE' ? 'UNRANKED' : stats.tier;
    ranks.push({
      queue,
      tier,
      division:
        typeof stats.division === 'string' && /^I{1,3}$|^IV$/.test(stats.division)
          ? stats.division
          : undefined,
      leaguePoints: tier === 'UNRANKED' ? undefined : integer(stats.leaguePoints),
    });
  }
  return ranks;
}

function matchOf(entry: Row, puuid: string): TftAccountMatch | null {
  // LCU 产品接口通常是 games[].json，局内字段混用 snake_case 和 camelCase。
  const data = row(entry.json ?? entry);
  const game = row(data.info ?? data);
  const id = game.game_id ?? game.gameId ?? entry.gameId;
  if (typeof id !== 'string' && typeof id !== 'number') return null;
  const queueId = integer(game.queue_id ?? game.queueId);
  if (queueId && QUEUE_TYPE_MAP[queueId]) return null;
  if ((!queueId || !TFT_QUEUE_NAMES[queueId]) && !game.tft_set_number && !game.tft_set_core_name) {
    return null;
  }
  const me = rows(game.participants).find((p) => p.puuid === puuid);
  const placement = integer(me?.placement, 1, 8);
  if (!me || !placement || !id) return null;
  const timestamp = integer(game.game_datetime ?? game.gameCreation, 1);
  const duration = game.game_length ?? game.gameDuration;
  const units = rows(me.units).flatMap((unit) => {
    const id = unit.character_id ?? unit.characterId;
    if (typeof id !== 'string' || !id) return [];
    const items = unit.itemNames ?? unit.item_names;
    return [
      {
        id,
        stars: integer(unit.tier, 1, 4),
        items: Array.isArray(items)
          ? items.filter((s): s is string => typeof s === 'string' && !!s)
          : [],
      },
    ];
  });
  const traits = rows(me.traits).flatMap((trait) => {
    const count = integer(trait.num_units ?? trait.numUnits, 1);
    const active = integer(trait.tier_current ?? trait.tierCurrent ?? trait.style, 1);
    return active && count && typeof trait.name === 'string' ? [{ id: trait.name, count }] : [];
  });
  return {
    gameId: String(id),
    queueId,
    placement,
    playedAt: timestamp && timestamp < 1e11 ? timestamp * 1000 : timestamp,
    duration:
      typeof duration === 'number' && Number.isFinite(duration) && duration > 0
        ? Math.round(duration)
        : undefined,
    level: integer(me.level, 1),
    damage: integer(me.total_damage_to_players ?? me.totalDamageToPlayers),
    eliminated: integer(me.players_eliminated ?? me.playersEliminated),
    units,
    traits: traits.sort((a, b) => b.count - a.count),
  };
}

function historyOf(raw: unknown, puuid: string): TftAccountMatch[] | null {
  const { games } = row(raw);
  const list = Array.isArray(games) ? games : row(games).games;
  if (!Array.isArray(list)) return null;
  const matches = new Map<string, TftAccountMatch>();
  for (const entry of list) {
    const match = matchOf(row(entry), puuid);
    if (match) matches.set(match.gameId, match);
  }
  if (list.length && !matches.size) return null;
  return [...matches.values()]
    .sort((a, b) => (b.playedAt ?? 0) - (a.playedAt ?? 0))
    .slice(0, RECENT_COUNT);
}

async function getAccount(): Promise<TftAccount> {
  const current = await lcuAPI.getCurrentSummoner();
  if (!current.puuid) throw new Error('尚未登录');
  const puuid = encodeURIComponent(current.puuid);
  // 国服近期记录仅需 count，避免依赖某些客户端不支持的翻页偏移量。
  const [rank, history] = await Promise.all([
    lcuAPI.getRankStats(puuid).catch(() => null),
    lcuAPI
      .request('GET', `/lol-match-history/v1/products/tft/${puuid}/matches?count=${RECENT_COUNT}`)
      .catch(() => null),
  ]);
  if ((await lcuAPI.getCurrentSummoner()).puuid !== current.puuid) throw new Error('登录已变化');
  const name = current.gameName || current.displayName || '当前账号';
  return {
    displayName: current.tagLine && !name.includes('#') ? `${name}#${current.tagLine}` : name,
    profileIconId: integer(current.profileIconId),
    ranks: ranksOf(rank),
    matches: historyOf(history, current.puuid),
  };
}

export function registerTftAccountHandlers(): void {
  ipcMain.handle('tft:getAccount', async () => {
    try {
      return await getAccount();
    } catch {
      // 不将携带账号标识和原始响应的 LCU 错误透传到渲染进程。
      throw new Error('暂时无法确认当前登录账号，请登录英雄联盟客户端后重试');
    }
  });
}

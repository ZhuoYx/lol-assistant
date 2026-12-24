import axios from 'axios';
import type {
  TftCatalog,
  TftComposition,
  TftEntity,
  TftPage,
  TftRanking,
  TftSection,
} from '@lol-assistant/shared';

const paths = { comps: 'team-compositions', heroes: 'units', items: 'items', traits: 'traits' };
export function tacticsUrl(section: TftSection) {
  if (section === 'augments') throw new Error('该来源不提供强化评级');
  return 'https://tactics.tools/zh/' + paths[section];
}

interface Group {
  full: {
    comps: { units: string[]; count: number }[];
    place: number;
    count: number;
    top4: number;
    win: number;
    carryUnits: [string, number][];
    unitItems: { unitId: string; itemId: string; count: number }[];
    code?: string;
  };
}
interface Row {
  place: number;
  count: number;
  top4: number;
  won: number;
  topItems?: string[];
}
interface Data {
  initialData?: { groups: Group[] };
  statsData?: {
    units: Record<string, Row>;
    items: (Row & { itemId: string; topUsers?: [string, number][] })[];
    traits: Record<string, Row>;
  };
}

function index<T extends TftEntity>(rows: T[]) {
  const map = new Map(rows.map((row) => [row.id.toLowerCase(), row]));
  return (id: string) => map.get(id.toLowerCase());
}

// 该站的阵容页用绝对局数，单位/物品/羁绊页则已是百分比。
export function parseTactics(html: string, section: TftSection, catalog: TftCatalog): TftPage {
  const payload = html.match(/<script[^>]*id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s)?.[1];
  if (!payload) throw new Error('Tactics.Tools 页面没有统计数据');
  const { initialData, statsData }: Data = JSON.parse(payload).props.pageProps;
  const hero = index(catalog.heroes),
    item = index(catalog.items),
    trait = index(catalog.traits);
  const comps: TftComposition[] = [];
  const rankings: TftRanking[] = [];
  for (const { full } of initialData?.groups ?? []) {
    if (!(full.count > 0)) continue;
    const main = [...full.comps].sort((a, b) => b.count - a.count)[0];
    if (!main?.units.length) continue;
    const carries = full.carryUnits.slice(0, 2).map(([id]) => id);
    const units = main.units.flatMap((id) => {
      const unit = hero(id);
      if (!unit) return [];
      const items = full.unitItems
        .filter((x) => x.unitId === id)
        .sort((a, b) => b.count - a.count)
        .slice(0, 3)
        .flatMap((x) => item(x.itemId) ?? []);
      return [{ ...unit, carry: carries.includes(id), items }];
    });
    if (units.length !== main.units.length) continue;
    const traitIds = new Set(units.flatMap((unit) => unit.traits));
    comps.push({
      id: full.code || main.units.join('-'),
      name:
        units
          .filter((x) => x.carry)
          .map((x) => x.name)
          .join(' · ') || units[0].name,
      teamCode: full.code,
      units,
      avg: full.place,
      count: full.count,
      traits: catalog.traits.filter((t) => traitIds.has(t.id)),
      top4: (100 * full.top4) / full.count,
      win: (100 * full.win) / full.count,
    });
  }

  function add(entity: TftRanking | undefined, row: Row, extra: Partial<TftRanking>) {
    if (!entity || !(row.count > 0)) return;
    rankings.push({
      ...entity,
      avg: row.place,
      count: row.count,
      win: row.won,
      top4: row.top4,
      ...extra,
    });
  }
  if (section === 'heroes') {
    for (const [id, row] of Object.entries(statsData?.units ?? {})) {
      add(hero(id), row, { recommended: row.topItems?.flatMap((key) => item(key) ?? []) });
    }
  } else if (section === 'items') {
    for (const row of statsData?.items ?? []) {
      add(item(row.itemId), row, {
        recommended: row.topUsers?.flatMap(([key]) => hero(key) ?? []),
      });
    }
  } else if (section === 'traits') {
    for (const [key, row] of Object.entries(statsData?.traits ?? {})) {
      const [id, tier] = key.split('__');
      const entry = trait(id);
      const required = entry?.levels[Number(tier) - 1];
      add(entry, row, {
        category: required ? required + (entry?.byStars ? ' 星' : ' 人') : '第 ' + tier + ' 档',
        recommended: catalog.heroes.filter((h) => h.traits.includes(entry?.id || '')),
      });
    }
  }
  if (!comps.length && !rankings.length)
    throw new Error('Tactics.Tools 数据暂不可用，可能与当前赛季不匹配');
  rankings.sort((a, b) => (b.count ?? 0) - (a.count ?? 0));
  return {
    source: 'tactics',
    version: html.match(/<title>.*?Patch ([\d.]+[a-z]?)/)?.[1] || catalog.season,
    scope: section === 'comps' ? '排位 · 钻石以上 · 热门样本' : '排位 · 钻石以上',
    updatedAt: Date.now(),
    comps,
    rankings,
    stale: catalog.stale,
  };
}

export async function fetchTactics(section: TftSection, catalog: TftCatalog) {
  const { data } = await axios.get<string>(tacticsUrl(section), {
    responseType: 'text',
    timeout: 15000,
    maxContentLength: 12_000_000,
    maxRedirects: 0,
  });
  return parseTactics(data, section, catalog);
}

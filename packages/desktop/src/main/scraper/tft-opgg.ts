import axios from 'axios';
import type {
  TftComposition,
  TftEntity,
  TftPage,
  TftRanking,
  TftSection,
  TftStats,
  TftUnit,
} from '@lol-assistant/shared';

const TFT = 'https://op.gg/zh-cn/tft/';
const tabs = { heroes: 'champion', items: 'item', augments: 'augments', traits: 'synergy' };
const itemNames: Record<string, string> = {
  radiant: '光明装备',
  artifact: '神器',
  core: '成装',
  emblem: '纹章',
  support: '辅助装',
  synergy: '羁绊装备',
  component: '基础装备',
  misc: '其他',
};
const rarity: Record<string, string> = { silver: '白银', gold: '黄金', prismatic: '棱彩' };

const options = {
  timeout: 15000,
  maxContentLength: 10 * 1024 * 1024,
  responseType: 'text' as const,
};
async function getPage(path: string) {
  return (await axios.get<string>(TFT + path, options)).data;
}

// 页面流按字节分片，单个 JSON 对象可能横跨多个 script。仅解析数据，不执行页面脚本。
function frames(html: string): unknown[] {
  const chunks = html.matchAll(/self\.__next_f\.push\((\[1,.*?\])\)<\/script>/g);
  const flight = Array.from(chunks, (m) => JSON.parse(m[1])[1]).join('');
  const rows: unknown[] = [];
  for (const line of flight.split('\n')) {
    const body = line.match(/^[\da-f]+:([[{].*)$/i)?.[1];
    if (!body) continue;
    try {
      rows.push(JSON.parse(body));
    } catch {
      /* 忽略非数据帧 */
    }
  }
  return rows;
}

function findProps<T>(
  rows: unknown[],
  key: string,
  matches: (value: T) => boolean,
  fallback?: T,
): T {
  const pending = [...rows];
  while (pending.length) {
    const next = pending.pop();
    if (Array.isArray(next)) {
      for (const child of next) pending.push(child);
    } else if (next && typeof next === 'object') {
      const props = next as Record<string, unknown>;
      const value = props[key] as T;
      if (value && matches(value)) return value;
      if (props.children) pending.push(props.children);
    }
  }
  if (fallback !== undefined) return fallback;
  throw new Error('OP.GG 暂未返回对应的云顶数据，请稍后重试');
}

interface Asset {
  key: string;
  apiName?: string;
  name: string;
  tileImageUrl?: string;
  imageUrl?: string;
  description?: string;
  cost?: number;
  tier?: string;
  category?: string;
  ability?: { name: string; description: string };
  champions?: Asset[];
  levels?: { count: number; description: string }[];
}

interface Scores {
  avgPlacement?: number;
  winRate?: number;
  top4Rate?: number;
  totalCount?: number;
  pickRatePerLobby?: number;
  tier?: string;
}

function stats(row: Scores): TftStats {
  const percent = (n?: number) => (n != null && n >= 0 && n <= 1 ? n * 100 : undefined);
  return {
    avg: row.avgPlacement,
    top4: percent(row.top4Rate),
    win: percent(row.winRate),
    count: row.totalCount,
    frequency: row.pickRatePerLobby,
  };
}

function entity(row: Asset): TftEntity {
  const image = row.tileImageUrl || row.imageUrl || '';
  const desc =
    row.description || (row.ability && [row.ability.name, row.ability.description].join('\n'));
  return {
    id: row.apiName || row.key,
    name: row.name,
    icon: /^https:\/\/(?:c-tft-api\.op\.gg\/img|tft-api\.op\.gg\/api\/v3\/meta\/augment-icons)\//.test(
      image,
    )
      ? image
      : '',
    description: desc?.replace(/%i:\w+[%％]/g, '').trim(),
  };
}

function lookup(rows: Asset[]) {
  const byId = new Map(rows.map((r) => [r.key, entity(r)]));
  return (keys: string[]) => keys.flatMap((k) => byId.get(k) ?? []);
}

interface RankingData {
  tab: string;
  context: { version: string; tier: string; region: string };
  metadata: { champions: Asset[]; traits: Asset[]; items: Asset[]; augments: Asset[] };
  champions: (Scores & { characterId: string })[];
  recommendations: { characterId: string; itemNames: string[] }[];
  items: (Scores & { itemId: string; champions: { characterId: string }[] })[];
  traits: (Scores & { traitId: string; count: number })[];
  augments: { key: string; opTier?: string }[];
}

function rankings(data: RankingData): TftRanking[] {
  const metadata = data.metadata;
  const result: TftRanking[] = [];
  if (data.tab === tabs.heroes) {
    const equipment = lookup(metadata.items);
    for (const hero of metadata.champions) {
      const row = data.champions.find((entry) => entry.characterId === hero.key);
      if (!row) continue;
      const items = data.recommendations
        .filter((entry) => entry.characterId === hero.key)
        .flatMap((entry) => entry.itemNames);
      result.push({
        ...entity(hero),
        ...stats(row),
        cost: hero.cost,
        recommended: equipment(items).slice(0, 3),
      });
    }
  } else if (data.tab === tabs.items) {
    const heroes = lookup(metadata.champions);
    for (const item of metadata.items) {
      const row = data.items.find((entry) => entry.itemId === item.key);
      if (!row) continue;
      result.push({
        ...entity(item),
        ...stats(row),
        category: item.category && itemNames[item.category],
        recommended: heroes((row.champions ?? []).map((c) => c.characterId)).slice(0, 3),
      });
    }
  } else if (data.tab === tabs.traits) {
    for (const trait of metadata.traits) {
      const levels = new Map<number, TftRanking>();
      for (const row of data.traits.filter((entry) => entry.traitId === trait.key)) {
        // 相同羁绊档位可能按样式进一步拆开，按场次合并，不重复展示。
        const current = levels.get(row.count);
        const score = stats(row);
        if (current && current.count && score.count) {
          const total = current.count + score.count;
          for (const k of ['avg', 'top4', 'win'] as const) {
            const first = current[k],
              second = score[k];
            if (first != null && second != null)
              current[k] = (first * current.count + second * score.count) / total;
          }
          current.count = total;
          continue;
        }
        const level = trait.levels?.find((level) => level.count === row.count);
        const description = [trait.description, level?.description].filter(Boolean).join('\n');
        levels.set(row.count, {
          ...entity({ ...trait, description }),
          ...score,
          category: row.count + ((trait.apiName || trait.key) === 'DA_KDA19' ? ' 星' : ' 层'),
          recommended: trait.champions?.map(entity),
        });
      }
      result.push(...levels.values());
    }
  } else if (data.tab === tabs.augments) {
    const tiers = new Map(data.augments.map((a) => [a.key, a.opTier]));
    for (const augment of metadata.augments) {
      result.push({
        ...entity(augment),
        tier: tiers.get(augment.key) || undefined,
        category: augment.tier && rarity[augment.tier],
      });
    }
    const order = ['OP', 'S', 'A', 'B', 'C', 'D', ''];
    return result.sort((a, b) => order.indexOf(a.tier || '') - order.indexOf(b.tier || ''));
  }
  return result.sort((a, b) => (a.avg ?? Infinity) - (b.avg ?? Infinity));
}

interface BoardUnit {
  champion: number;
  items: number[];
  star?: number;
  isCore?: boolean;
  cell?: { x: number; y: number };
}

interface Comp {
  id: string;
  name: string;
  units: BoardUnit[];
  traits: { trait: number; count: number }[];
  stats: Scores & { count?: number };
  difficulty?: number;
  level?: number;
  strategyLevel?: number;
  isReroll?: boolean;
  teamCode?: string;
}

interface Step {
  level: number;
  play: number;
  units: BoardUnit[];
}

interface Payload {
  tables: { champions: Asset[]; items: Asset[]; traits: Asset[] };
  value: {
    comps?: Comp[];
    comp?: Comp;
    early?: Step;
    middle?: Step;
    buildUp?: Step[];
    generation?: { patch: string };
    metadata?: { currentPatch: string };
    filters?: { tier: string; window: number; region: string };
  };
}

// OP.GG 从棋盘左下角开始计数。客户端从左上角开始计数。
function cell(col: number, row: number) {
  if (Number.isInteger(col) && Number.isInteger(row) && col >= 0 && col < 7 && row >= 0 && row < 4)
    return (3 - row) * 7 + col;
}

function units(board: BoardUnit[], tables: Payload['tables']): TftUnit[] {
  return board.flatMap((unit) => {
    const hero = tables.champions[unit.champion];
    if (!hero?.name) return [];
    return [
      {
        ...entity(hero),
        cost: hero.cost,
        stars: unit.star,
        carry: unit.isCore,
        cell: unit.cell ? cell(unit.cell.x - 1, unit.cell.y - 1) : undefined,
        items: (unit.items ?? [])
          .map((item) => tables.items[item])
          .filter(Boolean)
          .map(entity),
      },
    ];
  });
}

function composition(entry: Comp, tables: Payload['tables']): TftComposition {
  return {
    ...stats(entry.stats),
    count: entry.stats.count,
    id: entry.id,
    name: entry.name,
    tier: entry.stats.tier,
    level: entry.strategyLevel || entry.level,
    reroll: entry.isReroll,
    difficulty: entry.difficulty ? ['', '简单', '中等', '困难'][entry.difficulty] : undefined,
    teamCode: entry.teamCode || undefined,
    units: units(entry.units, tables),
    traits: (entry.traits ?? []).flatMap(({ trait, count }) => {
      const t = tables.traits[trait];
      return t ? [{ ...entity(t), name: count + ' ' + t.name }] : [];
    }),
  };
}

export async function fetchOpggPage(section: TftSection): Promise<TftPage> {
  const tab = section === 'comps' ? 'comps' : tabs[section];
  const rows = frames(await getPage('meta-trends/' + tab));
  const page: TftPage = {
    source: 'opgg',
    updatedAt: Date.now(),
    version: '',
    comps: [],
    rankings: [],
  };
  if (section === 'comps') {
    const { tables, value } = findProps<Payload>(rows, 'payload', (p) => !!p.value?.comps?.length);
    page.version = value.metadata?.currentPatch || value.generation?.patch || '';
    page.comps = (value.comps || [])
      .map((row) => composition(row, tables))
      .filter((row) => row.units.length);
    const f = value.filters;
    if (f)
      page.scope = [
        f.region === 'global' ? '全球' : f.region,
        f.tier === 'PLATINUM+' ? '铂金以上' : f.tier,
        f.window && '近 ' + f.window + ' 小时',
      ]
        .filter(Boolean)
        .join(' · ');
  } else {
    const data = findProps<RankingData>(rows, 'data', (d) => d.tab === tab && !!d.metadata);
    page.version = data.context.version;
    page.rankings = rankings(data);
    page.scope =
      section === 'augments'
        ? 'OP.GG 评级'
        : [
            data.context.region === 'global' ? '全球' : data.context.region,
            data.context.tier === 'ALL' ? '全部段位' : data.context.tier,
          ]
            .filter(Boolean)
            .join(' · ');
  }
  if (!page.comps.length && !page.rankings.length) throw new Error('OP.GG 云顶本版本暂无统计数据');
  return page;
}

export async function fetchOpggDetail(comp: TftComposition): Promise<TftComposition> {
  if (comp.id.startsWith('pick-')) return pickDetail(comp);
  if (!/^[a-f\d]{32}$/i.test(comp.id)) throw new Error('无效的 OP.GG 阵容编号');
  const rows = frames(await getPage('meta-trends/comps/' + comp.id));
  const { tables, value } = findProps<Payload>(
    rows,
    'payload',
    (p) => p.value?.comp?.id === comp.id,
  );
  const boards = [value.early, value.middle, ...(value.buildUp || [])]
    .filter((step): step is Step => !!step?.units?.length)
    .sort((a, b) => b.play - a.play);
  const levels = new Map<number, Step>();
  for (const step of boards) if (!levels.has(step.level)) levels.set(step.level, step);
  const stages = [...levels.values()]
    .sort((a, b) => a.level - b.level)
    .map((board) => ({
      label: board.level + ' 级',
      units: units(board.units, tables),
    }));
  // 只采用同一套完整阵容的真实站位。过渡板可能有替换弈子，不拼接不同棋盘。
  const lineup = boards.find((board) =>
    comp.units.every((hero) =>
      board.units.some(
        (candidate) =>
          (tables.champions[candidate.champion]?.apiName ||
            tables.champions[candidate.champion]?.key) === hero.id && candidate.cell != null,
      ),
    ),
  );
  const formation = lineup && units(lineup.units, tables);
  return {
    ...comp,
    stages,
    units: comp.units.map((hero) => ({
      ...hero,
      cell: hero.cell ?? formation?.find((candidate) => candidate.id === hero.id)?.cell,
    })),
  };
}

// 王者精选由 TFT Labs 维护，编号独立于对局统计榜。两类阵容不能用主 C 名称关联。
interface Pick {
  id: number;
  title: string;
  is_reroll: boolean;
  tierLabel: string;
  core_items: string[];
  thumbnailChampion: Asset;
}
interface PickUnit {
  champion: Asset;
  carry: boolean;
  stars: number;
  resolvedItems: Asset[];
  hex?: { row: number; col: number };
}
interface PickDetail {
  revision: string;
  locale: string;
  comp: {
    id: number;
    board: PickUnit[];
    activeTraits: (Asset & { count: number })[];
    augments: { key: string; note?: string }[][];
    buildup: { boards: Record<string, PickUnit[]>; levelNotes?: Record<string, string> }[];
  };
}
interface Picks {
  patch: string;
  revision: string;
  items: Asset[];
  augments: Asset[];
  comps: Pick[];
  initialCompDetail?: PickDetail;
}

const picksPath = 'challenger-picks';
interface PicksPage {
  data: Picks;
  scripts: string[];
  loadedAt: number;
  action?: Promise<string>;
}
let lastPicks: PicksPage | undefined;

async function loadPicks(): Promise<PicksPage> {
  const rows = frames(await getPage(picksPath));
  const data = findProps<Picks>(rows, 'data', (p) => !!p.revision && !!p.comps?.length);
  // 精选列表的符文只带名称，完整效果说明来自同一页面的悬浮提示数据。
  const tips = findProps<{ augments: Asset[] }>(
    rows,
    'tooltipData',
    (t) => Array.isArray(t.augments),
    { augments: [] },
  );
  const effects = new Map(tips.augments.map((a) => [a.apiName || a.key, a.description]));
  for (const a of data.augments) a.description ??= effects.get(a.apiName || a.key);
  const scripts: string[] = [];
  for (const row of rows) {
    if (Array.isArray(row) && row[1] === 'script') {
      const src = row[3]?.src;
      if (
        typeof src === 'string' &&
        /^https:\/\/s-stats-platform-cdn\.op\.gg\/app-router\/_next\/static\/chunks\/[\w.-]+\.js$/.test(
          src,
        )
      )
        scripts.push(src);
    }
  }
  lastPicks = { data, scripts, loadedAt: Date.now() };
  return lastPicks;
}

export async function fetchOpggPicks(): Promise<TftPage> {
  const { data } = await loadPicks();
  const equipment = lookup(data.items);
  return {
    source: 'picks',
    scope: 'OP.GG × TFT Labs',
    version: data.patch,
    updatedAt: Date.now(),
    rankings: [],
    comps: data.comps.map((entry) => ({
      id: 'pick-' + entry.id,
      name: entry.title,
      tier: entry.tierLabel,
      reroll: entry.is_reroll,
      units: [
        {
          ...entity(entry.thumbnailChampion),
          cost: entry.thumbnailChampion.cost,
          carry: true,
          items: equipment(entry.core_items ?? []).slice(0, 3),
        },
      ],
    })),
  };
}

// 该页只在首屏附带一套阵容，其他详情由其公开的 Next 只读操作按需加载。
// 站点发布会变更操作 ID。仅从当前页面引用的 OP.GG 静态文件中读取这个具名操作，不运行脚本。
async function detailAction(scripts: string[]) {
  const pattern =
    /createServerReference\)\("([a-f0-9]{32,64})",[^;]{1,180}"getTftTierListCompDetailAction"\)/i;
  for (let i = 0; i < Math.min(scripts.length, 10); i += 3) {
    const results = await Promise.all(
      scripts
        .slice(i, i + 3)
        .map(async (src) => {
          const response = await axios.get<string>(src, {
            ...options,
            maxRedirects: 0,
            timeout: 5000,
          });
          return pattern.exec(response.data)?.[1];
        })
        .map((request) => request.catch(() => undefined)),
    );
    const id = results.find(Boolean);
    if (id) return id;
  }
  throw new Error('OP.GG 王者精选暂时无法读取详情，请稍后刷新');
}

async function requestPick(page: PicksPage, id: number): Promise<PickDetail> {
  const { data } = page;
  if (data.initialCompDetail?.comp?.id === id) return data.initialCompDetail;
  page.action ??= detailAction(page.scripts);
  const response = await axios.post<string>(
    TFT + picksPath,
    JSON.stringify(['zh-cn', id, data.revision]),
    {
      ...options,
      maxRedirects: 0,
      headers: {
        Accept: 'text/x-component',
        'Content-Type': 'text/plain;charset=UTF-8',
        'Next-Action': await page.action,
      },
    },
  );
  // 从根帧读取当前请求对应的返回帧，避免误取页面默认的第一套阵容。
  const lines = response.data.split('\n');
  const root = lines.find((line) => line.startsWith('0:'));
  const frameId = root && JSON.parse(root.slice(2)).a?.match(/^\$@([\da-f]+)$/i)?.[1];
  const line = frameId && lines.find((row) => row.startsWith(frameId + ':'));
  if (!line) throw new Error('OP.GG 未返回所选王者精选详情');
  return JSON.parse(line.slice(frameId.length + 1));
}

function pickUnits(board: PickUnit[]): TftUnit[] {
  return board
    .filter((u) => u.champion?.name)
    .map((u) => ({
      ...entity(u.champion),
      cost: u.champion.cost,
      stars: u.stars,
      carry: u.carry,
      cell: u.hex && cell(u.hex.col, u.hex.row),
      items: (u.resolvedItems ?? []).filter(Boolean).map(entity),
    }));
}

async function pickDetail(comp: TftComposition): Promise<TftComposition> {
  if (!/^pick-\d+$/.test(comp.id)) throw new Error('无效的王者精选编号');
  const id = Number(comp.id.slice(5));
  const page =
    lastPicks && Date.now() - lastPicks.loadedAt < 15 * 60000 ? lastPicks : await loadPicks();
  const entry = page.data.comps.find((item) => item.id === id);
  if (!entry || entry.title !== comp.name) throw new Error('王者精选阵容已变更，请刷新列表');
  let detail: PickDetail;
  try {
    detail = await requestPick(page, id);
  } catch (error) {
    if (lastPicks === page) lastPicks = undefined;
    throw error;
  }
  const board = detail?.comp;
  if (
    board?.id !== id ||
    detail.locale !== 'zh-cn' ||
    detail.revision !== page.data.revision ||
    !board.board?.length
  )
    throw new Error('王者精选版本已变化，请刷新列表');
  const augments = new Map(page.data.augments.map((a) => [a.key, a]));
  const route = board.buildup?.find((step) => step.boards && Object.keys(step.boards).length);
  return {
    ...comp,
    units: pickUnits(board.board),
    traits: board.activeTraits?.map((trait) => ({
      ...entity(trait),
      name: trait.count + ' ' + trait.name,
    })),
    augments: board.augments?.flat().flatMap(({ key, note }) => {
      const augment = augments.get(key);
      if (!augment) return [];
      return [
        entity({ ...augment, description: [note, augment.description].filter(Boolean).join('\n') }),
      ];
    }),
    stages: Object.entries(route?.boards || {})
      .filter(([, list]) => list?.length)
      .map(([level, list]) => ({
        label: level + ' 级',
        units: pickUnits(list),
        note: route?.levelNotes?.[level] || undefined,
      })),
  };
}

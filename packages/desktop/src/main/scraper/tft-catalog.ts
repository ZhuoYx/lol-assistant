import axios from 'axios';
import type { TftCatalog, TftPage, TftSection } from '@lol-assistant/shared';

const base = 'https://game.gtimg.cn/images/lol/act/img/tft/';
const categories: Record<string, string> = {
  '1': '基础装备',
  '2': '合成装备',
  '3': '光明装备',
  '4': '特殊装备',
  '5': '纹章',
  '6': '神器',
  '9': '辅助装备',
};
type Entry = Record<string, string> & { level?: Record<string, string> };
interface Table {
  season: string;
  version: string;
  data: Entry[] | Record<string, Entry>;
}

function clean(value?: string) {
  return (value || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>|%i:\w+[%％]/gi, '')
    .trim();
}

function ids(value: string) {
  return (value || '')
    .split(',')
    .map((id) => id.trim())
    .filter((id) => id && id !== '0');
}

function entries(table: Table) {
  return Object.values<Entry>(table.data).filter((x) => x.isShow !== '0');
}

// 中文官网和国际统计站的 ID 大小写偶有差异，保留腾讯原 ID 供存档和导入。
export function parseTftCatalog([chess, equip, race, job, hex]: Table[]): TftCatalog {
  if (!chess.season || [equip, race, job].some((x) => x.season !== chess.season)) {
    throw new Error('云顶资料赛季不一致');
  }
  const pieces = entries(chess)
    .filter((x) => x.hero_EN_name && x.displayName)
    .map((x) => ({
      id: x.hero_EN_name,
      name: x.displayName,
      cost: Number(x.price),
      icon: base + 'champions/' + x.name,
      role: x.chessRole,
      range: Number(x.attackRange),
      traits: Number(x.price) > 0 ? [...ids(x.raceIds), ...ids(x.jobIds)] : [],
      description: [x.skillName, clean(x.skillIntroduce)].filter(Boolean).join(' · '),
    }));
  const catalog: TftCatalog = {
    season: chess.season,
    version: chess.version,
    heroes: pieces.filter((x) => x.cost > 0),
    tokens: pieces.filter((x) => x.cost === 0),
    items: entries(equip)
      .filter((x) => x.englishName)
      .map((x) => {
        const traitId = [...ids(x.jobId), ...ids(x.raceId)][0];
        return {
          id: x.englishName,
          name: x.name,
          icon: x.imagePath,
          description: clean(x.effect),
          category: traitId ? '纹章' : categories[x.type],
          components: ids(x.formula),
          traitId,
        };
      }),
    traits: [...entries(race), ...entries(job)]
      .filter((x) => x.characterid)
      .map((x) => ({
        id: x.characterid,
        name: x.name,
        icon: x.imagePath,
        description: clean(x.introduce),
        byStars: x.characterid === 'DA_KDA19',
        levels: Object.keys(x.level || {})
          .map(Number)
          .filter((n) => n > 0)
          .sort((a, b) => a - b),
      })),
    augments:
      hex?.season === chess.season
        ? entries(hex)
            .filter((x) => x.augments)
            .map((x) => ({
              id: x.augments,
              name: x.name,
              icon: x.imgUrl,
              description: clean(x.description),
              category: ['', '白银', '黄金', '棱彩'][Number(x.type)],
            }))
        : [],
  };
  if (!catalog.heroes.length || !catalog.items.length || !catalog.traits.length) {
    throw new Error('腾讯云顶资料不完整');
  }
  return catalog;
}

export async function fetchTftCatalog() {
  async function get(file: string) {
    const { data } = await axios.get<Table>(base + 'js/' + file + '.js', {
      responseType: 'json',
      timeout: 12000,
      maxRedirects: 0,
      maxContentLength: 4_000_000,
    });
    return data;
  }
  const tables = await Promise.all(
    ['chess', 'equip', 'race', 'job']
      .map(get)
      .concat(get('hex').catch(() => ({ season: '', version: '', data: [] }))),
  );
  return parseTftCatalog(tables);
}

export function catalogPage(catalog: TftCatalog, section: TftSection): TftPage {
  const byId = new Map(
    [...catalog.heroes, ...catalog.items, ...catalog.traits].map((x) => [x.id, x]),
  );
  const rankings =
    section === 'heroes'
      ? catalog.heroes.map((x) => ({
          ...x,
          category: x.role,
          recommended: x.traits.flatMap((id) => byId.get(id) ?? []),
        }))
      : section === 'items'
        ? catalog.items.map((x) => ({
            ...x,
            recommended: x.components?.flatMap((id) => byId.get(id) ?? []),
          }))
        : section === 'traits'
          ? catalog.traits.map((x) => ({
              ...x,
              category: x.levels.join(' / ') + (x.byStars ? ' 星' : ''),
              recommended: catalog.heroes.filter((h) => h.traits.includes(x.id)),
            }))
          : catalog.augments;
  return {
    version: catalog.season,
    source: 'qq',
    scope: '腾讯官方图鉴',
    updatedAt: Date.now(),
    comps: [],
    rankings,
    stale: catalog.stale,
  };
}

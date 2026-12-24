import { app, ipcMain, shell } from 'electron';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  TftCatalog,
  TftComposition,
  TftPage,
  TftSection,
  TftSource,
} from '@lol-assistant/shared';
import { catalogPage, fetchTftCatalog } from '../scraper/tft-catalog';
import { fetchOpggPage, fetchOpggPicks, fetchOpggDetail } from '../scraper/tft-opgg';
import { fetchTactics, tacticsUrl } from '../scraper/tft-tactics';
import { logger } from '../utils/logger';

const sections = {
  comps: 'comps',
  heroes: 'champion',
  items: 'item',
  augments: 'augments',
  traits: 'synergy',
};
const halfHour = 30 * 60_000;
const pending = new Map<string, Promise<unknown>>();
const details = new Map<string, Promise<TftComposition>>();

function sourceUrl(source: TftSource, section: TftSection) {
  if (typeof section === 'string' && Object.hasOwn(sections, section)) {
    if (source === 'opgg') return 'https://op.gg/zh-cn/tft/meta-trends/' + sections[section];
    if (source === 'picks' && section === 'comps')
      return 'https://op.gg/zh-cn/tft/challenger-picks';
    if (source === 'tactics') return tacticsUrl(section);
    if (source === 'qq' && section !== 'comps') return 'https://lol.qq.com/tft/';
  }
  throw new Error('不支持的云顶数据来源');
}

// 只落盘公开统计和图鉴。账号、战绩和对局信息不经过这里。
async function cached<T extends TftPage | TftCatalog>(
  key: string,
  ttl: number,
  refresh: boolean,
  fetch: () => Promise<T>,
): Promise<T> {
  const inflight = pending.get(key);
  if (inflight) return inflight as Promise<T>;
  const task = (async () => {
    const dir = path.join(app.getPath('userData'), 'tft');
    const file = path.join(dir, 'v2-' + key + '.json');
    const old: { time: number; data: T } | null = await fs
      .readFile(file, 'utf8')
      .then((raw) => JSON.parse(raw))
      .catch(() => null);
    const age = Date.now() - (old?.time ?? 0);
    if (old?.data && !refresh && age < ttl) return old.data;
    try {
      const data = await fetch();
      try {
        if (!data.stale) {
          await fs.mkdir(dir, { recursive: true });
          await fs.writeFile(file, JSON.stringify({ time: Date.now(), data }));
        }
      } catch {
        logger.warn('无法写入云顶资料缓存', key);
      }
      return data;
    } catch (error) {
      logger.warn('请求云顶资料失败', key, String(error));
      if (old?.data && age < 48 * 60 * 60_000) return { ...old.data, stale: true };
      throw new Error('无法获取云顶资料，请检查网络或切换数据来源');
    }
  })().finally(() => pending.delete(key));
  pending.set(key, task);
  return task;
}

function getCatalog(refresh = false) {
  return cached('catalog', 6 * 60 * 60_000, refresh, fetchTftCatalog);
}

async function getPage(source: TftSource, section: TftSection, refresh = false): Promise<TftPage> {
  sourceUrl(source, section);
  if (source === 'qq') {
    const result = catalogPage(await getCatalog(refresh), section);
    if (!result.rankings.length) throw new Error('图鉴暂不可用');
    return result;
  }
  return cached(source + '-' + section, halfHour, refresh, async () => {
    const page =
      source === 'picks'
        ? await fetchOpggPicks()
        : source === 'tactics'
          ? await fetchTactics(section, await getCatalog())
          : await fetchOpggPage(section);
    if (!(section === 'comps' ? page.comps : page.rankings)?.length)
      throw new Error('云顶数据为空');
    return { ...page, source };
  });
}

async function getDetail(source: TftSource, id: string) {
  // 只使用已获取的列表项构造详情请求，不直接信任页面传入的地址或请求参数。
  const page = await getPage(source, 'comps');
  const comp = page.comps.find((row) => row.id === id);
  if (!comp) throw new Error('阵容已更新，请刷新列表');
  if (source === 'tactics') return comp;
  const key = [source, page.updatedAt, id].join(':');
  if (!details.has(key)) {
    if (details.size >= 50) details.delete(details.keys().next().value!);
    const task = fetchOpggDetail(comp).catch((error) => {
      details.delete(key);
      logger.warn('无法加载云顶阵容详情', String(error));
      throw new Error('暂时无法获取阵容详情');
    });
    details.set(key, task);
  }
  return details.get(key)!;
}

export function registerTftHandlers() {
  ipcMain.handle('tft:guide', () =>
    shell.openExternal('https://www.datatft.com/comps/tier?lang=zh'),
  );
  ipcMain.handle('tft:catalog', (_, refresh) => getCatalog(refresh === true));
  ipcMain.handle('tft:page', (_, source, section, refresh) =>
    getPage(source, section, refresh === true),
  );
  ipcMain.handle('tft:detail', (_, source, id) => getDetail(source, id));
  ipcMain.handle('tft:open', (_, source, section) =>
    shell.openExternal(sourceUrl(source, section)),
  );
}

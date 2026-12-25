import axios from 'axios';
import { parse } from 'node-html-parser';
import { CHAMPION_ID_MAP, type LaterItemGroup } from '@lol-assistant/shared';

/** OP.GG 的 last_items 没有购买顺序，只有出装页按第 4、5、6 件分别统计。 */
function parseLaterItems(
  html: string,
  path: string,
  region: string,
  tier: string,
): LaterItemGroup[] {
  const root = parse(html);
  const canonical = root.querySelector('link[rel="canonical"]')?.getAttribute('href');
  // 冷门分路可能回退到默认分路。不要将其他样本的统计拼进当前推荐。
  if (
    canonical?.replace(/\/$/, '') !== 'https://op.gg' + path ||
    root.querySelector('#headerFilterRegion option[selected]')?.getAttribute('value') !== region ||
    root.querySelector('#selectTier option[selected]')?.getAttribute('value') !== tier
  ) {
    return [];
  }

  const groups: LaterItemGroup[] = [];
  for (const caption of root.querySelectorAll('caption')) {
    const match = caption.text.trim().match(/^Depth ([456]) Items Table$/);
    if (!match) continue;
    const slot = Number(match[1]) as 4 | 5 | 6;
    if (groups.some((group) => group.slot === slot)) continue;
    const options: LaterItemGroup['options'] = [];
    for (const row of caption.parentNode.querySelectorAll('tbody tr')) {
      const [item, stats] = row.querySelectorAll('td');
      const icon = item?.querySelector('img')?.getAttribute('src');
      const itemId = Number(icon?.match(/\/item\/(\d+)\.png(?:\?|$)/)?.[1]);
      // 两列分别为装备图标、胜率和场次。表尾可能有空占位行。
      const values = stats?.text.trim().match(/^(\d+(?:\.\d+)?)\s*%\s*([\d,]+)\s+games?$/);
      if (!itemId || !values || options.some((option) => option.itemId === itemId)) continue;
      const winRate = Number(values[1]) / 100;
      const sampleSize = Number(values[2].replaceAll(',', ''));
      if (winRate <= 1 && sampleSize > 0) options.push({ itemId, winRate, sampleSize });
    }
    if (options.length) groups.push({ slot, options });
  }
  return groups;
}

export async function fetchLaterItems(
  championId: number,
  position: string,
  region: string,
  tier: string,
  signal?: AbortSignal,
): Promise<LaterItemGroup[]> {
  const slug = championId === 62 ? 'monkeyking' : CHAMPION_ID_MAP[championId]?.toLowerCase();
  if (!slug || !['top', 'jungle', 'mid', 'adc', 'support'].includes(position)) return [];
  const path = '/lol/champions/' + slug + '/build/' + position;
  try {
    const timeout = AbortSignal.timeout(4500);
    const { data } = await axios.get<string>('https://op.gg' + path, {
      params: { region, tier },
      headers: { 'Accept-Language': 'en' },
      responseType: 'text',
      maxContentLength: 2 * 1024 * 1024,
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    return parseLaterItems(data, path, region, tier);
  } catch {
    // 出装页是附加数据，超时或页面变化时保留主接口返回的符文、核心装和加点。
    return [];
  }
}

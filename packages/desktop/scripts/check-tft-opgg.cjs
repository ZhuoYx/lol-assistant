// node --test packages/desktop/scripts/check-tft-opgg.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

const { outputText } = ts.transpileModule(
  readFileSync(join(__dirname, '../src/main/scraper/tft-opgg.ts'), 'utf8'),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  },
);
function adapter(get, post) {
  const api = {};
  new Function('require', 'exports', outputText)(() => ({ get, post }), api);
  return api;
}
function page(props, extra = '') {
  const rows =
    'a:' +
    JSON.stringify(['$', 'main', null, { children: ['$', 'x', null, props] }]) +
    '\n' +
    extra;
  const block = (part) => '<script>self.__next_f.push(' + JSON.stringify([1, part]) + ')</script>';
  return { data: block(rows.slice(0, 40)) + block(rows.slice(40)) };
}
const hero = { key: 'h', name: '弈子', cost: 4 };
const item = { key: 'i', name: '装备' };
const tables = { champions: [hero], items: [item], traits: [] };
const id = 'a'.repeat(32);
const comp = {
  id,
  name: '阵容',
  stats: { top4Rate: 0.62, winRate: 0, count: 20, pickRatePerLobby: 0.7 },
  units: [{ champion: 0, items: [0], star: 2 }],
};

test('OP.GG 解析分片，保留零胜率，转换坐标，只返回与列表 ID 匹配的详情', async () => {
  let value = { comps: [comp], generation: { patch: '19.2' } };
  const api = adapter(async () => page({ payload: { tables, value } }));
  const result = await api.fetchOpggPage('comps');
  const row = result.comps[0];
  assert.equal(result.version, '19.2');
  assert.equal(row.top4, 62);
  assert.equal(row.win, 0);
  assert.equal(row.count, 20);
  assert.equal(row.frequency, 0.7);
  assert.equal(row.units[0].items[0].name, '装备');
  value = {
    comp,
    buildUp: [2, 9].map((play) => ({
      level: 6,
      play,
      units: [{ champion: 0, cell: { x: 7, y: play === 9 ? 1 : 4 } }],
    })),
  };
  const detail = await api.fetchOpggDetail(row);
  assert.equal(detail.stages.length, 1);
  assert.equal(detail.units[0].cell, 27);
  await assert.rejects(api.fetchOpggDetail({ id: '../路径' }), /无效/);
  await assert.rejects(api.fetchOpggDetail({ id: 'b'.repeat(32) }), /暂无|暂未/);
});

test('OP.GG 羁绊同层按场次加权，强化只展示数据源的评级', async () => {
  const context = { version: '19.2' };
  const synergy = {
    tab: 'synergy',
    context,
    metadata: { traits: [{ key: 'x', name: '羁绊' }] },
    traits: [
      { traitId: 'x', count: 2, totalCount: 2, avgPlacement: 3 },
      { traitId: 'x', count: 2, totalCount: 6, avgPlacement: 5 },
      { traitId: 'x', count: 4, totalCount: 1, avgPlacement: 1 },
    ],
  };
  const augments = {
    tab: 'augments',
    context,
    metadata: { augments: [{ key: 'q', name: '符文', tier: 'gold' }] },
    augments: [{ key: 'q', opTier: 'A' }],
  };
  const api = adapter(async (url) => page({ data: url.endsWith('/synergy') ? synergy : augments }));
  const traits = (await api.fetchOpggPage('traits')).rankings;
  assert.equal(traits.length, 2);
  assert.equal(traits[1].count, 8);
  assert.equal(traits[1].avg, 4.5);
  const [augment] = (await api.fetchOpggPage('augments')).rankings;
  assert.equal(augment.tier, 'A');
  assert.equal(augment.category, '黄金');
  assert.equal(augment.win, undefined);
});

test('按游戏 ID 关联英雄和装备，不返回来源缺失的英雄或非 OP.GG 图标', async () => {
  const context = { version: '19.2' };
  const metadata = {
    champions: [hero],
    items: [{ ...item, imageUrl: 'https://invalid.test/icon.png' }],
  };
  const champion = {
    tab: 'champion',
    context,
    metadata,
    champions: [{ characterId: 'missing' }, { characterId: 'h', totalCount: 201 }],
    recommendations: [{ characterId: 'h', itemNames: ['missing', 'i'] }],
  };
  const equipment = {
    tab: 'item',
    context,
    metadata,
    items: [{ itemId: 'i', champions: [{ characterId: 'h' }] }],
  };
  const api = adapter(async (url) =>
    page({ data: url.endsWith('/champion') ? champion : equipment }),
  );
  const heroes = (await api.fetchOpggPage('heroes')).rankings;
  assert.equal(heroes.length, 1);
  assert.equal(heroes[0].count, 201);
  assert.equal(heroes[0].recommended[0].id, 'i');
  const [row] = (await api.fetchOpggPage('items')).rankings;
  assert.equal(row.icon, '');
  assert.equal(row.recommended[0].name, '弈子');
  await assert.rejects(
    adapter(async () => ({ data: '<html></html>' })).fetchOpggPage('items'),
    /暂未/,
  );
});

test('王者精选只读当页静态引用，拒绝错误版本，读取所选编号对应的过渡提示与强化', async () => {
  const revision = 'v1';
  const unit = { champion: hero, hex: { row: 3, col: 1 }, resolvedItems: [item] };
  const data = {
    revision,
    items: [item],
    augments: [{ key: 'a', name: '强化' }],
    comps: [{ id: 13, title: '阵容', thumbnailChampion: hero, core_items: ['i'] }],
  };
  const script = 'https://s-stats-platform-cdn.op.gg/app-router/_next/static/chunks/page.js';
  const js = (src) => 'f:' + JSON.stringify(['$', 'script', 'script-2', { src }]) + '\n';
  const key = 'd'.repeat(42);
  let version = 'v2';
  const requested = [];
  const api = adapter(
    async (url) => {
      if (url.endsWith('/challenger-picks'))
        return page({ data }, js('https://untrusted.test/page.js') + js(script));
      requested.push(url);
      return {
        data: 'createServerReference)("' + key + '",a,void 0,b,"getTftTierListCompDetailAction")',
      };
    },
    async (_, body, { headers }) => {
      assert.deepEqual(JSON.parse(body), ['zh-cn', 13, revision]);
      assert.equal(headers['Next-Action'], key);
      const payload = {
        locale: 'zh-cn',
        revision: version,
        comp: {
          id: 13,
          board: [unit],
          augments: [[{ key: 'a' }]],
          buildup: [{ boards: { 4: [unit] }, levelNotes: { 4: '说明' } }],
        },
      };
      return { data: '0:{"a":"$@2"}\n1:{"comp":{"id":1}}\n2:' + JSON.stringify(payload) };
    },
  );
  const [row] = (await api.fetchOpggPicks()).comps;
  await assert.rejects(api.fetchOpggDetail(row), /版本/);
  version = revision;
  const detail = await api.fetchOpggDetail(row);
  assert.deepEqual(requested, [script]);
  assert.equal(detail.units[0].cell, 1);
  assert.equal(detail.stages[0].note, '说明');
  assert.equal(detail.augments[0].name, '强化');
});

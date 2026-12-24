// node --test packages/desktop/scripts/check-tft.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');

function load(path) {
  const { outputText } = ts.transpileModule(readFileSync(join(__dirname, '../src', path), 'utf8'), {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
    },
  });
  const api = {};
  new Function('require', 'exports', outputText)(
    (name) => (name === 'axios' ? {} : require(name)),
    api,
  );
  return api;
}

const { parseTftCatalog, catalogPage } = load('main/scraper/tft-catalog.ts');
const { parseTactics, tacticsUrl } = load('main/scraper/tft-tactics.ts');
const { arrangeUnits, importUnits, countTraits, serializeUnits, readUnits } = load(
  'renderer/src/components/tft/BuilderModel.ts',
);

const table = (data, season = 'S1') => ({ data, season, version: '1.0' });
const tables = [
  table([
    {
      hero_EN_name: 'H1',
      displayName: '甲',
      name: 'a.png',
      price: '2',
      raceIds: 'R, 0',
      jobIds: 'J',
    },
    { hero_EN_name: 'H2', displayName: '乙', name: 'b.png', price: '3', raceIds: 'R' },
    { hero_EN_name: 'Hidden', price: '4', isShow: '0' },
    { hero_EN_name: 'Token', displayName: '乐器', price: '0', jobIds: 'J' },
  ]),
  table([
    { englishName: 'Base', name: '散件', type: '1', raceId: '0' },
    { englishName: 'Badge', name: '纹章', type: '2', jobId: 'J', formula: 'Base, Base' },
  ]),
  table([{ characterid: 'R', name: '种族', level: { 2: '', 4: '' } }]),
  table([{ characterid: 'J', name: '职业', level: { 2: '', 3: '' } }]),
  table({ 11: { augments: 'A', type: '2', name: '强化', description: '<b>效果</b><br>说明' } }),
];
const catalog = parseTftCatalog(tables);
const [first, second] = catalog.heroes;
const [base, badge] = catalog.items;

function parse(section, pageProps, dataSource = catalog) {
  const data = JSON.stringify({ props: { pageProps } });
  const html = `<title>Patch 1.0b</title><script id="__NEXT_DATA__" type="application/json">${data}</script>`;
  return parseTactics(html, section, dataSource);
}

test('腾讯图鉴过滤隐藏和零费弈子，保留重复合成材料与对象形式的强化表', () => {
  assert.equal(catalog.heroes.length, 2);
  assert.deepEqual(first.traits, ['R', 'J']);
  assert.equal(first.cost, 2);
  assert.equal(base.traitId, undefined);
  assert.equal(badge.traitId, 'J');
  assert.equal(badge.category, '纹章');
  assert.deepEqual(catalogPage(catalog, 'items').rankings[1].recommended, [base, base]);
  assert.deepEqual(catalogPage(catalog, 'traits').rankings[1].recommended, [first]);
  assert.equal(catalog.augments[0].category, '黄金');
  assert.equal(catalog.augments[0].description, '效果 说明');
});

test('核心资料不同赛季时中止，单独缺少当季强化仍可读图鉴', () => {
  assert.throws(() => parseTftCatalog([tables[0], table([], 'S0'), ...tables.slice(2)]));
  const partial = parseTftCatalog([...tables.slice(0, 4), table(tables[4].data, 'S0')]);
  assert.deepEqual(partial.augments, []);
  assert.deepEqual(partial.heroes, catalog.heroes);
});

test('阵容选择最大样本变体，前四率与登顶率使用整个阵容分组样本数', () => {
  const full = {
    count: 1000,
    place: 4.5,
    top4: 530,
    win: 0,
    code: 'team',
    comps: [
      { units: ['h1'], count: 400 },
      { units: ['h1', 'h2'], count: 600 },
    ],
    carryUnits: [['h2', 3]],
    unitItems: [
      { unitId: 'h2', itemId: 'base', count: 5 },
      { unitId: 'h2', itemId: 'badge', count: 20 },
    ],
  };
  const { version, comps } = parse('comps', { initialData: { groups: [{ full }] } });
  assert.equal(version, '1.0b');
  assert.equal(comps[0].name, '乙');
  assert.equal(comps[0].top4, 53);
  assert.equal(comps[0].win, 0);
  assert.equal(comps[0].teamCode, 'team');
  assert.deepEqual(
    comps[0].traits.map((t) => t.name),
    ['种族', '职业'],
  );
  assert.deepEqual(comps[0].units[1].items, [badge, base]);
});

test('排行保留源站百分比，按 ID 匹配推荐项，按档位查找羁绊门槛', () => {
  const row = { count: 400, place: 3.5, top4: 52.75, won: 9.25 };
  const statsData = {
    units: { h1: { ...row, topItems: ['BASE'] }, h2: { ...row, count: 0 } },
    items: [{ ...row, itemId: 'BASE', topUsers: [['h1', 2]] }],
    traits: { r__2: row },
  };
  const { rankings } = parse('heroes', { statsData });
  assert.equal(rankings.length, 1);
  assert.equal(rankings[0].top4, row.top4);
  assert.equal(rankings[0].win, row.won);
  assert.deepEqual(rankings[0].recommended, [base]);
  assert.deepEqual(parse('items', { statsData }).rankings[0].recommended, [first]);
  assert.match(parse('traits', { statsData }).rankings[0].category, /^4/);
  assert.throws(() => parse('heroes', { statsData: { units: { old: row } } }));
  assert.throws(() => tacticsUrl('augments'));
});

test('棋盘优先保留有效格位，缺失、冲突与越界格位自动补空', () => {
  const units = [undefined, 27, 27, 28, 0].map((cell, id) => ({ cell, id, items: [] }));
  const board = arrangeUnits(units);
  assert.equal(board.length, 28);
  assert.equal(board[0].id, 4);
  assert.equal(board[27].id, 1);
  assert.deepEqual(
    board.slice(1, 4).map((u) => u.id),
    [0, 2, 3],
  );
  assert.equal(board.filter(Boolean).length, units.length);
  assert.equal(units[0].cell, undefined);
});

test('同名弈子与重复纹章不叠加人数，纹章可以补齐羁绊', () => {
  const units = [
    { ...first, items: [badge] },
    { ...first, items: [] },
    { ...second, items: [badge, badge] },
  ];
  const totals = countTraits(units, catalog);
  assert.deepEqual(
    totals.map((x) => [x.trait.id, x.count, x.active, x.next]),
    [
      ['R', 2, true, 4],
      ['J', 2, true, 3],
    ],
  );
  assert.ok(countTraits(units.slice(0, 2), catalog).every((x) => !x.active && x.count === 1));
});

test('导入兼容不同大小写和同名资源，存档只保留标识、星级和格位', () => {
  const { placed, skipped } = importUnits(
    [
      { id: 'h1', stars: 3, cell: 9, items: [{ id: 'old', name: '纹章' }, { id: 'missing' }] },
      { id: 'missing', cell: 1, items: [] },
    ],
    catalog,
  );
  assert.equal(skipped, 2);
  const raw = serializeUnits(placed);
  assert.deepEqual(JSON.parse(raw), [{ id: 'H1', stars: 3, cell: 9, items: ['Badge'] }]);
  assert.deepEqual(readUnits(raw, catalog), placed);
});

test('异常记录不影响同一存档中的正常弈子', () => {
  const raw = JSON.stringify([
    null,
    {},
    { id: 0 },
    { id: 'H2', cell: 28, items: [] },
    { id: 'H1', cell: 0, stars: -1, items: ['badge', 7, null] },
    { id: 'H2', cell: 0, items: [] },
    { id: 'H2', cell: 3, stars: 2, items: ['Base', 'Base', 'Base', 'Base'] },
  ]);
  assert.deepEqual(readUnits(raw, catalog), [
    { ...first, cell: 0, stars: 1, items: [badge] },
    { ...second, cell: 3, stars: 2, items: [base, base, base] },
  ]);
});

test('过渡站位中的召唤物随棋盘导入保存，不计入羁绊', () => {
  const { placed, skipped } = importUnits([{ id: 'Token', cell: 13, items: [] }], catalog);
  assert.equal(skipped, 0);
  const saved = readUnits(serializeUnits(placed), catalog);
  assert.equal(saved[0].cell, 13);
  assert.equal(saved[0].cost, 0);
  assert.deepEqual(countTraits(saved, catalog), []);
});

test('云顶图标缓存只接受统计站和腾讯资料目录内的图片', () => {
  const { isTftIconUrl } = require('@lol-assistant/shared');
  assert.ok(isTftIconUrl(first.icon));
  assert.ok(isTftIconUrl('https://c-tft-api.op.gg/img/set/19/tft-trait/k-da.svg'));
  assert.ok(isTftIconUrl('https://tft-api.op.gg/api/v3/meta/augment-icons/DA_Test.png'));
  for (const url of [
    'https://c-tft-api.op.gg/img/../other/a.png',
    'http://c-tft-api.op.gg/img/a.png',
    'https://game.gtimg.cn.example.org/images/lol/act/img/tft/champions/test.jpg',
    'https://game.gtimg.cn/images/lol/act/img/tft/test.js',
  ])
    assert.equal(isTftIconUrl(url), false);
});

test('K/DA 羁绊按不同弈子的最高星级求和，排行与图鉴都注明星级', () => {
  const starCatalog = parseTftCatalog([
    table(tables[0].data.map((hero) => ({ ...hero, raceIds: 'DA_KDA19' }))),
    tables[1],
    table([{ characterid: 'DA_KDA19', name: 'K/DA', level: { 3: '', 5: '', 7: '' } }]),
    tables[3],
  ]);
  const units = [
    { ...first, stars: 3, items: [] },
    { ...first, stars: 1, items: [] },
    { ...second, stars: 2, items: [] },
  ];
  const [kda, regular] = countTraits(units, starCatalog);
  assert.deepEqual([kda.count, kda.active, kda.next], [5, true, 7]);
  assert.equal(regular.count, 1);
  assert.match(catalogPage(starCatalog, 'traits').rankings[0].category, /星/);
  const statsData = { traits: { DA_KDA19__2: { count: 15, place: 2.5, top4: 80, won: 20 } } };
  assert.equal(parse('traits', { statsData }, starCatalog).rankings[0].category, '5 星');
});

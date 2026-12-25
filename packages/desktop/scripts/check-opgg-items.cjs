// Run with: node --test packages/desktop/scripts/check-opgg-items.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const ts = require('typescript');

const source = readFileSync(require.resolve('../src/main/scraper/opgg-items.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});

function withRequest(get) {
  const mod = { exports: {} };
  const load = (name) => (name === 'axios' ? { default: { get } } : require(name));
  new Function('require', 'module', 'exports', outputText)(load, mod, mod.exports);
  return mod.exports.fetchLaterItems;
}

function item(id, win, games) {
  return `<tr><td><img src="https://opgg-static.akamaized.net/meta/images/lol/16.24.1/item/${id}.png?image=1"></td>
    <td><strong>${win}%</strong><span>${games}</span></td></tr>`;
}

function table(slot, rows) {
  return `<table><caption>Depth <!-- -->${slot}<!-- --> Items Table</caption><tbody>${rows}</tbody></table>`;
}

const data = `<link rel="canonical" href="https://op.gg/lol/champions/ahri/build/mid">
  <select id="selectTier"><option selected="" value="emerald_plus">Emerald+</option></select>
  <select id="headerFilterRegion"><option selected="" value="kr">Korea</option></select>
  ${table(3, item(3118, 50, '70 games'))}
  ${table(4, item(3089, 57.59, '2,622 games') + item(3157, 64.29, '2,229 games'))}
  ${table(5, item(3089, 63.09, '531 games') + item(3089, 63.09, '531 games'))}
  ${table(6, item(3157, 0, '1 game') + item(4646, 100, '1 game') + '<tr><td></td><td></td></tr>')}
  ${table(6, item(1001, 45, '100 games'))}`;

test('OP.GG retains per-slot choices, rates and sample counts without inventing pick rates', async () => {
  const fetch = withRequest(async (url, options) => {
    assert.equal(url, 'https://op.gg/lol/champions/ahri/build/mid');
    assert.deepEqual(options.params, { region: 'kr', tier: 'emerald_plus' });
    return { data };
  });
  const groups = await fetch(103, 'mid', 'kr', 'emerald_plus');
  assert.deepEqual(groups, [
    {
      slot: 4,
      options: [
        { itemId: 3089, winRate: 57.59 / 100, sampleSize: 2622 },
        { itemId: 3157, winRate: 64.29 / 100, sampleSize: 2229 },
      ],
    },
    { slot: 5, options: [{ itemId: 3089, winRate: 63.09 / 100, sampleSize: 531 }] },
    {
      slot: 6,
      options: [
        { itemId: 3157, winRate: 0, sampleSize: 1 },
        { itemId: 4646, winRate: 1, sampleSize: 1 },
      ],
    },
  ]);
});

test('OP.GG never merges recommendations for a different champion, lane, region or tier', async () => {
  const fetch = withRequest(async () => ({ data }));
  assert.deepEqual(await fetch(99, 'mid', 'kr', 'emerald_plus'), []);
  assert.deepEqual(await fetch(103, 'top', 'kr', 'emerald_plus'), []);
  assert.deepEqual(await fetch(103, 'mid', 'global', 'emerald_plus'), []);
  assert.deepEqual(await fetch(103, 'mid', 'kr', 'diamond_plus'), []);
});

test('OP.GG uses monkeyking for Wukong and degrades gracefully on failure or cancellation', async () => {
  let request;
  const fetch = withRequest(async (url, { signal }) => {
    request = { url, signal };
    throw new Error('Unavailable');
  });
  const controller = new AbortController();
  assert.deepEqual(await fetch(62, 'jungle', 'kr', 'emerald_plus', controller.signal), []);
  assert.equal(request.url, 'https://op.gg/lol/champions/monkeyking/build/jungle');
  controller.abort();
  assert.equal(request.signal.aborted, true);
  request = undefined;
  assert.deepEqual(await fetch(99999, 'mid', 'kr', 'emerald_plus'), []);
  assert.deepEqual(await fetch(103, 'none', 'kr', 'emerald_plus'), []);
  assert.equal(request, undefined);
});

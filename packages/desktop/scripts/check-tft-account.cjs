// node --test packages/desktop/scripts/check-tft-account.cjs
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const { test } = require('node:test');
const assert = require('node:assert/strict');
const ts = require('typescript');
const source = readFileSync(join(__dirname, '../src/main/ipc/tft-account.ts'), 'utf8');
const { outputText } = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const current = { puuid: 'current-user', gameName: '小魄罗', tagLine: 'CN1', profileIconId: 0 };
const ranked = { tier: 'GOLD', division: 'III', leaguePoints: 0 };
const me = {
  puuid: current.puuid,
  placement: 2,
  level: 8,
  total_damage_to_players: 59,
  players_eliminated: 0,
  units: [{ character_id: 'TFT18_Ahri', tier: 2, itemNames: ['TFT_Item_BlueBuff'] }],
  traits: [
    { name: 'TFT18_A', num_units: 2, tier_current: 1 },
    { name: 'TFT18_B', num_units: 1, tier_current: 0 },
  ],
};
const game = {
  gameId: 100,
  queueId: 1100,
  gameCreation: 1762000000000,
  game_length: 1760.2,
  participants: [{ puuid: 'other-player', placement: 1 }, me],
};

function setup(overrides = {}) {
  let getAccount;
  const lcuAPI = {
    getCurrentSummoner: async () => current,
    getRankStats: async () => ({ queueMap: { RANKED_TFT: ranked, RANKED_SOLO_5x5: ranked } }),
    request: async () => ({ games: [{ json: game }] }),
    ...overrides,
  };
  const mocks = {
    electron: {
      ipcMain: {
        handle(channel, handler) {
          assert.equal(channel, 'tft:getAccount');
          getAccount = handler;
        },
      },
    },
    '../lcu/api': { lcuAPI },
  };
  const exports = {};
  new Function('require', 'exports', outputText)((name) => mocks[name] ?? require(name), exports);
  exports.registerTftAccountHandlers();
  return getAccount;
}

test('云顶只读已登录用户与独立队列，不接受渲染进程传入的其他账号', async () => {
  const getAccount = setup({
    request: async (method, path) => ({
      games:
        method === 'GET' &&
        path === '/lol-match-history/v1/products/tft/current-user/matches?count=20'
          ? [{ json: game }, { json: game }]
          : [],
    }),
  });
  const account = await getAccount({}, 'other-player');
  assert.equal(account.displayName, '小魄罗#CN1');
  assert.equal(account.profileIconId, 0);
  assert.deepEqual(account.ranks, [{ queue: 'RANKED_TFT', ...ranked }]);
  assert.equal(account.matches.length, 1);
  assert.deepEqual(account.matches[0], {
    gameId: '100',
    queueId: 1100,
    placement: 2,
    level: 8,
    playedAt: game.gameCreation,
    duration: 1760,
    damage: 59,
    eliminated: 0,
    units: [{ id: 'TFT18_Ahri', stars: 2, items: ['TFT_Item_BlueBuff'] }],
    traits: [{ id: 'TFT18_A', count: 2 }],
  });
  assert.doesNotMatch(JSON.stringify(account), /current-user|other-player/);
});

test('云顶兼容下划线字段，排除峡谷、其他账号与异常名次，按时间排序', async () => {
  const load = setup({
    getRankStats: async () => ({ queues: [{ queueType: 'RANKED_TFT_DOUBLE_UP', ...ranked }] }),
    request: async () => ({
      games: [
        game,
        { ...game, gameId: 101, queueId: 420, tft_set_number: 18 },
        { ...game, gameId: 102, participants: [{ ...me, puuid: 'other' }] },
        { ...game, gameId: 103, participants: [{ ...me, placement: 0 }] },
        { json: { game_id: 104, queue_id: 1090, game_datetime: 1780000000, participants: [me] } },
      ],
    }),
  });
  const account = await load();
  assert.deepEqual(
    account.matches.map((m) => m.gameId),
    ['104', '100'],
  );
  assert.equal(account.ranks[0].queue, 'RANKED_TFT_DOUBLE_UP');
});

test('未提供云顶接口时保留账号，区别无对局和不可用，段位失败不影响战绩', async () => {
  const fail = async () => {
    throw new Error('private-raw-error');
  };
  assert.equal((await setup({ request: fail })()).matches, null);
  assert.equal((await setup({ request: async () => ({ games: [null, {}] }) })()).matches, null);
  assert.deepEqual((await setup({ request: async () => ({ games: [] }) })()).matches, []);
  const account = await setup({ getRankStats: fail })();
  assert.deepEqual(account.ranks, []);
  assert.equal(account.matches.length, 1);
});

test('登录切换时丢弃旧结果，客户端登录错误不暴露响应', async () => {
  let n = 0;
  await assert.rejects(
    setup({ getCurrentSummoner: async () => (n++ ? { puuid: 'other' } : current) })(),
    /登录账号/,
  );
  await assert.rejects(
    setup({
      getCurrentSummoner: async () => {
        throw new Error('private-raw-error');
      },
    })(),
    (err) => !err.message.includes('private-raw-error'),
  );
});

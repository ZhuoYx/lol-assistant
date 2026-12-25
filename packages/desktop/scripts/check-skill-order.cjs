// node --test packages/desktop/scripts/check-skill-order.cjs
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const ts = require('typescript');
const file = join(__dirname, '../src/renderer/src/components/rune/skillOrder.ts');
const { outputText } = ts.transpileModule(readFileSync(file, 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
});
const rules = {};
new Function('require', 'exports', outputText)(require, rules);
const { resolveSkillOrder } = rules;
const early = [...'QWEQQRQWQWRWWEE'];

test('标准 15 级推荐只补大招和唯一未满技能，原始推荐保持不变', () => {
  const source = Object.freeze([...early]);
  assert.deepEqual(resolveSkillOrder(99, source), [...early, 'R', 'E', 'E']);
  assert.deepEqual(resolveSkillOrder(99, [...'eqweereqeqrqqww']), [...'EQWEEREQEQRQQWWRWW']);
});

test('优先使用来源完整顺序，特殊英雄和缺失、歧义或异常数据不作推算', () => {
  const complete = [...early, 'E', 'R', 'E'];
  assert.deepEqual(resolveSkillOrder(99, complete), complete);
  for (const id of [43, 60, 76, 77, 126, 523, 0, 99999]) {
    assert.deepEqual(resolveSkillOrder(id, early), early);
  }
  for (const order of [
    [],
    [...'QWE'],
    early.slice(0, 14),
    [...early, 'R'],
    [...'QWEQQRQWQWRWEEE'], // 两项未满
    [...'QWEQQWRWQWRWWEE'], // 没在 6 级点 R
    [...'QQEWWRQWQWRWQEE'], // 2 级时 Q 已升两级
    [...'QWEQQRQWQWRWQEE'], // Q 超过五级
  ]) {
    assert.deepEqual(resolveSkillOrder(99, order), order);
  }
  assert.deepEqual(resolveSkillOrder(99, [...'QW?QQRQWQWRWWEE']), ['Q', 'W']);
});

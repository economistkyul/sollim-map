import test from 'node:test';
import assert from 'node:assert/strict';
import { hhi, level, agreement, shares } from './metrics.mjs';
import { topShare, relativeLevels } from './metrics.mjs';

test('한 곳이 다 가져가면 10000', () => assert.equal(hhi([10]), 10000));
test('네 곳이 똑같으면 2500', () => assert.equal(hhi([5, 5, 5, 5]), 2500));
test('빈 값은 null', () => assert.equal(hhi([]), null));
test('등급 경계', () => {
  assert.equal(level(2500).key, 'high');
  assert.equal(level(1500).key, 'mid');
  assert.equal(level(1499).key, 'low');
});
test('점유율 합계', () => {
  const s = shares([{ name: 'A', mentions: 3 }, { name: 'B', mentions: 1 }]);
  assert.equal(s[0].share, 75);
});
test('모델 일치', () => {
  const a = agreement([
    { model: 'x', brands: [{ name: 'A', mentions: 3 }, { name: 'B', mentions: 1 }] },
    { model: 'y', brands: [{ name: 'A', mentions: 2 }] },
    { model: 'z', brands: [{ name: 'B', mentions: 4 }] },
  ]);
  assert.deepEqual([a.top, a.agree, a.models, a.distinctTops], ['A', 2, 3, 2]);
});

import { amplification, quadrant, leadLag } from './human.mjs';
test('증폭 지수: AI가 더 쏠리면 1보다 큼', () => {
  const a = amplification([{ name: 'A', mentions: 80, search: 40 }, { name: 'B', mentions: 20, search: 60 }]);
  assert.ok(a.ratio > 1);
});
test('사분면: AI가 띄운 쪽', () => {
  const q = quadrant([{ name: 'A', mentions: 80, search: 20 }, { name: 'B', mentions: 20, search: 80 }]);
  assert.equal(q[0].zone, 'ai');
  assert.equal(q[1].zone, 'human');
});
test('선후: 12주 미만은 판단 보류', () => assert.equal(leadLag([1, 2, 3], [1, 2, 3]).verdict, 'hold'));
test('선후: 사람이 2주 먼저', () => {
  const h = [0, 0, 5, 1, 7, 2, 9, 3, 4, 8, 2, 6, 1, 7, 3, 9];
  const ai = [0, 0, 0, 0, 5, 1, 7, 2, 9, 3, 4, 8, 2, 6, 1, 7];
  const r = leadLag(ai, h);
  assert.equal(r.verdict, 'human');
  assert.equal(r.lag, 2);
});

test('상위 3곳 비중', () => {
  const b = [50, 20, 10, 10, 10].map((m, i) => ({ name: 'b' + i, mentions: m }));
  assert.equal(topShare(b, 3), 80);
  assert.equal(topShare([], 3), null);
});

test('분야끼리 비교한 등급: 위 20%는 쏠림 큼', () => {
  const cats = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100].map((v, i) => ({ key: 'c' + i, top3: v }));
  const cut = relativeLevels(cats);
  assert.equal(cut.high, 90);
  assert.equal(cats.filter((c) => c.level.key === 'high').length, 2);
  assert.equal(cats.find((c) => c.top3 === 10).level.key, 'low');
});

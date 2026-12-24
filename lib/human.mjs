// 사람 쪽(네이버 데이터랩) 데이터와 AI 언급을 맞대는 지표.
// 데이터랩 값은 한 요청 안에서만 비교되는 상대값(최대 100)이고, 한 요청에 5그룹까지라서
// 두 쪽 모두 같은 상위 5개 브랜드로만 계산한다.
import { hhi } from './metrics.mjs';

const norm = (xs) => {
  const t = xs.reduce((a, b) => a + b, 0);
  return t ? xs.map((x) => x / t) : xs.map(() => 0);
};

/** AI 증폭 지수 = 상위 5개 안에서의 AI 언급 HHI ÷ 같은 5개의 사람 검색 HHI */
export function amplification(brands) {
  const set = brands.filter((b) => b.search != null).slice(0, 5);
  if (set.length < 2) return null;
  const ai = hhi(set.map((b) => b.mentions));
  const human = hhi(set.map((b) => b.search));
  if (!ai || !human) return null;
  const ratio = Math.round((ai / human) * 100) / 100;
  let label = '사람과 비슷하게 추천';
  if (ratio >= 1.2) label = 'AI가 더 쏠리게 추천';
  else if (ratio <= 0.83) label = 'AI가 더 고르게 추천';
  return { ai, human, ratio, label, n: set.length };
}

/** 괴리 사분면: 브랜드마다 사람 검색 비중(x)과 AI 언급 비중(y) */
export function quadrant(brands) {
  const set = brands.filter((b) => b.search != null).slice(0, 5);
  if (set.length < 2) return [];
  const xs = norm(set.map((b) => b.search));
  const ys = norm(set.map((b) => b.mentions));
  return set.map((b, i) => {
    const x = Math.round(xs[i] * 1000) / 10;
    const y = Math.round(ys[i] * 1000) / 10;
    let zone = 'even';
    if (y >= x * 1.5 && y - x >= 5) zone = 'ai';       // AI가 띄운 쪽
    else if (x >= y * 1.5 && x - y >= 5) zone = 'human'; // AI가 놓친 유행
    return { name: b.name, x, y, zone };
  });
}

/** 주별 변화의 교차상관으로 선후를 판정. 원인이 아니라 '먼저 움직였는지'만 본다. */
export function leadLag(aiSeries, humanSeries, maxLag = 4) {
  const n = Math.min(aiSeries.length, humanSeries.length);
  if (n < 12) return { verdict: 'hold', label: '판단 보류', reason: `자료가 ${n}주뿐이에요(12주부터 판정)` };
  const diff = (s) => s.slice(1).map((v, i) => v - s[i]);
  const a = diff(aiSeries.slice(-n));
  const h = diff(humanSeries.slice(-n));
  const corr = (x, y) => {
    const m = x.length;
    if (m < 6) return 0;
    const mx = x.reduce((p, q) => p + q, 0) / m;
    const my = y.reduce((p, q) => p + q, 0) / m;
    let sxy = 0, sxx = 0, syy = 0;
    for (let i = 0; i < m; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
    return sxx && syy ? sxy / Math.sqrt(sxx * syy) : 0;
  };
  let best = { lag: 0, r: corr(a, h) };
  for (let k = 1; k <= maxLag; k++) {
    const humanFirst = corr(h.slice(0, -k), a.slice(k)); // 사람이 k주 먼저
    const aiFirst = corr(a.slice(0, -k), h.slice(k));    // AI가 k주 먼저
    if (Math.abs(humanFirst) > Math.abs(best.r)) best = { lag: -k, r: humanFirst };
    if (Math.abs(aiFirst) > Math.abs(best.r)) best = { lag: k, r: aiFirst };
  }
  // 자료 길이에 따른 대략의 유의 기준(±2/√m)
  const crit = 2 / Math.sqrt(a.length);
  const r = Math.round(best.r * 100) / 100;
  if (Math.abs(best.r) < crit) return { verdict: 'hold', label: '판단 보류', r, reason: '두 흐름의 관계가 약해요' };
  if (best.lag === 0) return { verdict: 'together', label: '같이 움직임', r, lag: 0 };
  if (best.lag < 0) return { verdict: 'human', label: '사람이 먼저', r, lag: -best.lag };
  return { verdict: 'ai', label: 'AI가 먼저', r, lag: best.lag };
}

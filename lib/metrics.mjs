// 쏠림 지수 계산. 입력은 브랜드별 언급 건수만 쓴다(API는 비율이 아니라 건수를 준다).

/** 허핀달 지수(HHI): 점유율(%) 제곱의 합, 0~10000 */
export function hhi(counts) {
  const total = counts.reduce((a, b) => a + b, 0);
  if (!total) return null;
  return Math.round(counts.reduce((s, c) => s + ((c / total) * 100) ** 2, 0));
}

/** 미국 법무부 기준을 빌린 등급: 2500 이상 높음, 1500~2500 중간, 1500 미만 낮음 */
export function level(h) {
  if (h == null) return { key: 'none', label: '자료 부족' };
  if (h >= 2500) return { key: 'high', label: '쏠림 높음' };
  if (h >= 1500) return { key: 'mid', label: '쏠림 중간' };
  return { key: 'low', label: '고르게 나뉨' };
}

/** 상위 n개 브랜드의 언급 점유율(%) */
export function shares(brands, n = 5) {
  const total = brands.reduce((a, b) => a + b.mentions, 0);
  if (!total) return [];
  return [...brands]
    .sort((a, b) => b.mentions - a.mentions)
    .slice(0, n)
    .map((b) => ({ ...b, share: Math.round((b.mentions / total) * 1000) / 10 }));
}

/** 모델별 1위가 몇 곳에서 같은지: { top, agree, models } */
export function agreement(matrix) {
  // matrix: [{ model, brands: [{ name, mentions }] }]
  const tops = matrix
    .map((m) => [...m.brands].sort((a, b) => b.mentions - a.mentions)[0])
    .filter(Boolean)
    .map((b) => b.name);
  if (!tops.length) return null;
  const tally = {};
  for (const t of tops) tally[t] = (tally[t] || 0) + 1;
  const [top, agree] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
  return { top, agree, models: tops.length, distinctTops: Object.keys(tally).length };
}

/** 상위 n곳이 전체 언급에서 차지하는 비중(%) */
export function topShare(brands, n = 3) {
  const total = brands.reduce((a, b) => a + b.mentions, 0);
  if (!total) return null;
  const top = [...brands].sort((a, b) => b.mentions - a.mentions).slice(0, n).reduce((a, b) => a + b.mentions, 0);
  return Math.round((top / total) * 1000) / 10;
}

/**
 * 분야끼리 비교한 쏠림 등급. AI 답변은 한 번에 여러 브랜드를 언급해서 HHI 절대 기준(2,500)에는 거의 닿지 않는다.
 * 그래서 상위 3곳 비중으로 줄을 세워 위 20%를 '쏠림 큼', 그다음 40%를 '쏠림 중간', 나머지를 '고르게 나뉨'으로 둔다.
 */
export function relativeLevels(cats) {
  const vals = cats.map((c) => c.top3).filter((v) => v != null).sort((a, b) => a - b);
  if (!vals.length) return { high: null, mid: null };
  const q = (p) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))];
  const cut = { high: q(0.8), mid: q(0.4) };
  for (const c of cats) {
    if (c.top3 == null) c.level = { key: 'none', label: '자료 부족' };
    else if (c.top3 >= cut.high) c.level = { key: 'high', label: '쏠림 큼' };
    else if (c.top3 >= cut.mid) c.level = { key: 'mid', label: '쏠림 중간' };
    else c.level = { key: 'low', label: '고르게 나뉨' };
  }
  return cut;
}

/** 한 카테고리의 모든 지표 */
export function summarize(cat) {
  const counts = cat.brands.map((b) => b.mentions);
  const h = hhi(counts);
  return {
    ...cat,
    hhi: h,
    level: level(h),
    top3: topShare(cat.brands, 3),
    top: shares(cat.brands, 5),
    agreement: cat.matrix ? agreement(cat.matrix) : null,
  };
}

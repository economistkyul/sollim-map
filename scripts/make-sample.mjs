// 예시 데이터 만들기. 브랜드 이름과 숫자는 모두 지어낸 것이고 실제 GenRank 데이터가 아니다.
import { writeFileSync } from 'node:fs';

const MODELS = ['ChatGPT', '네이버 AI 브리핑', '네이버 AI탭', 'Claude', 'Gemini', '구글 AI 개요'];
const CATS = [
  ['cafe-bakery', '카페 및 베이커리', [62, 14, 8, 6, 5, 5]],
  ['credit-card', '신용카드', [34, 30, 12, 10, 8, 6]],
  ['restaurant', '식당', [12, 11, 10, 10, 9, 9, 8, 8, 8, 8, 7]],
  ['travel-destination', '여행지 및 관광', [15, 14, 13, 12, 11, 10, 9, 8, 8]],
  ['banking', '은행 및 뱅킹', [28, 22, 18, 14, 10, 8]],
  ['franchise-dining', '외식 프랜차이즈', [41, 20, 15, 12, 7, 5]],
  ['financial-services', '금융 서비스', [22, 20, 16, 14, 12, 9, 7]],
  ['travel-transport', '여행 및 교통', [48, 18, 12, 9, 7, 6]],
];

let seed = 7;
const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);

const categories = CATS.map(([key, name, weights]) => {
  const brands = weights.map((w, i) => ({ name: `예시 브랜드 ${String.fromCharCode(65 + i)}`, mentions: w * 6 }));
  const matrix = MODELS.map((model) => ({
    model,
    brands: brands.map((b) => ({ name: b.name, mentions: Math.max(0, Math.round((b.mentions / 6) * (0.6 + rnd() * 0.8))) })),
  }));
  // 사람 검색 비중(데이터랩 상대값처럼 0~100): 지어낸 값
  brands.forEach((b, i) => { b.search = Math.round(100 * Math.pow(0.78 + rnd() * 0.15, i) * (0.7 + rnd() * 0.6)); });
  // 1위 브랜드의 주별 비중 흐름(16주 또는 6주): 지어낸 값
  const weeks = key === 'restaurant' || key === 'banking' ? 6 : 16;
  const lag = { 'cafe-bakery': -2, 'travel-destination': -1, 'credit-card': 2, 'financial-services': 1, 'franchise-dining': 0, 'travel-transport': 0 }[key] ?? 0;
  const base = Array.from({ length: weeks + 8 }, () => 30 + rnd() * 20);
  const human = base.slice(4, 4 + weeks).map((v) => Math.round(v));
  const ai = base.slice(4 + lag, 4 + lag + weeks).map((v) => Math.round(v * 0.9 + 3 + (rnd() - 0.5) * 6));
  const series = { human, ai };
  // AI가 답변에서 인용한 출처(종류별 건수)와 지난주 쏠림 지수: 지어낸 값
  const citations = ['블로그·카페', '뉴스', '공식 사이트', '리뷰·비교 사이트', '위키·백과']
    .map((name) => ({ name, count: Math.round(20 + rnd() * 120) }))
    .sort((a, b) => b.count - a.count);
  const prevShift = Math.round((rnd() - 0.5) * 1400);
  // 질문별 결과: 지어낸 질문과 AI별 언급(상위 3곳)
  const qs = [`${name} 추천해 줘`, `가성비 좋은 ${name} 어디야?`, `처음 이용할 때 괜찮은 ${name} 알려 줘`];
  const questions = qs.map((text, qi) => ({
    slug: `${key}-sample-${qi + 1}`,
    text,
    models: MODELS.map((model) => ({
      model,
      brands: [...brands].map((b) => ({ name: b.name, mentions: Math.round(b.mentions * (0.4 + rnd())) })).sort((a, b) => b.mentions - a.mentions).slice(0, 3).map((b) => b.name),
    })),
  }));
  return { key, name, questionCount: 8 + Math.round(rnd() * 20), brands, matrix, series, citations, prevShift, questions };
});

writeFileSync(new URL('../fixtures/sample.json', import.meta.url), JSON.stringify({
  sample: true,
  note: '예시 데이터: 브랜드와 숫자는 지어낸 것이며 실제 GenRank 데이터가 아닙니다.',
  week: '2026-12-20',
  weekLabel: '2026-52주',
  models: MODELS,
  categories,
}, null, 2));
console.log('fixtures/sample.json 작성');

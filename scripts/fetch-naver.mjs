// 네이버 데이터랩 검색어 트렌드로 '사람의 관심'을 붙인다.
// 분야마다 AI 언급 상위 5개 브랜드를 한 요청에 묶어(데이터랩 값은 한 요청 안에서만 비교됨) 지난 16주를 주 단위로 받는다.
//  - brands[].search: 마지막 4주 평균(상대값)
//  - series.human: 1위 브랜드가 5개 합계에서 차지하는 주별 비중(%)
// 키: NAVER_CLIENT_ID, NAVER_CLIENT_SECRET (NAVER API HUB의 Client ID·Client Secret).
// 기본은 NAVER API HUB 검색어 트렌드 주소. 예전 개발자센터 키라면 NAVER_DATALAB_URL=https://openapi.naver.com/v1/datalab/search 로 바꾼다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const URL_ = process.env.NAVER_DATALAB_URL || 'https://naverapihub.apigw.ntruss.com/search-trend/v1/search';
const LEGACY = URL_.includes('openapi.naver.com');
const ID = process.env.NAVER_CLIENT_ID;
const SECRET = process.env.NAVER_CLIENT_SECRET;
const FILE = new URL('../data/latest.json', import.meta.url);

if (!ID || !SECRET) { console.log('네이버 키가 없어 사람 쪽 자료는 건너뛰어요.'); process.exit(0); }
if (!existsSync(FILE)) { console.log('data/latest.json이 없어요. 먼저 npm run fetch를 실행하세요.'); process.exit(0); }

const data = JSON.parse(readFileSync(FILE, 'utf8'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ymd = (d) => d.toISOString().slice(0, 10);
const end = new Date();
const start = new Date(end.getTime() - 16 * 7 * 86400000);

async function trend(names) {
  const body = {
    startDate: ymd(start), endDate: ymd(end), timeUnit: 'week',
    keywordGroups: names.map((n) => ({ groupName: n, keywords: [n] })),
  };
  const res = await fetch(URL_, {
    method: 'POST',
    headers: LEGACY
      ? { 'Content-Type': 'application/json', 'X-Naver-Client-Id': ID, 'X-Naver-Client-Secret': SECRET }
      : { 'Content-Type': 'application/json', 'X-NCP-APIGW-API-KEY-ID': ID, 'X-NCP-APIGW-API-KEY': SECRET },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`데이터랩 ${res.status}`);
  const j = await res.json();
  return j.results.map((r) => ({ name: r.title, points: r.data.map((d) => d.ratio) }));
}

let ok = 0;
for (const c of data.categories) {
  const top5 = [...c.brands].sort((a, b) => b.mentions - a.mentions).slice(0, 5);
  if (top5.length < 2) continue;
  try {
    const res = await trend(top5.map((b) => b.name));
    for (const b of top5) {
      const r = res.find((x) => x.name === b.name);
      const last4 = r ? r.points.slice(-4) : [];
      b.search = last4.length ? Math.round((last4.reduce((s, v) => s + v, 0) / last4.length) * 10) / 10 : null;
    }
    const len = Math.min(...res.map((r) => r.points.length));
    const topName = top5[0].name;
    const human = [];
    for (let i = 0; i < len; i++) {
      const total = res.reduce((s, r) => s + (r.points[i] || 0), 0);
      const me = res.find((r) => r.name === topName)?.points[i] || 0;
      human.push(total ? Math.round((me / total) * 1000) / 10 : 0);
    }
    c.series = { ...(c.series || {}), human };
    ok++;
    await sleep(300);
  } catch (e) {
    console.warn(`건너뜀: ${c.name} (${e.message})`);
  }
}
data.humanFetchedAt = new Date().toISOString();
writeFileSync(FILE, JSON.stringify(data, null, 1));
console.log(`사람 쪽 자료: 분야 ${ok}개`);

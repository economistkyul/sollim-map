// 분야마다 공개된 질문 3개와 AI별 답변 속 브랜드(상위 3)를 받아 data/latest.json에 붙인다. 응답 구조는 /api/v2/docs.md 기준.
// /questions/results 묶음 호출은 돌려받은 질문 수만큼 할당량을 쓴다. 그래서 쏠림이 큰 분야부터 QUESTION_CATS개만 받는다.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const BASE = 'https://www.genrank.com/api/v2';
const KEY = process.env.GENRANK_API_KEY;
const BUDGET = Number(process.env.CALL_BUDGET || 900);
const LIMIT_CATS = Number(process.env.QUESTION_CATS || 150);
const PER_CAT = 3;
const FILE = new URL('../data/latest.json', import.meta.url);
if (!KEY) { console.log('GENRANK_API_KEY가 없어 질문 자료는 건너뛰어요.'); process.exit(0); }
if (!existsSync(FILE)) { console.log('data/latest.json이 없어요. 먼저 npm run fetch를 실행하세요.'); process.exit(0); }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let used = 0;
async function get(path, params = {}) {
  const url = new URL(BASE + path);
  url.searchParams.set('language', 'ko');
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));
  await sleep(Number(process.env.GAP_MS ?? 2200));
  const res = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` } });
  if (!res.ok) throw Object.assign(new Error(`${path} ${res.status}`), { status: res.status });
  return res.json();
}

const data = JSON.parse(readFileSync(FILE, 'utf8'));
const hhi = (c) => { const t = c.brands.reduce((s, b) => s + b.mentions, 0); return t ? c.brands.reduce((s, b) => s + ((b.mentions / t) * 100) ** 2, 0) : 0; };
const order = [...data.categories].sort((a, b) => hhi(b) - hhi(a)).slice(0, LIMIT_CATS);
let ok = 0;
for (const c of order) {
  if (c.questionsWeek === data.week && (c.questions || []).length) continue;
  if (used + 1 + PER_CAT > BUDGET) { console.log('오늘 예산을 다 써서 여기서 멈춰요'); break; }
  try {
    const list = (await get(`/categories/${encodeURIComponent(c.key)}/questions`, { limit: 50 })).questions || [];
    used++;
    const qs = list.filter((q) => q.status === 'active' && q.gate?.published !== false).slice(0, PER_CAT);
    if (!qs.length) continue;
    const res = await get('/questions/results', { slugs: qs.map((q) => q.slug).join(',') });
    used += (res.results || []).length;
    c.questions = (res.results || []).map((r) => {
      const names = Object.fromEntries((r.models || []).map((m) => [m.model_id, m.name]));
      return {
        slug: r.question.slug,
        text: r.question.text,
        week: r.week_start,
        models: (r.responses || []).filter((x) => x.status === 'ok').map((x) => ({
          model: names[x.model_id] || x.model_id,
          brands: [...(x.entities || [])].filter((e) => e.role === 'answer' || !e.role).sort((a, b) => (a.rank ?? 99) - (b.rank ?? 99)).slice(0, 3).map((e) => e.name),
        })).filter((m) => m.brands.length),
      };
    }).filter((q) => q.models.length);
    c.questionsWeek = data.week;
    ok++;
  } catch (e) {
    if (e.status === 429) { console.log('호출 한도에 걸려 여기서 멈춰요. 다음 실행에서 이어 받아요.'); break; }
    console.warn(`건너뜀: ${c.name} (${e.message})`);
  }
}
writeFileSync(FILE, JSON.stringify(data, null, 1));
console.log(`질문 자료: 분야 ${ok}개, 할당량 약 ${used}회`);

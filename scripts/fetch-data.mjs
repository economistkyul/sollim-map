// GenRank.com API v2에서 분야별 자료를 받아 data/latest.json에 저장한다. 응답 구조는 /api/v2/docs.md 기준.
// 키는 환경변수 GENRANK_API_KEY로만 받는다. 저장소나 화면에 키를 넣지 않는다.
//  - 언급 수: /categories/{key}/matrix (최근 4주 창, AI별 cells[].mentions, total.mentions)
//  - 측정 주: /categories/{key}/rankings 의 week_start (첫 분야에서 한 번)
//  - 주별 흐름: /categories/{key}/history 의 points[].score (점수 기준)
//  - 인용 출처: /categories/{key}/citations 의 types[], domains[]
// 하루 1,000회 한도 안에서 나눠 받도록, 이번 주 자료를 이미 받은 분야는 건너뛴다(월·화·수).
import { writeFileSync, existsSync, readFileSync } from 'node:fs';

const BASE = 'https://www.genrank.com/api/v2';
const KEY = process.env.GENRANK_API_KEY;
const LANG = 'ko';
const MAX = Number(process.env.MAX_CATEGORIES || 600);
const BUDGET = Number(process.env.CALL_BUDGET || 900);
const GAP_MS = Number(process.env.GAP_MS ?? 2200); // 분당 30회 한도 아래로
const OUT = new URL('../data/latest.json', import.meta.url);

if (!KEY) {
  console.log('GENRANK_API_KEY가 없어요. 예시 데이터(fixtures/sample.json)로 빌드됩니다.');
  process.exit(0);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let calls = 0;

async function get(path, params = {}) {
  const url = new URL(BASE + path);
  url.searchParams.set('language', LANG);
  for (const [k, v] of Object.entries(params)) if (v != null) url.searchParams.set(k, String(v));
  for (let attempt = 0; attempt < 4; attempt++) {
    await sleep(GAP_MS);
    calls++;
    const res = await fetch(url, { headers: { Authorization: `Bearer ${KEY}` } });
    if (res.status === 429) {
      const body = await res.json().catch(() => ({}));
      if (body.code === 'QUOTA_EXCEEDED') throw Object.assign(new Error('오늘 호출 한도를 다 썼어요'), { quota: true });
      const wait = (body.retry_after_seconds || 60) * 1000;
      console.warn(`한도에 걸려 ${wait / 1000}초 기다려요 (${path})`);
      await sleep(wait);
      continue;
    }
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(`${path} ${res.status} ${body.code || ''}`);
    }
    return res.json();
  }
  throw new Error(`${path}: 여러 번 다시 해도 한도에 걸렸어요`);
}

const hhiOf = (xs) => {
  const t = xs.reduce((s, v) => s + v, 0);
  return t ? Math.round(xs.reduce((s, v) => s + ((v / t) * 100) ** 2, 0)) : null;
};

// matrix → 브랜드별 4주 언급 수, AI별 언급 수
function fromMatrix(m) {
  const models = (m.surfaces || []).map((s) => s.name || s.model_id);
  const ids = (m.surfaces || []).map((s) => s.model_id);
  const rows = (m.rows || []).filter((r) => !r.pinned);
  const brands = rows.map((r) => ({ id: r.id, slug: r.slug, name: r.name, mentions: r.total?.mentions ?? 0, trials: r.total?.trials ?? null })).filter((b) => b.mentions > 0);
  const matrix = ids.map((mid, i) => ({
    model: models[i],
    brands: rows.map((r) => { const cell = (r.cells || []).find((c) => c.model_id === mid); return { name: r.name, mentions: cell?.mentions ?? 0, trials: cell?.trials ?? null }; }),
  }));
  return { brands, matrix, window: m.window || null };
}

// history → 주별 점수 기준 1위 비중과 점수 기준 쏠림(이번 주·지난주)
function fromHistory(h, topId) {
  const weeks = (h.weeks || []).map((w) => w.week_start).sort();
  const byWeek = weeks.map((w) => (h.points || []).filter((p) => p.week_start === w));
  const share = byWeek.map((pts) => {
    const t = pts.reduce((s, p) => s + (p.score || 0), 0);
    const me = pts.find((p) => p.entity_id === topId);
    return t ? Math.round(((me?.score || 0) / t) * 1000) / 10 : null;
  }).filter((v) => v != null);
  const scoreHhi = byWeek.map((pts) => hhiOf(pts.map((p) => p.score || 0)));
  return { weeks, ai: share, scoreHhiNow: scoreHhi.at(-1) ?? null, scoreHhiPrev: scoreHhi.at(-2) ?? null };
}

const TYPE_KO = { portal: '포털', social: 'SNS', community: '커뮤니티·카페', directory: '지도·업체 목록', shopping: '쇼핑', media: '언론', reference: '위키·백과', public: '공공기관', other: '기타' };
function fromCitations(c) {
  const types = (c.types || []).map((t) => ({ name: TYPE_KO[t.type] || t.type, count: (t.by_model || []).reduce((s, b) => s + (b.responses || 0), 0) }))
    .filter((t) => t.count > 0).sort((a, b) => b.count - a.count);
  const domains = (c.domains || []).slice(0, 5).map((d) => ({ name: d.domain, type: TYPE_KO[d.type] || d.type, count: d.responses || 0 }));
  return { citations: types, domains, citationsWeek: c.week_start || null };
}

async function main() {
  const prev = existsSync(OUT) ? JSON.parse(readFileSync(OUT, 'utf8')) : null;
  const all = (await get('/categories', { limit: 1000 })).categories || [];
  // 하위 분류가 있는 상위 분야는 빼고, 브랜드가 셋 이상인 가장 아래 분야만 쓴다
  const parents = new Set(all.map((c) => c.parent_key).filter(Boolean));
  // 업종 분야만 받는다(서비스·장소·제품·소프트웨어). 인물·종교·정치·작품 분야는 앱 목적과 맞지 않고 호출 한도도 아낀다.
  const SCOPE = ['services', 'places', 'products', 'software'];
  const cats = all.filter((c) => !parents.has(c.key) && (c.brands ?? 3) >= 3 && SCOPE.includes(c.key.split('-')[0]))
    .map((c) => ({ key: c.key, name: c.name_ko || c.name_en, questionCount: c.questions ?? null }))
    .slice(0, MAX);

  const first = cats[0] ? await get(`/categories/${encodeURIComponent(cats[0].key)}/rankings`, { limit: 1 }) : {};
  const week = first.week_start || null;
  const models = ((await get('/models')).models || []).map((m) => m.name || m.model_id);

  const categories = [];
  let stoppedEarly = false;
  for (const c of cats) {
    const old = prev && prev.week === week ? (prev.categories || []).find((x) => x.key === c.key) : null;
    if (old) { categories.push(old); continue; }
    if (calls + 3 > BUDGET) { stoppedEarly = true; break; }
    try {
      const m = fromMatrix(await get(`/categories/${encodeURIComponent(c.key)}/matrix`, { limit: 30 }));
      if (m.brands.length < 2) continue;
      const top = [...m.brands].sort((a, b) => b.mentions - a.mentions)[0];
      const h = fromHistory(await get(`/categories/${encodeURIComponent(c.key)}/history`, { weeks: 16, top: 10 }), top.id);
      const ct = fromCitations(await get(`/categories/${encodeURIComponent(c.key)}/citations`, { limit: 10, urls: 0 }));
      const keep = (prev?.categories || []).find((x) => x.key === c.key);
      categories.push({
        ...c, brands: m.brands, matrix: m.matrix, window: m.window,
        ...ct,
        scoreHhiNow: h.scoreHhiNow, scoreHhiPrev: h.scoreHhiPrev,
        series: { ai: h.ai, human: keep?.series?.human || [], top: top.name, weeks: h.weeks },
        questions: keep?.questions, questionsWeek: keep?.questionsWeek,
      });
      console.log(`${categories.length}/${cats.length} ${c.name}`);
    } catch (e) {
      if (e.quota) { stoppedEarly = true; break; }
      console.warn(`건너뜀: ${c.name} (${e.message})`);
    }
  }

  writeFileSync(OUT, JSON.stringify({
    sample: false, week, weekLabel: week ? weekLabel(week) : null, models, categories,
    fetchedAt: new Date().toISOString(), complete: !stoppedEarly, totalCategories: cats.length,
  }, null, 1));
  console.log(`저장: 분야 ${categories.length}/${cats.length}개, 호출 ${calls}회${stoppedEarly ? ' (한도 때문에 일부만, 다음 실행에서 이어서)' : ''}`);
}

function weekLabel(sunday) {
  const d = new Date(sunday + 'T00:00:00+09:00');
  const jan1 = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const n = Math.ceil(((d - jan1) / 86400000 + jan1.getUTCDay() + 1) / 7);
  return `${d.getUTCFullYear()}-${n}주`;
}

main().catch((e) => { console.error(e.message); process.exit(1); });

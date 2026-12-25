// data/latest.json(없으면 fixtures/sample.json)으로 dist/에 정적 사이트를 만든다.
import { readFileSync, writeFileSync, mkdirSync, existsSync, rmSync, copyFileSync } from 'node:fs';
import { summarize, relativeLevels } from '../lib/metrics.mjs';
import { amplification, quadrant, leadLag } from '../lib/human.mjs';

const root = new URL('../', import.meta.url);
const SITE = (process.env.SITE_URL || 'https://sollim-map.vercel.app').replace(/\/$/, '');
const SOURCE = 'https://www.genrank.com/ko-kr';

const live = new URL('data/latest.json', root);
const raw = JSON.parse(readFileSync(existsSync(live) ? live : new URL('fixtures/sample.json', root), 'utf8'));
// GenRank 원본 페이지: 분야 /c/{key}, 브랜드 /e/{slug}. 예시 데이터는 키가 지어낸 것이라 첫 화면으로 보낸다.
const sourceUrl = (cat) => (raw.sample ? SOURCE : `${SOURCE}/c/${encodeURIComponent(cat.key)}`);
const qSource = (q) => (raw.sample ? SOURCE : `${SOURCE}/q/${encodeURIComponent(q.slug)}`);
const qPath = (q) => (/^[a-z0-9-]+$/i.test(q.slug || '') ? q.slug.toLowerCase() : hashName(q.text || ''));
const brandSource = (b) => (raw.sample || !b.slug ? SOURCE : `${SOURCE}/e/${encodeURIComponent(b.slug)}`);
// 자료가 8일보다 오래되면(이번 주 갱신 실패) 알린다
const stale = raw.fetchedAt && Date.now() - Date.parse(raw.fetchedAt) > 8 * 86400000;
const slugify = (name) => encodeURIComponent(name.trim().replace(/\s+/g, '-').toLowerCase());
// 브랜드 주소: GenRank slug가 있으면 그것, 없으면 이름으로 만든 짧은 고정 코드(영문·숫자)
const hashName = (t) => { let h = 2166136261; for (const ch of t) { h ^= ch.codePointAt(0); h = Math.imul(h, 16777619) >>> 0; } return 'n' + h.toString(36); };
const brandPath = (b) => (b.slug && /^[a-z0-9-]+$/i.test(b.slug) ? b.slug.toLowerCase() : hashName(b.name.trim()));
// 업종 분야만(서비스·장소·제품·소프트웨어). 인물·종교·정치·작품 분야는 이 앱의 목적(가게·브랜드 알리기)과 맞지 않아 뺀다.
const SCOPE = ['services', 'places', 'products', 'software'];
const inScope = (c) => raw.sample || SCOPE.includes(String(c.key).split('-')[0]);
const cats = raw.categories.filter(inScope).map(summarize).map((c) => ({
  ...c,
  prevHhi: raw.previous?.hhi?.[c.key] ?? c.prevHhi ?? null,
  amp: amplification([...c.brands].sort((a, b) => b.mentions - a.mentions)),
  quad: quadrant([...c.brands].sort((a, b) => b.mentions - a.mentions)),
  lead: c.series ? leadLag(c.series.ai, c.series.human) : { verdict: 'hold', label: '판단 보류', reason: '사람 쪽 자료가 아직 없어요' },
}));

const cut = relativeLevels(cats);
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const fmt = (n) => (n == null ? '-' : n.toLocaleString('ko-KR'));
const week = raw.weekLabel || raw.week || '';

for (const c of cats) if (c.prevShift == null && c.scoreHhiNow != null && c.scoreHhiPrev != null) c.prevShift = c.scoreHhiNow - c.scoreHhiPrev;
for (const c of cats) if (c.prevHhi == null && c.prevShift != null && c.hhi != null) c.prevHhi = Math.max(0, c.hhi - c.prevShift);
// GenRank의 'other' 유형은 대개 업체·기관의 자체 사이트라 이름을 풀어 쓴다
const CITE_LABEL = { 기타: '업체·전문 사이트 등' };
const citeShares = (c) => {
  const t = (c.citations || []).reduce((s, x) => s + x.count, 0);
  return t ? c.citations.slice(0, 5).map((x) => ({ ...x, name: CITE_LABEL[x.name] || x.name, share: Math.round((x.count / t) * 1000) / 10 })) : [];
};
// AI 이름은 한국어로 보여 준다(모델 버전은 GenRank 원본 링크에서 확인)
const MODEL_KO = (n) => (/naver ai briefing/i.test(n) ? '네이버 AI 브리핑' : /naver ai tab/i.test(n) ? '네이버 AI탭' : /ai overviews/i.test(n) ? '구글 AI 개요' : /^gpt|chatgpt/i.test(n) ? 'ChatGPT' : /claude/i.test(n) ? 'Claude' : /gemini/i.test(n) ? 'Gemini' : n);

// 브랜드별 등장 분야 모음(브랜드 페이지·브랜드 찾기용)
const brandMap = new Map();
for (const c of cats) {
  c.top.forEach((b, i) => {
    const q = c.quad.find((x) => x.name === b.name);
    const e = brandMap.get(b.name) || { name: b.name, slug: b.slug, path: brandPath(b), seen: [] };
    e.seen.push({ key: c.key, cat: c.name, rank: i + 1, share: b.share, zone: q?.zone || null, x: q?.x ?? null, y: q?.y ?? null });
    brandMap.set(b.name, e);
  });
}
const brands = [...brandMap.values()].sort((a, b) => b.seen.length - a.seen.length || a.name.localeCompare(b.name, 'ko'));

const dist = new URL('dist/', root);
rmSync(dist, { recursive: true, force: true });
mkdirSync(new URL('c/', dist), { recursive: true });
mkdirSync(new URL('b/', dist), { recursive: true });
mkdirSync(new URL('q/', dist), { recursive: true });
mkdirSync(new URL('api/c/', dist), { recursive: true });
copyFileSync(new URL('src/style.css', root), new URL('style.css', dist));
copyFileSync(new URL('src/app.js', root), new URL('app.js', dist));
if (existsSync(new URL('src/og.png', root))) copyFileSync(new URL('src/og.png', root), new URL('og.png', dist));

function page({ title, desc, path, body, depth = 0, source = SOURCE }) {
  const up = depth ? '../'.repeat(depth) : './';
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
${process.env.PREVIEW ? '<meta name="claude:search" content="쏠림지도 미리보기. 업종마다 AI 6곳의 추천이 몇 브랜드에 몰렸는지와 사람 검색과의 차이를 예시 숫자로 보여 주는 휴대폰 중심 웹사이트예요. 분야를 찾고 분야별 쏠림 지수, 괴리 사분면, 선후 판정을 볼 수 있어요.">' : ''}
<meta name="description" content="${esc(desc)}">
<link rel="canonical" href="${SITE}${path}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(desc)}">
<meta property="og:url" content="${SITE}${path}">
<meta property="og:image" content="${SITE}/og.png">
<meta name="twitter:card" content="summary_large_image">
<link rel="preconnect" href="https://fonts.googleapis.com">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700;900&display=swap">
<link rel="stylesheet" href="${up}style.css">
</head>
<body>
<div class="wrap">
<header class="top"><a class="logo" href="${up}index.html">쏠림지도</a><span class="chip">${esc(week)} 측정</span></header>
${raw.sample ? '<p class="sample" role="note">지금 보이는 브랜드와 숫자는 예시예요. 실제 GenRank 데이터가 아니에요.</p>' : ''}
${stale ? `<p class="sample" role="status">이번 주 자료를 아직 받지 못해 ${esc(week)} 측정 자료를 보여 드려요.</p>` : ''}
${body}
<footer class="foot"><a href="${up}method.html">계산 방법과 한계</a> · Source: <a href="${source}" rel="noopener">GenRank.com</a> · 사람 검색: 네이버 데이터랩 · ${esc(week)} 측정<br>쏠림 지수·증폭 지수 같은 숫자는 쏠림지도가 GenRank 데이터로 따로 계산한 값이며, GenRank의 공식 결과가 아니에요. 쏠림지도는 GenRank와 제휴하거나 보증받은 서비스가 아니에요.<br>AI가 답변에서 자주 언급한 순서이며, 품질이나 판매 순위가 아니에요.</footer>
</div>
<script src="${up}app.js" defer></script>
</body>
</html>`;
}

const bar = (top) => `<div class="bar" aria-hidden="true">${top.map((b, i) => `<span class="s${Math.min(i, 3)}" style="width:${b.share}%"></span>`).join('')}</div>`;
const pill = (lv) => `<span class="pill ${lv.key}">${esc(lv.label)}</span>`;
// 지난주 변화: GenRank 주별 점수로 계산한 쏠림의 변화폭(언급 수 기준 쏠림과 단위가 달라 숫자는 변화폭만 보여 준다)
const MOVE = 30;
const shift = (c) => (c.prevShift != null ? c.prevShift : c.prevHhi != null && c.hhi != null ? c.hhi - c.prevHhi : null);
const trend = (c) => {
  const d = shift(c);
  if (d == null) return '';
  if (Math.abs(d) < MOVE) return '<span class="trend">지난주와 거의 같아요</span>';
  return `<span class="trend">${d > 0 ? '지난주보다 더 쏠렸어요' : '지난주보다 고르게 나뉘었어요'}</span>`;
};

function card(c, depth = 0) {
  const up = depth ? '../'.repeat(depth) : './';
  const t = c.top[0];
  const ag = c.agreement;
  return `<a class="card" href="${up}c/${encodeURIComponent(c.key)}.html" data-name="${esc(c.name)}">
  <div class="row"><strong>${esc(c.name)}</strong>${pill(c.level)}</div>
  ${bar(c.top)}
  <p>1위 ${esc(t?.name)}가 AI 답변 속 언급의 ${t?.share ?? '-'}%를 차지해요.${ag ? ` AI ${ag.models}곳 중 ${ag.agree}곳이 같은 곳을 1위로 꼽았어요.` : ''}</p>
</a>`;
}


const zoneLabel = { ai: 'AI가 띄운 쪽', human: 'AI가 놓친 유행', even: '비슷함' };
function quadSvg(q) {
  if (!q.length) return '<p class="lead">사람 검색 자료가 아직 없어요.</p>';
  const max = Math.max(10, ...q.map((p) => Math.max(p.x, p.y)));
  const S = 300, P = 36, W = S - P * 2;
  const px = (v) => P + (v / max) * W, py = (v) => S - P - (v / max) * W;
  const dots = q.map((p, i) => `<g><circle cx="${px(p.x).toFixed(1)}" cy="${py(p.y).toFixed(1)}" r="9" class="dot ${p.zone}"/><text x="${px(p.x).toFixed(1)}" y="${(py(p.y) + 4).toFixed(1)}" text-anchor="middle" class="dotlabel">${String.fromCharCode(65 + i)}</text></g>`).join('');
  const desc = q.map((p) => `${p.name}: 사람 검색 ${p.x}%, AI 언급 ${p.y}% (${zoneLabel[p.zone]})`).join('; ');
  return `<figure class="quad"><svg viewBox="0 0 ${S} ${S}" role="img" aria-label="${esc('괴리 사분면. ' + desc)}">
<line x1="${P}" y1="${S - P}" x2="${S - P}" y2="${S - P}" class="axis"/><line x1="${P}" y1="${P}" x2="${P}" y2="${S - P}" class="axis"/>
<line x1="${P}" y1="${S - P}" x2="${S - P}" y2="${P}" class="diag"/>
<text x="${S - P}" y="${S - 10}" text-anchor="end" class="axlabel">사람 검색 비중 →</text>
<text x="12" y="${P - 12}" class="axlabel">↑ AI 언급 비중</text>
<text x="${P + 8}" y="${P + 14}" class="zone">AI가 띄운 쪽</text>
<text x="${S - P - 8}" y="${S - P - 10}" text-anchor="end" class="zone">AI가 놓친 유행</text>
${dots}</svg>
<figcaption>대각선 위는 사람이 찾는 것보다 AI가 더 자주 권하는 브랜드, 아래는 사람은 많이 찾는데 AI가 덜 권하는 브랜드예요.</figcaption></figure>
<ol class="brands">${q.map((p, i) => `<li><span>${String.fromCharCode(65 + i)}. ${esc(p.name)}</span><span>사람 ${p.x}% · AI ${p.y}% · ${zoneLabel[p.zone]}</span></li>`).join('')}</ol>`;
}
const leadText = (l) => {
  if (l.verdict === 'human') return `사람 검색이 AI 언급보다 약 ${l.lag}주 먼저 움직였어요.`;
  if (l.verdict === 'ai') return `AI 언급이 사람 검색보다 약 ${l.lag}주 먼저 움직였어요.`;
  if (l.verdict === 'together') return '두 흐름이 같은 주에 함께 움직였어요.';
  return l.reason || '아직 판단하기 어려워요.';
};
const leadPill = (l) => `<span class="pill lead-${l.verdict}">${esc(l.label)}</span>`;

// ---------- 첫 화면 ----------
const byHhi = [...cats].filter((c) => c.top3 != null).sort((a, b) => b.top3 - a.top3);
const split = [...cats].filter((c) => c.agreement).sort((a, b) => b.agreement.distinctTops - a.agreement.distinctTops || a.top3 - b.top3);

const ampList = [...cats].filter((c) => c.amp).sort((a, b) => b.amp.ratio - a.amp.ratio);
const findings = (() => {
  const out = [];
  const a = ampList[0];
  if (a && a.amp.ratio >= 1.2) {
    const q = a.quad[0];
    out.push(`<strong>${esc(a.name)}</strong>에서는 AI가 사람의 관심보다 ${a.amp.ratio}배 몰아서 권했어요. 1위 ${esc(q?.name)}는 사람 검색 비중이 ${q?.x}%인데 AI 언급 비중은 ${q?.y}%예요.`);
  }
  const n = cats.filter((c) => c.amp).length, up = cats.filter((c) => c.amp && c.amp.ratio >= 1.2).length;
  if (n) out.push(`사람 검색 자료가 있는 분야 ${n}개 중 <strong>${up}개</strong>에서 AI가 사람보다 더 몰아서 추천했어요.`);
  const t = byHhi[0];
  if (t) out.push(`<strong>${esc(t.name)}</strong>에서는 상위 3곳(${t.top.slice(0, 3).map((b) => esc(b.name)).join(', ')})이 AI 답변 속 언급의 <strong>${t.top3}%</strong>를 차지했어요. 분야 ${cats.length}개 중 가장 많이 몰렸어요.`);
  const lo = byHhi[byHhi.length - 1];
  if (lo && lo !== t) out.push(`가장 고르게 나뉜 곳은 <strong>${esc(lo.name)}</strong>예요. 상위 3곳 비중이 ${lo.top3}%라, 새 브랜드도 AI 답변에 오를 틈이 넓어요.`);
  const sp = split[0];
  if (sp && sp.agreement.distinctTops >= 3) out.push(`<strong>${esc(sp.name)}</strong>에서는 AI 6곳의 1위가 ${sp.agreement.distinctTops}곳으로 갈렸어요. 어떤 AI를 쓰느냐에 따라 먼저 권하는 곳이 달라요.`);
  return out.slice(0, 4);
})();
const hero = ampList[0] && ampList[0].quad[0];
const moved = cats.filter((c) => shift(c) != null && Math.abs(shift(c)) >= MOVE * 2).sort((a, b) => Math.abs(shift(b)) - Math.abs(shift(a))).slice(0, 3);
const leadWeeks = Math.max(0, ...cats.map((c) => (c.series ? Math.min(c.series.ai.length, c.series.human.length) : 0)));
const home = page({
  title: `쏠림지도: AI는 사람보다 더 몰아서 추천할까 (${week})`,
  desc: `가게나 브랜드를 알리는 분이 이번 주 우리 업종을 확인하는 곳. AI 6곳이 누구를 권하는지, 사람들이 찾는 것보다 얼마나 몰아서 권하는지 ${cats.length}개 분야로 보여 드려요.`,
  path: '/',
  body: `<section class="hero">
<h1>AI는 사람보다 더<br>몰아서 추천할까요?</h1>
<p>가게나 브랜드를 알리는 분이 이번 주 우리 업종을 확인하는 곳이에요. ChatGPT, Claude, Gemini, 네이버 등 AI 6곳이 누구를 권하는지, 그리고 사람들이 찾는 것보다 얼마나 몰아서 권하는지 보여 드려요.</p>
${hero ? `<figure class="vs" aria-label="${esc(`${ampList[0].name} 1위 ${hero.name}: 사람 검색 비중 ${hero.x}%, AI 언급 비중 ${hero.y}%`)}"><figcaption>${esc(ampList[0].name)} 1위 ${esc(hero.name)}의 비중</figcaption>
<div class="vsrow"><span>사람 검색</span><div class="vsbar"><i style="width:${hero.x}%"></i></div><b>${hero.x}%</b></div>
<div class="vsrow ai"><span>AI 언급</span><div class="vsbar"><i style="width:${hero.y}%"></i></div><b>${hero.y}%</b></div></figure>` : byHhi[0] ? `<figure class="vs" aria-label="${esc(`${byHhi[0].name} 상위 3곳 비중 ${byHhi[0].top3}%`)}"><figcaption>${esc(byHhi[0].name)}: AI 답변 속 언급 비중</figcaption>
${byHhi[0].top.slice(0, 3).map((b) => `<div class="vsrow ai"><span>${esc(b.name)}</span><div class="vsbar"><i style="width:${Math.min(100, b.share * 2)}%"></i></div><b>${b.share}%</b></div>`).join('')}</figure>` : ''}
</section>
${findings.length ? `<section class="finds"><h2>이번 주 발견 <small class="tag">${esc(week)}</small></h2><ol>${findings.map((f) => `<li>${f}</li>`).join('')}</ol></section>` : ''}
<form class="search" role="search" onsubmit="return false">
<label for="q">우리 업종 찾기</label>
<div class="field"><input id="q" type="search" placeholder="예: 카페, 신용카드, 여행지" autocomplete="off"><button type="button" id="go">보기</button></div>
<p id="empty" class="empty" hidden>찾는 분야가 없어요. 다른 낱말로 찾아보세요.</p>
</form>
<p id="last" class="lastseen" hidden></p>
<form class="search" role="search" onsubmit="return false">
<label for="bq">내 브랜드 찾기</label>
<div class="field"><input id="bq" type="search" placeholder="브랜드 이름" autocomplete="off"></div>
<ul id="bres" class="bres" aria-live="polite">${brands.map((b) => `<li hidden><a href="./b/${b.path}.html" data-name="${esc(b.name)}">${esc(b.name)}<small>${b.seen.length}개 분야에서 언급</small></a></li>`).join('')}</ul>
<p id="bempty" class="empty" hidden>이번 주 상위 5위 안에 든 브랜드 중에는 없어요.</p>
</form>
${ampList.length ? `<section><h2>AI가 사람보다 더 몰아서 추천한 분야</h2><div class="list">${ampList.slice(0, 3).map((c) => `<a class="item" href="./c/${encodeURIComponent(c.key)}.html"><span><strong>${esc(c.name)}</strong><small>AI 증폭 지수 ${c.amp.ratio} · ${esc(c.amp.label)}</small></span><span class="pill ${c.amp.ratio >= 1.2 ? 'high' : c.amp.ratio <= 0.83 ? 'low' : 'mid'}">${c.amp.ratio}배</span></a>`).join('')}</div>
<p class="lead">AI 증폭 지수는 같은 상위 5개 브랜드에서 AI 언급의 쏠림을 사람 검색의 쏠림으로 나눈 값이에요. 1보다 크면 AI가 사람의 관심보다 더 몇 곳에 몰아서 권해요.</p></section>` : ''}
<section><h2>AI끼리 1위가 갈린 분야</h2><div class="list">${split.slice(0, 3).map((c) => `<a class="item" href="./c/${encodeURIComponent(c.key)}.html"><span><strong>${esc(c.name)}</strong><small>AI ${c.agreement.models}곳의 1위가 ${c.agreement.distinctTops}곳으로 갈렸어요</small></span><span class="pill split">경쟁 중</span></a>`).join('')}</div>
<p class="lead">어떤 AI를 쓰느냐에 따라 먼저 권하는 곳이 달라지는 분야예요.</p></section>
<section><h2>이번 주 쏠림이 큰 분야</h2><div class="cards">${byHhi.slice(0, 3).map((c) => card(c)).join('')}</div></section>
${moved.length ? `<section><h2>지난주보다 크게 바뀐 분야</h2><div class="list">${moved.map((c) => { const d = shift(c); return `<a class="item" href="./c/${encodeURIComponent(c.key)}.html"><span><strong>${esc(c.name)}</strong><small>상위 3곳 비중 ${c.top3}%</small></span><span class="pill ${d > 0 ? 'high' : 'low'}">${d > 0 ? '더 쏠림' : '더 고르게'}</span></a>`; }).join('')}</div></section>` : ''}
<section class="explain"><h2>관심과 추천의 쏠림은 이렇게 재요</h2><p>AI 답변에 나온 브랜드 가운데 상위 3곳이 차지하는 비중을 재고, 분야끼리 비교해 위 20%를 '쏠림 큼'으로 표시해요(이번 주 기준 ${cut.high ?? '-'}% 이상). AI 증폭 지수에는 경제학의 시장 집중도 지표인 허핀달 지수(HHI)를 써요. 실제 매출이나 구매 비중이 아니에요.</p></section>
<section><h2>사람의 관심이 먼저일까, AI 추천이 먼저일까 <small class="tag">예비 결과</small></h2><div class="tally">${['human', 'ai', 'together', 'hold'].map((v) => `<div><span class="num-s">${cats.filter((c) => c.lead.verdict === v).length}</span><small>${{ human: '사람이 먼저', ai: 'AI가 먼저', together: '같이 움직임', hold: '판단 보류' }[v]}</small></div>`).join('')}</div>
<p class="lead">분야마다 1위 브랜드의 사람 검색 비중과 AI 언급 비중이 몇 주 차이로 움직이는지 봤어요. 지금까지 쌓인 자료는 최대 ${leadWeeks}주라 결과가 바뀔 수 있고, 먼저 움직였다는 것이지 한쪽이 다른 쪽을 이끌었다는 뜻은 아니에요. <a href="./method.html">어떻게 판정하나요</a></p></section>
<section><h2>모든 분야 (${cats.length}개)</h2><div class="cards" id="all">${byHhi.map((c) => card(c)).join('')}</div></section>`,
});
writeFileSync(new URL('index.html', dist), home);

// ---------- 분야별 페이지 ----------
const advice = {
  high: '다른 분야보다 AI 추천이 상위 몇 곳에 많이 몰린 분야예요. 새 브랜드가 AI 답변에 오르기 가장 어려운 곳이라, AI가 참고하는 출처(리뷰·블로그·기사)에 먼저 실리는 쪽을 살펴볼 만해요.',
  mid: '앞선 몇 곳이 있지만 자리가 굳지는 않았어요. 2위 아래 순위가 주마다 바뀌는지 지켜볼 만해요.',
  low: 'AI 추천이 여러 곳에 고르게 나뉜 분야예요. 새 브랜드도 AI 답변에 오를 틈이 상대적으로 넓어요.',
  none: '이번 주에는 자료가 모자라 지수를 내지 못했어요.',
};

function todos(c) {
  const out = [];
  const missed = c.quad.filter((q) => q.zone === 'human');
  const lifted = c.quad.filter((q) => q.zone === 'ai');
  if (c.amp && c.amp.ratio >= 1.2) out.push(['1위가 아니라면:', `AI가 사람의 관심보다 ${c.amp.ratio}배 몰아서 1위 쪽을 권해요. AI 답변만으로 따라잡기는 어려울 수 있어, 사람들이 직접 찾는 검색과 리뷰를 함께 챙기는 편이 나아요.`]);
  if (missed.length) out.push(['AI가 놓친 유행:', `${missed.map((m) => m.name).join(', ')}는 사람들이 찾는 만큼 AI가 권하지 않아요. 이런 브랜드는 AI가 참고할 소개 글과 리뷰를 늘릴 여지가 커요.`]);
  if (lifted.length) out.push(['AI가 띄운 브랜드:', `${lifted.map((m) => m.name).join(', ')}는 사람들이 찾는 것보다 AI가 더 자주 권해요. AI 답변에 오르는 방식을 살펴볼 만한 사례예요.`]);
  const cs = citeShares(c);
  const dm = (c.domains || [])[0];
  if (dm) out.push(['AI가 참고하는 곳 확인:', `이 분야 답변에서 AI가 가장 많이 인용한 곳은 ${dm.name}이에요. 우리 가게나 브랜드 정보가 이런 곳에 정확히 올라 있는지 확인해 보세요.`]);
  else if (cs.length) out.push(['AI가 참고하는 곳 확인:', `이 분야 답변에서 AI가 가장 많이 인용한 출처는 ${cs[0].name}(${cs[0].share}%)예요. 우리 가게나 브랜드 정보가 이런 곳에 정확히 올라 있는지 확인해 보세요.`]);
  if (c.agreement && c.agreement.distinctTops >= 3) out.push(['AI마다 결과가 달라요:', `1위가 ${c.agreement.distinctTops}곳으로 갈렸으니, 손님이 많이 쓰는 AI의 결과를 따로 확인해 보세요.`]);
  if (c.level.key === 'low') out.push(['오를 틈이 넓어요:', 'AI 추천이 여러 곳에 고르게 나뉜 분야라, 새 브랜드도 AI 답변에 오를 여지가 상대적으로 커요.']);
  if (!out.length) out.push(['지켜보기:', '이번 주에는 눈에 띄는 변화가 없어요. 다음 주 측정 결과와 비교해 보세요.']);
  return out.slice(0, 4);
}

for (const c of cats) {
  const ag = c.agreement;
  const similar = cats.filter((o) => o.key !== c.key && o.level.key === c.level.key).slice(0, 4);
  const perModel = (c.matrix || []).map((m) => {
    const t = [...m.brands].sort((a, b) => b.mentions - a.mentions)[0];
    return `<tr><th scope="row">${esc(MODEL_KO(m.model))}</th><td>${esc(t?.name || '-')}</td><td>${fmt(t?.mentions)}건</td></tr>`;
  }).join('');
  const html = page({
    title: `${c.name}: AI 추천 상위 3곳 비중 ${c.top3}% (${week}) | 쏠림지도`,
    desc: `${c.name} 분야에서 AI 6곳의 추천이 얼마나 몰렸는지: 상위 3곳 비중 ${c.top3}%(${c.level.label})${c.amp ? `, AI 증폭 지수 ${c.amp.ratio}` : ''}. 1위 ${c.top[0]?.name} 언급 비중 ${c.top[0]?.share}%.`,
    path: `/c/${encodeURIComponent(c.key)}`, source: sourceUrl(c),
    depth: 1,
    body: `<nav class="crumb"><a href="../index.html">전체 분야</a></nav>
<div id="seen" data-key="${esc(c.key)}" data-name="${esc(c.name)}" hidden></div>
<section class="hero">
<h1>${esc(c.name)}</h1>
<div class="scores">
<div><small>상위 3곳 비중</small><span class="num">${c.top3}%</span>${pill(c.level)}</div>
${c.amp ? `<div><small>AI 증폭 지수</small><span class="num">${c.amp.ratio}</span><span class="pill ${c.amp.ratio >= 1.2 ? 'high' : c.amp.ratio <= 0.83 ? 'low' : 'mid'}">${esc(c.amp.label)}</span></div>` : ''}
</div>
${trend(c)}
</section>
<section class="todo"><h2>이번 주 이 분야에서 할 일</h2><ul>${todos(c).map((t) => `<li><strong>${esc(t[0])}</strong> ${esc(t[1])}</li>`).join('')}</ul></section>
<section><h2>AI 답변 속 언급 비중</h2>${bar(c.top)}
<ol class="brands">${c.top.map((b) => `<li><a href="../b/${brandMap.get(b.name).path}.html">${esc(b.name)}</a><span>${b.share}%</span></li>`).join('')}</ol>
<p class="lead">${advice[c.level.key]}</p></section>
${ag ? `<section><h2>AI ${ag.models}곳은 누구를 1위로 꼽았나</h2><p class="lead">${ag.agree === ag.models ? `AI ${ag.models}곳이 모두 같은 곳을 1위로 꼽았어요.` : `${ag.models}곳 중 ${ag.agree}곳이 ${esc(ag.top)}를 1위로 꼽았고, 1위는 모두 ${ag.distinctTops}곳으로 갈렸어요.`}</p>
<div class="tablebox"><table><thead><tr><th scope="col">AI</th><th scope="col">가장 많이 언급</th><th scope="col">언급</th></tr></thead><tbody>${perModel}</tbody></table></div></section>` : ''}
${c.amp ? `<section><h2>AI는 사람보다 더 몰아서 추천할까</h2><p class="lead">상위 ${c.amp.n}개 브랜드만 놓고 보면 AI 언급의 쏠림 지수는 ${fmt(c.amp.ai)}, 사람 검색의 쏠림 지수는 ${fmt(c.amp.human)}이에요. 그래서 AI 증폭 지수는 ${c.amp.ratio}예요.</p></section>` : ''}
${citeShares(c).length ? `<section><h2>AI가 이 분야에서 참고한 출처</h2><div class="cites">${citeShares(c).map((x) => `<div class="vsrow"><span>${esc(x.name)}</span><div class="vsbar"><i style="width:${x.share}%"></i></div><b>${x.share}%</b></div>`).join('')}</div>${(c.domains || []).length ? `<p class="lead">가장 많이 인용된 곳: ${c.domains.slice(0, 3).map((d) => esc(d.name)).join(', ')}</p>` : ''}<p class="lead">AI 6곳이 이 분야 질문에 답하며 인용한 출처를 세었어요. AI가 무엇을 보고 권하는지 알면, 어디에 정보를 올려 둘지 정할 수 있어요.</p></section>` : ''}
<section><h2>AI가 띄운 브랜드, AI가 놓친 유행</h2>${quadSvg(c.quad)}</section>
<section><h2>누가 먼저 움직였나 <small class="tag">예비 결과</small></h2><div class="row">${leadPill(c.lead)}${c.lead.r != null ? `<small class="trend">상관 ${c.lead.r}</small>` : ''}</div><p class="lead">${esc(leadText(c.lead))} 먼저 움직였다는 것이지 원인이라는 뜻은 아니에요. 같은 방송이나 할인 행사에 둘 다 반응했을 수도 있어요.</p></section>
${(c.questions || []).length ? `<section><h2>AI에게 이렇게 물었어요</h2><div class="list">${c.questions.map((q) => `<a class="item" href="../q/${qPath(q)}.html"><span><strong>${esc(q.text)}</strong><small>AI ${q.models.length}곳의 답 보기</small></span></a>`).join('')}</div></section>` : ''}
<section class="actions"><a class="btn" href="${sourceUrl(c)}" rel="noopener">GenRank.com에서 원본 보기</a><button type="button" class="btn ghost" data-share>이 분야 링크 복사</button></section>
${similar.length ? `<section><h2>같은 쏠림 등급의 다른 분야</h2><div class="list">${similar.map((o) => `<a class="item" href="./${encodeURIComponent(o.key)}.html"><span><strong>${esc(o.name)}</strong><small>상위 3곳 비중 ${o.top3}%</small></span>${pill(o.level)}</a>`).join('')}</div></section>` : ''}`,
  });
  writeFileSync(new URL(`c/${encodeURIComponent(c.key)}.html`, dist), html);
}


// ---------- 브랜드 페이지 ----------
for (const b of brands) {
  const rows = b.seen.map((x) => `<tr><th scope="row"><a href="../c/${encodeURIComponent(x.key)}.html">${esc(x.cat)}</a></th><td>${x.rank}위 · ${x.share}%</td><td>${x.zone ? esc(zoneLabel[x.zone]) : '-'}</td></tr>`).join('');
  const missed = b.seen.filter((x) => x.zone === 'human').map((x) => x.cat);
  const lifted = b.seen.filter((x) => x.zone === 'ai').map((x) => x.cat);
  writeFileSync(new URL(`b/${b.path}.html`, dist), page({
    source: brandSource(b),
    title: `${b.name}: AI 답변 속 언급 비중과 사람 검색 비교 (${week}) | 쏠림지도`,
    desc: `${b.name}가 AI 6곳의 답변에서 상위 5위 안에 든 분야 ${b.seen.length}곳과, 분야마다 사람 검색 비중과 비교한 결과.`,
    path: `/b/${b.path}`,
    depth: 1,
    body: `<nav class="crumb"><a href="../index.html">전체 분야</a></nav>
<section class="hero"><h1>${esc(b.name)}</h1><p>이번 주 AI 6곳의 답변에서 상위 5위 안에 든 분야가 ${b.seen.length}곳이에요.</p></section>
<section class="todo"><h2>이 브랜드에서 볼 것</h2><ul>
${missed.length ? `<li><strong>AI가 놓친 유행:</strong> ${esc(missed.join(', '))}에서는 사람들이 찾는 만큼 AI가 권하지 않아요.</li>` : ''}
${lifted.length ? `<li><strong>AI가 띄운 쪽:</strong> ${esc(lifted.join(', '))}에서는 사람들이 찾는 것보다 AI가 더 자주 권해요.</li>` : ''}
${!missed.length && !lifted.length ? '<li><strong>비슷함:</strong> 등장한 분야에서 AI 언급 비중과 사람 검색 비중이 크게 다르지 않아요.</li>' : ''}
</ul></section>
<section><h2>등장한 분야</h2><div class="tablebox"><table><thead><tr><th scope="col">분야</th><th scope="col">AI 언급</th><th scope="col">사람 검색과 비교</th></tr></thead><tbody>${rows}</tbody></table></div></section>
<section class="actions"><a class="btn" href="${brandSource(b)}" rel="noopener">GenRank.com에서 원본 보기</a><button type="button" class="btn ghost" data-share>이 브랜드 링크 복사</button></section>`,
  }));
}

// ---------- 질문 페이지 ----------
const qList = [];
for (const c of cats) for (const q of c.questions || []) {
  qList.push({ q, c });
  const firsts = q.models.map((m) => m.brands[0]).filter(Boolean);
  const tally = {}; firsts.forEach((n) => (tally[n] = (tally[n] || 0) + 1));
  const [lead, leadN] = Object.entries(tally).sort((a, b) => b[1] - a[1])[0] || ['-', 0];
  const rows = q.models.map((m) => `<tr><th scope="row">${esc(MODEL_KO(m.model))}</th><td>${m.brands.map((n, i) => `${i + 1}. ${esc(n)}`).join('<br>')}</td></tr>`).join('');
  writeFileSync(new URL(`q/${qPath(q)}.html`, dist), page({
    source: qSource(q),
    title: `"${q.text}" AI 6곳의 답 비교 (${week}) | 쏠림지도`,
    desc: `"${q.text}"라고 물었을 때 AI ${q.models.length}곳이 먼저 언급한 브랜드. ${q.models.length}곳 중 ${leadN}곳이 ${lead}를 가장 먼저 꼽았어요.`,
    path: `/q/${qPath(q)}`,
    depth: 1,
    body: `<nav class="crumb"><a href="../index.html">전체 분야</a> · <a href="../c/${encodeURIComponent(c.key)}.html">${esc(c.name)}</a></nav>
<section class="hero"><h1>"${esc(q.text)}"</h1><p>AI ${q.models.length}곳 중 ${leadN}곳이 ${esc(lead)}를 가장 먼저 언급했어요. 같은 질문이라도 AI마다 먼저 꺼내는 이름이 다를 수 있어요.</p></section>
<section><h2>AI별로 먼저 언급한 곳</h2><div class="tablebox"><table><thead><tr><th scope="col">AI</th><th scope="col">답변 속 언급 순서(상위 3)</th></tr></thead><tbody>${rows}</tbody></table></div></section>
<section class="actions"><a class="btn" href="${qSource(q)}" rel="noopener">GenRank.com에서 원문 답변 보기</a><button type="button" class="btn ghost" data-share>이 질문 링크 복사</button></section>`,
  }));
}

// ---------- 결과 JSON (다른 서비스가 가져다 쓸 수 있게) ----------
const apiCat = (c) => ({
  key: c.key, name: c.name, week: raw.week, sample: !!raw.sample,
  top3Share: c.top3, hhi: c.hhi, level: c.level.key, amplification: c.amp?.ratio ?? null,
  agreement: c.agreement ? { top: c.agreement.top, agree: c.agreement.agree, models: c.agreement.models, distinctTops: c.agreement.distinctTops } : null,
  leadLag: { verdict: c.lead.verdict, lagWeeks: c.lead.lag ?? null, r: c.lead.r ?? null },
  previousHhi: c.prevHhi ?? null, citations: citeShares(c).map((x) => ({ name: x.name, share: x.share })),
  source: sourceUrl(c), attribution: 'Source: GenRank.com', page: `${SITE}/c/${encodeURIComponent(c.key)}`,
});
writeFileSync(new URL('api/summary.json', dist), JSON.stringify({ week: raw.week, weekLabel: week, sample: !!raw.sample, attribution: 'Source: GenRank.com', note: '쏠림지도가 계산한 지표만 담았어요. 브랜드별 순위·언급 자료는 각 source 링크의 GenRank.com 원본을 보세요.', categories: cats.map(apiCat) }, null, 1));
for (const c of cats) writeFileSync(new URL(`api/c/${encodeURIComponent(c.key)}.json`, dist), JSON.stringify(apiCat(c), null, 1));

writeFileSync(new URL('method.html', dist), page({
  title: '계산 방법과 한계 | 쏠림지도',
  desc: '관심과 추천의 쏠림을 재는 쏠림 지수(HHI), AI 증폭 지수, 괴리 사분면, 선후 판정을 어떻게 계산하는지와 해석할 때의 한계.',
  path: '/method',
  body: `<section class="hero"><h1>계산 방법과 한계</h1><p>쏠림지도의 숫자는 모두 아래 방식으로 계산해요. 계산 코드는 저장소의 lib 폴더에 있어요.</p></section>
<section class="prose"><h2>데이터</h2><ul>
<li><strong>AI 쪽:</strong> GenRank.com이 AI 6곳(ChatGPT, 네이버 AI 브리핑, 네이버 AI탭, Claude, Gemini, 구글 AI 개요)에 같은 질문을 하고 답변에 나온 브랜드를 센 건수(GenRank 공개 API의 최근 4주 합계). 측정 주: ${esc(week)}.</li>
<li><strong>주별 흐름과 지난주 변화:</strong> GenRank가 매주 내는 브랜드 점수로 계산해요. 언급 수가 아니라 점수라서, 첫 화면의 쏠림 지수와 단위가 조금 달라요.</li>
<li><strong>사람 쪽:</strong> 네이버 데이터랩 검색어 트렌드. 한 요청 안에서만 비교되는 상대값이라, 분야마다 AI 언급 상위 5개 브랜드를 한 요청에 묶어 받아요.</li></ul>
<h2>지표</h2><ul>
<li><strong>상위 3곳 비중과 쏠림 등급:</strong> 분야 안 AI 언급 가운데 상위 3개 브랜드가 차지하는 비중(%). 모든 분야를 이 비중으로 줄 세워 위 20%는 '쏠림 큼'(이번 주 ${cut.high ?? '-'}% 이상), 그다음 40%는 '쏠림 중간'(${cut.mid ?? '-'}% 이상), 나머지는 '고르게 나뉨'이에요.</li>
<li><strong>왜 절대 기준을 쓰지 않나:</strong> AI는 한 답변에 브랜드를 여러 곳 함께 언급해서, 시장 집중도 기준(허핀달 지수 2,500 이상)에 닿는 분야가 거의 없어요. 그래서 분야끼리 비교한 상대 등급을 써요. 허핀달 지수는 아래 AI 증폭 지수에 써요.</li>
<li><strong>다루는 분야:</strong> 가게와 브랜드를 알리는 분을 위한 앱이라 서비스·장소·제품·소프트웨어 분야만 다뤄요. 인물·작품·단체·이벤트 분야는 뺐어요.</li>
<li><strong>AI 증폭 지수:</strong> 같은 상위 5개 브랜드의 AI 언급 쏠림 지수 ÷ 사람 검색 쏠림 지수. 1.2 이상이면 'AI가 더 쏠리게 추천', 0.83 이하면 'AI가 더 고르게 추천'.</li>
<li><strong>괴리 사분면:</strong> 상위 5개 안에서 AI 언급 비중이 사람 검색 비중의 1.5배 이상이고 5%p 넘게 크면 'AI가 띄운 쪽', 반대면 'AI가 놓친 유행'.</li>
<li><strong>누가 먼저 움직였나:</strong> 1위 브랜드의 주별 비중 변화끼리 앞뒤로 0~4주 밀어 가며 상관을 구하고, 가장 큰 상관이 기준(±2/√주 수)을 넘을 때만 판정해요. 12주 미만이면 '판단 보류'.</li></ul>
<h2>한계</h2><ul>
<li>먼저 움직였다는 것은 원인이라는 뜻이 아니에요. 방송, 할인, 계절 같은 바깥 일에 둘 다 반응했을 수 있어요.</li>
<li>AI 언급 순서는 품질이나 판매 순위가 아니고, 검색량은 실제 구매와 달라요. 그래서 쏠림지도는 소득이나 소비의 양극화가 아니라 관심과 추천이 몰리는 정도만 재요.</li>
<li>'누가 먼저 움직였나'는 자료가 쌓일수록 바뀔 수 있는 예비 결과예요.</li>
<li>브랜드 이름이 흔한 낱말과 같으면 검색 수치가 부풀 수 있어요.</li>
<li>GenRank 지수 전체를 다시 배포하지 않아요. 분야마다 상위 5곳과 쏠림지도가 계산한 지표만 보여 주고, 자세한 순위는 각 페이지의 GenRank.com 원본 링크로 보내요.</li>
<li>쏠림지도의 지표는 GenRank의 공식 결과가 아니에요. GenRank 자료를 바탕으로 쏠림지도가 따로 계산한 값이에요.</li></ul>
<h2>결과를 가져다 쓰기</h2><p>쏠림지도가 계산한 분야별 지표(브랜드 목록은 빼고)는 <a href="./api/summary.json">api/summary.json</a>과 api/c/(분야 키).json으로도 받을 수 있어요. 매주 측정 결과로 다시 만들어져요.</p></section>`,
}));

writeFileSync(new URL('sitemap.xml', dist), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
<url><loc>${SITE}/</loc></url>
<url><loc>${SITE}/method</loc></url>
${cats.map((c) => `<url><loc>${SITE}/c/${encodeURIComponent(c.key)}</loc></url>`).join('\n')}
${brands.map((b) => `<url><loc>${SITE}/b/${b.path}</loc></url>`).join('\n')}
${qList.map(({ q }) => `<url><loc>${SITE}/q/${qPath(q)}</loc></url>`).join('\n')}
</urlset>`);
writeFileSync(new URL('robots.txt', dist), `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`);
console.log(`dist/ 작성: 첫 화면 + 분야 ${cats.length}개 + 브랜드 ${brands.length}개 + 질문 ${qList.length}개${raw.sample ? ' (예시 데이터)' : ''}`);

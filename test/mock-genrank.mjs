// 시험용 가짜 GenRank 응답(/api/v2/docs.md 구조). 실제 호출 없이 수집 코드를 확인할 때: GAP_MS=0 GENRANK_API_KEY=test node --import ./test/mock-genrank.mjs scripts/fetch-data.mjs
const S=[{model_id:'chatgpt',name:'ChatGPT'},{model_id:'claude',name:'Claude'},{model_id:'gemini',name:'Gemini'}];
const rows=(k)=>[['A',60,30,20],['B',10,25,20],['C',5,5,15]].map(([n,...m],i)=>({id:`${k}-${n}`,slug:`${k}-brand-${n.toLowerCase()}`,name:`${k} 브랜드 ${n}`,rank:i+1,pinned:false,cells:S.map((s,j)=>({model_id:s.model_id,trials:40,mentions:m[j]})),total:{trials:120,mentions:m.reduce((a,b)=>a+b,0)}}));
const W=['2026-12-06','2026-12-13','2026-12-20'];
const R={
 '/categories':()=>({total:3,categories:[{key:'food',name_ko:'음식',parent_key:null,brands:10},{key:'cafe',name_ko:'카페',parent_key:'food',brands:10,questions:12},{key:'bank',name_ko:'은행',parent_key:null,brands:8,questions:9}]}),
 '/models':()=>({models:S.map(s=>({...s,weight:30}))}),
 rankings:()=>({week_start:'2026-12-20',rankings:[]}),
 matrix:(k)=>({window:{weeks:4},surfaces:S,rows:rows(k)}),
 history:(k)=>({weeks:W.map(w=>({week_start:w})),entities:rows(k).map(r=>({id:r.id,slug:r.slug,name:r.name})),points:W.flatMap((w,i)=>rows(k).map((r,j)=>({week_start:w,entity_id:r.id,rank:j+1,score:(3-j)*10+(j===0?i*8:0)})))}),
 citations:()=>({week_start:'2026-12-20',types:[{type:'community',by_model:[{model_id:'claude',responses:30}]},{type:'media',by_model:[{model_id:'chatgpt',responses:12}]}],domains:[{domain:'blog.naver.com',type:'community',responses:20},{domain:'news.example.kr',type:'media',responses:8}]}),
 questions:(k)=>({questions:[1,2].map(n=>({slug:`${k}-q${n}`,text:`${k} 질문 ${n}`,status:'active'}))}),
};
globalThis.fetch=async(u)=>{const url=new URL(u);const p=url.pathname.replace('/api/v2','');let body;
 if(R[p])body=R[p]();else if(p==='/questions/results'){body={results:url.searchParams.get('slugs').split(',').map(s=>({question:{slug:s,text:s+' 내용'},week_start:'2026-12-20',models:S,responses:S.map(m=>({model_id:m.model_id,status:'ok',entities:[{name:'X',rank:2,role:'answer'},{name:'Y',rank:1,role:'answer'}]}))}))}}
 else{const m=p.match(/^\/categories\/([^/]+)\/(\w+)$/);body=R[m[2]](m[1]);}
 return {ok:true,status:200,json:async()=>body};};

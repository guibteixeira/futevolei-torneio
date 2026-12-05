const assert=require('assert');
const A=require('../src/core.js');
let seed=5;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
function mk(n,o){const S=A.newState();const C=S.cats[0];Object.assign(C,o);for(let i=1;i<=n;i++)C.teams.push({id:'t'+i,name:'D'+i});C.nextId=n+1;A.drawGroups(C,rnd);return{S,C};}
function play(C,f){A.groupMatches(C).forEach((m,i)=>{const [a,b]=f(m,i);C.results[m.id]={a,b};});}
function finishKO(S,C){for(let g=0;g<30;g++){const D=A.derive(S);const nx=D.ko[C.id].filter(m=>!m.bye&&!m.result&&m.a&&m.b);if(!nx.length)break;nx.forEach(m=>C.results[m.id]={a:18,b:7,ta:m.a,tb:m.b});}
  const D=A.derive(S);const R=Math.log2(C.bracket.size);assert(D.ko[C.id].find(m=>!m.third&&m.round===R-1).winner,'sem campeao');}
const cases=[
 {n:12,o:{groupSize:4,qualify:2,qualMode:'best',target:8},exp:{total:8,wild:2,size:8}},   // 3 grupos: 6 + 2 melhores 3os
 {n:20,o:{groupSize:4,qualify:1,qualMode:'best',target:8},exp:{total:8,wild:3,size:8}},   // 5 grupos: 5 + 3 melhores 2os
 {n:24,o:{groupSize:4,qualify:2,qualMode:'best',target:16},exp:{total:16,wild:4,size:16}}, // 6 grupos: 12 + 4
 {n:18,o:{groupSize:3,qualify:1,qualMode:'best',target:8},exp:{total:8,wild:2,size:8}},   // 6 grupos de 3: 6 + 2 melhores 2os
 {n:12,o:{groupSize:4,qualMode:'overall',target:8},exp:{total:8,wild:0,size:8}},
 {n:10,o:{groupSize:4,qualify:2,qualMode:'best',target:8},exp:{total:8,wild:2,size:8}},   // 4/3/3
 {n:16,o:{groupSize:4,qualify:2,qualMode:'group'},exp:{total:8,wild:0,size:8}},
];
for(const c of cases){
  const{S,C}=mk(c.n,c.o);
  const pl=A.qualPlan(C);assert.strictEqual(pl.total,c.exp.total,'total');assert.strictEqual(pl.wild,c.exp.wild,'wild');
  play(C,(m,i)=>i%3===0?[18,3+i%11]:[2+i%11,18]);
  const qv=A.qualView(C);
  assert.strictEqual(qv.q.length,c.exp.total);assert.strictEqual(new Set(qv.q.map(x=>x.id)).size,c.exp.total);
  if(c.o.qualMode==='best'){
    const wild=qv.q.filter(x=>x.wild);assert.strictEqual(wild.length,c.exp.wild);
    // coringas sao os melhores do ranking entre os nao-diretos e todos de mesma posicao (q+1) quando possivel
    assert(wild.every(w=>w.pos===C.qualify+1),'coringa de posicao errada');
    // nenhum nao classificado do mesmo nivel e melhor que um coringa
    const out=qv.list.slice(wild.length).filter(x=>x.pos===C.qualify+1);
    wild.forEach(w=>out.forEach(o=>assert(w.apr>o.apr||(w.apr===o.apr&&w.spj>=o.spj),'coringa pior que eliminado')));
  }
  if(c.o.qualMode==='overall'){const r=A.crossRank(C);assert.strictEqual(qv.q.map(x=>x.id).join(),r.slice(0,8).map(x=>x.id).join());}
  A.createBracket(C);assert.strictEqual(C.bracket.size,c.exp.size);
  const D=A.derive(S);const byes=D.ko[C.id].filter(m=>m.bye).length;
  finishKO(S,C);
  console.log(`n=${c.n} modo=${c.o.qualMode} grupos=${C.groups.map(g=>g.teams.length).join('/')} classificados=${qv.q.length} (coringas ${pl.wild}) chave=${C.bracket.size} folgas=${byes}`);
}
// equivalencia: grupo de 4 vs grupo de 3 - jogo contra o ultimo do grupo maior nao conta
{const{S,C}=mk(7,{groupSize:4,qualify:1,qualMode:'overall',target:2});
 const sizes=C.groups.map(g=>g.teams.length).sort();assert.strictEqual(sizes.join(),'3,4');
 play(C,()=>[18,10]); // primeiro time de cada partida vence
 const r=A.crossRank(C);const js=new Set(r.filter(x=>x.pos<=3).map(x=>x.j));
 assert.strictEqual([...js].join(),'2','jogos equivalentes: todos 1o-3o com 2 jogos');console.log('equivalencia ok');}

// desempate: vitórias › saldo › confronto direto › pontos pró
{const A2=require('../src/core.js');const S=A2.newState();const C=S.cats[0];
 for(let i=1;i<=4;i++)C.teams.push({id:'t'+i,name:'D'+i});C.nextId=5;
 C.groups=[{name:'A',teams:['t1','t2','t3','t4']}];
 const set=(x,y,px,py)=>{const m=A2.groupMatches(C).find(m=>(m.a===x&&m.b===y)||(m.a===y&&m.b===x));C.results[m.id]=m.a===x?{a:px,b:py}:{a:py,b:px};};
 set('t1','t2',18,16);set('t1','t3',10,18);set('t1','t4',18,0);set('t2','t3',18,10);set('t2','t4',18,12);set('t3','t4',17,18);
 const st=A2.standings(C,0);
 require('assert').deepStrictEqual(st.slice(0,2).map(r=>r.id),['t1','t2']);
 console.log('desempate confronto direto ok');}

// bracketSlots calcula sem gravar e bate com createBracket (base da correção de placares com chave já gerada)
{const A3=require('../src/core.js');const S=A3.newState();const C=S.cats[0];
 for(let i=1;i<=8;i++)C.teams.push({id:'t'+i,name:'E'+i});C.nextId=9;A3.drawGroups(C);
 A3.groupMatches(C).forEach((m,i)=>C.results[m.id]={a:18,b:i%7});
 const bs=A3.bracketSlots(C);require('assert').strictEqual(C.bracket,null);
 A3.createBracket(C);require('assert').deepStrictEqual({size:C.bracket.size,slots:C.bracket.slots,n:C.bracket.n},bs);
 console.log('bracketSlots ok');}
console.log('QUAL OK');

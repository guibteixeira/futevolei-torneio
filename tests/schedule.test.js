const assert=require('assert');
const A=require('../src/core.js');
let seed=11;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
function addCat(S,name,n,o){const id='c'+(S.cats.length+1);const C=A.newCat(id,name,o);for(let i=1;i<=n;i++)C.teams.push({id:'t'+i,name:name+' '+i});C.nextId=n+1;S.cats.push(C);return C;}
function check(S,label){
  const D=A.derive(S),L=D.sched.list;
  const gap=S.cfg.gap,rest=S.cfg.rest;
  // sem choque de quadra
  const byCourt={};L.forEach(x=>(byCourt[x.court]=byCourt[x.court]||[]).push(x));
  Object.values(byCourt).forEach(a=>{a.sort((x,y)=>x.start-y.start);for(let i=1;i<a.length;i++)assert(a[i].start>=a[i-1].end+gap,label+': choque de quadra');});
  // sem choque de dupla e descanso
  const byTeam={};
  L.forEach(x=>{const m=D.info[x.gid];if(m.phase!=='group')return;[m.a,m.b].forEach(t=>(byTeam[m.cat+t]=byTeam[m.cat+t]||[]).push(x));});
  Object.values(byTeam).forEach(a=>{a.sort((x,y)=>x.start-y.start);for(let i=1;i<a.length;i++)assert(a[i].start>=a[i-1].end+rest,label+': dupla sem descanso');});
  // quadras permitidas
  L.forEach(x=>{const m=D.info[x.gid],C=S.cats.find(c=>c.id===m.cat);const allowed=m.phase==='group'?A.courtList(S,C,'g',m.group):A.courtList(S,C,'k');assert(allowed.includes(x.court),label+': quadra nao permitida');});
  // KO depois dos grupos
  S.cats.forEach(C=>{const g=L.filter(x=>x.cat===C.id&&D.info[x.gid].phase==='group'),k=L.filter(x=>x.cat===C.id&&D.info[x.gid].phase==='ko');
    if(g.length&&k.length){const ge=Math.max(...g.map(x=>x.end));k.forEach(x=>assert(x.start>=ge,label+': KO antes do fim dos grupos'));}
    // dependencias KO
    k.forEach(x=>{const m=D.info[x.gid];(m.feeders||[]).forEach(f=>{const fx=D.sched.by[C.id+'/'+f];assert(x.start>=fx.end,label+': KO antes do alimentador');});});
  });
  return D;
}
// 1) duas categorias, grupo->quadra
{const S=A.newState();S.cfg.courts=3;S.cfg.gap=5;S.cfg.rest=10;
 const c1=S.cats[0];for(let i=1;i<=8;i++)c1.teams.push({id:'t'+i,name:'M'+i});c1.nextId=9;
 const c2=addCat(S,'F',4,{groupSize:4,qualify:2,dur:25});
 A.drawGroups(c1,rnd);A.drawGroups(c2,rnd);
 c1.groupCourts={0:[1],1:[2]};
 let D=check(S,'cat1+cat2');
 const l1=D.sched.list.filter(x=>x.cat==='c1'),l2=D.sched.list.filter(x=>x.cat==='c2');
 assert(l1.filter(x=>D.info[x.gid].phase==='group').every(x=>{const m=D.info[x.gid];return m.group===0?x.court===1:x.court===2;}),'grupo->quadra');
 // quadra 3 nao usada pela cat1: cat2 comeca as 08:00 nela
 const first3=l2.filter(x=>x.court===3).sort((a,b)=>a.start-b.start)[0];
 assert.strictEqual(first3.start,A.toMin('08:00'));
 console.log('cat1',A.fmt(D.sched.range.c1.start)+'-'+A.fmt(D.sched.range.c1.end),'cat2',A.fmt(D.sched.range.c2.start)+'-'+A.fmt(D.sched.range.c2.end));
 // 2) cat2 usando so quadras 1 e 2 deve esperar liberarem
 c2.groupCourts={0:[1,2]};D=check(S,'cat2 em 1-2');
 const r2=D.sched.range.c2;const free12=Math.min(...[1,2].map(c=>Math.max(...D.sched.list.filter(x=>x.cat==='c1'&&x.court===c).map(x=>x.end))));
 assert(r2.start>=free12+S.cfg.gap,'cat2 deveria comecar so quando uma das quadras 1/2 liberar');
 console.log('cat2 espera quadra: comeca',A.fmt(r2.start),'quadra livre as',A.fmt(free12+S.cfg.gap));
 // notBefore
 c2.notBefore='14:00';D=check(S,'notBefore');assert(D.sched.range.c2.start>=A.toMin('14:00'));
 // mata-mata c1
 c2.notBefore='';A.groupMatches(c1).forEach((m,i)=>c1.results[m.id]={a:18,b:i%7});A.createBracket(c1);c1.koCourts=[3];
 D=check(S,'ko em quadra 3');
 assert(D.sched.list.filter(x=>x.cat==='c1'&&D.info[x.gid].phase==='ko').every(x=>x.court===3));
 // cascata por override
 const g=D.sched.list.filter(x=>x.cat==='c1'&&x.court===1).sort((a,b)=>a.start-b.start);
 const base=D.sched.by[g[1].gid].start,next=D.sched.by[g[2].gid].start;
 S.overrides[g[1].gid]=A.fmt(base+20);
 const D2=check(S,'override');
 assert.strictEqual(D2.sched.by[g[1].gid].start,base+20);assert(D2.sched.by[g[2].gid].start>=next+20-0,'cascata na quadra');
 // outra quadra intacta
 const o=D.sched.list.filter(x=>x.cat==='c1'&&x.court===2)[0];assert.strictEqual(D2.sched.by[o.gid].start,D.sched.by[o.gid].start);
 console.log('KO/override ok');
}
// 3) autoCourts
{const S=A.newState();S.cfg.courts=4;const C=S.cats[0];for(let i=1;i<=8;i++)C.teams.push({id:'t'+i,name:'x'+i});C.nextId=9;A.drawGroups(C,rnd);A.autoCourts(S,C);assert.deepStrictEqual(JSON.parse(JSON.stringify(C.groupCourts)),{0:[1,2],1:[3,4]});
 S.cfg.courts=1;check(S,'1 quadra');S.cfg.courts=2;C.groupSize=2;C.teams.length=6;A.drawGroups(C,rnd);A.autoCourts(S,C);console.log('auto',JSON.stringify(C.groupCourts));check(S,'3 grupos 2 quadras');}
// 4) migracao v1
{const old={cfg:{name:'X',courts:3,dur:20,gap:7,start:'09:00',groupSize:4,qualify:2,third:true},teams:[{id:'t1',name:'a'},{id:'t2',name:'b'}],nextId:3,groups:null,results:{},overrides:{},bracket:null};
 const S=A.migrate(old);assert.strictEqual(S.cats.length,1);assert.strictEqual(S.cats[0].teams.length,2);assert.strictEqual(S.cats[0].dur,20);assert.strictEqual(S.cfg.courts,3);A.derive(S);console.log('migracao ok');}
// 5) cenarios aleatorios
for(const [courts,n1,n2,n3] of [[1,6,5,4],[2,9,7,8],[4,16,12,6],[3,10,10,10]]){
  const S=A.newState();S.cfg.courts=courts;const c1=S.cats[0];for(let i=1;i<=n1;i++)c1.teams.push({id:'t'+i,name:'a'+i});c1.nextId=n1+1;
  addCat(S,'B',n2);addCat(S,'C',n3);S.cats.forEach(C=>{A.drawGroups(C,rnd);A.autoCourts(S,C);});
  let D=check(S,'rand'+courts);
  S.cats.forEach(C=>{A.groupMatches(C).forEach((m,i)=>C.results[m.id]={a:18,b:i%9});A.createBracket(C);});
  D=check(S,'rand-ko'+courts);
  console.log(`quadras=${courts} jogos=${D.sched.list.length} fim=${A.fmt(D.sched.end)}`);
}
// 6) quadras liberadas no mata-mata são reaproveitadas por outra categoria (cenário misto + outra categoria)
{const S=A.newState();S.cfg.courts=3;S.cfg.gap=5;S.cfg.rest=10;
 const c1=S.cats[0];for(let i=1;i<=12;i++)c1.teams.push({id:'t'+i,name:'M'+i});c1.nextId=13;
 c1.groupSize=4;c1.qualify=2;
 const c2=addCat(S,'B',6,{groupSize:3,qualify:1,dur:30});
 A.drawGroups(c1,rnd);A.drawGroups(c2,rnd);
 c1.groupCourts={0:[1],1:[2],2:[3]};c2.groupCourts={0:[1,2,3],1:[1,2,3]};
 A.groupMatches(c1).forEach((m,i)=>c1.results[m.id]={a:18,b:i%7});
 A.createBracket(c1);c1.koCourts=[1,2];
 const D=check(S,'misto+B');
 const ko=D.sched.list.filter(x=>x.cat==='c1'&&D.info[x.gid].phase==='ko');
 const koStart=Math.min(...ko.map(x=>x.start)),koEnd=Math.max(...ko.map(x=>x.end));
 // a quadra 3 não é usada pelo mata-mata do misto: a cat B deve poder jogar nela durante o mata-mata
 const bOn3=D.sched.list.filter(x=>x.cat==='c2'&&x.court===3);
 assert(bOn3.some(x=>x.start>=koStart-1&&x.start<koEnd),'cat B deveria usar quadra livre durante o mata-mata do misto');
 console.log('quadra liberada reaproveitada ok');
}
// 7) W.O.: 18x0 conta normalmente na classificação
{const S=A.newState();const C=S.cats[0];for(let i=1;i<=4;i++)C.teams.push({id:'t'+i,name:'D'+i});C.nextId=5;A.drawGroups(C,rnd);
 const m=A.groupMatches(C)[0];C.results[m.id]={a:0,b:18,wo:true};
 const st=A.standings(C,m.group),w=st.find(r=>r.id===m.b),l=st.find(r=>r.id===m.a);
 assert.strictEqual(w.v,1);assert.strictEqual(w.sp,18);assert.strictEqual(l.sp,-18);console.log('wo ok');}
// 8) o mata-mata PREVISTO já ocupa a agenda (4 quartas + 2 semis + final + 3º) e a categoria seguinte espera por ele
{const S=A.newState();S.cfg.courts=2;S.cfg.gap=0;S.cfg.rest=0;
 const c1=S.cats[0];for(let i=1;i<=16;i++)c1.teams.push({id:'t'+i,name:'M'+i});c1.nextId=17;
 c1.groupSize=4;c1.qualify=2;                                  // 4 grupos x 2 = 8 classificados
 const c2=addCat(S,'B',8,{groupSize:4,qualify:2});
 A.drawGroups(c1,rnd);A.drawGroups(c2,rnd);
 c1.groupCourts={0:[1],1:[2],2:[1],3:[2]};c2.groupCourts={0:[1,2],1:[1,2]};c1.koCourts=[1,2];
 let D=check(S,'previsto');
 const ko1=D.sched.list.filter(x=>x.cat==='c1'&&D.info[x.gid].phase==='ko');
 assert.strictEqual(ko1.length,8,'8 jogos previstos: 4 quartas + 2 semis + final + 3º');
 assert(ko1.every(x=>D.info[x.gid].prov&&!D.info[x.gid].known),'previstos não aceitam placar');
 const names=ko1.map(x=>D.info[x.gid].tag);
 assert(names.some(n=>n.startsWith('Quartas'))&&names.some(n=>n.startsWith('Semifinal'))&&names.includes('Final (previsto)')&&names.some(n=>n.includes('3º lugar')));
 // a categoria B não pode usar a mesma quadra no mesmo horário que o mata-mata previsto do misto (check já garante sem choque)
 const endKO=Math.max(...ko1.map(x=>x.end)),endB=D.sched.range.c2.end;
 // agenda ANTES de gerar a chave == agenda DEPOIS de gerar a chave (nada "pula" quando a fase de grupos termina)
 const before={};D.sched.list.forEach(x=>before[x.gid]=x.court+'@'+x.start);
 A.groupMatches(c1).forEach((m,i)=>c1.results[m.id]={a:18,b:i%9});A.groupMatches(c2).forEach((m,i)=>c2.results[m.id]={a:18,b:i%9});
 const dMid=check(S,'grupos prontos, sem chave');
 A.createBracket(c1);A.createBracket(c2);
 const after={};const D3=check(S,'com chave');D3.sched.list.forEach(x=>after[x.gid]=x.court+'@'+x.start);
 const mid={};dMid.sched.list.forEach(x=>mid[x.gid]=x.court+'@'+x.start);
 assert.deepStrictEqual(after,mid,'criar a chave não pode mudar a agenda');
 assert.deepStrictEqual(Object.keys(before).sort(),Object.keys(after).sort(),'mesmos jogos antes e depois');
 console.log('mata-mata previsto ok: fim misto',A.fmt(D.sched.range.c1.end),'fim B',A.fmt(endB));
}
// 9) categoria sem mata-mata não reserva quadras para ele
{const S=A.newState();S.cfg.courts=1;S.cfg.gap=0;S.cfg.rest=0;
 const c1=S.cats[0];for(let i=1;i<=8;i++)c1.teams.push({id:'t'+i,name:'M'+i});c1.nextId=9;
 const c2=addCat(S,'B',4,{groupSize:4,qualify:2});A.drawGroups(c1,rnd);A.drawGroups(c2,rnd);
 let D=check(S,'com ko');const koCom=D.sched.list.filter(x=>x.cat==='c1'&&D.info[x.gid].phase==='ko').length,iniB=D.sched.range.c2.start;
 assert(koCom>0);
 c1.ko=false;D=check(S,'sem ko');
 assert.strictEqual(D.sched.list.filter(x=>x.cat==='c1'&&D.info[x.gid].phase==='ko').length,0,'sem mata-mata: nenhum jogo previsto');
 assert.strictEqual(A.provBracket(c1),null);assert.deepStrictEqual(A.koAll(c1),[]);
 assert(D.sched.range.c2.start<iniB,'a categoria seguinte começa antes quando a anterior não reserva mata-mata');
 assert.strictEqual(A.migrate(JSON.parse(JSON.stringify({...S,cats:S.cats.map(({ko,...r})=>r)}))).cats[0].ko,true,'estado antigo sem o campo = com mata-mata');
 console.log('sem mata-mata ok');
}
// 10) mais quadras no mata-mata antecipam os jogos (e a escolha vale mesmo antes de a chave existir)
{const S=A.newState();S.cfg.courts=4;S.cfg.gap=0;S.cfg.rest=0;
 const c1=S.cats[0];for(let i=1;i<=16;i++)c1.teams.push({id:'t'+i,name:'M'+i});c1.nextId=17;c1.groupSize=4;c1.qualify=2;   // 8 classificados
 A.drawGroups(c1,rnd);A.autoCourts(S,c1);
 const koEnd=n=>{c1.koCourts=Array.from({length:n},(_,i)=>i+1);const D=check(S,'ko em '+n);const k=D.sched.list.filter(x=>D.info[x.gid].phase==='ko');
   assert.strictEqual(k.length,8);assert(k.every(x=>x.court<=n),'só usa as quadras escolhidas');return Math.max(...k.map(x=>x.end));};
 const e1=koEnd(1),e2=koEnd(2),e4=koEnd(4);
 assert(e1>e2&&e2>=e4,'mais quadras terminam antes: '+[e1,e2,e4].map(A.fmt).join(' > '));
 console.log('quadras do mata-mata: 1 quadra termina',A.fmt(e1),'| 2 quadras',A.fmt(e2),'| 4 quadras',A.fmt(e4));
}
// 11) quadras POR FASE do mata-mata (ex.: quartas em 4 quadras, semifinal em 2, final em 1)
{const S=A.newState();S.cfg.courts=4;S.cfg.gap=0;S.cfg.rest=0;
 const c1=S.cats[0];for(let i=1;i<=16;i++)c1.teams.push({id:'t'+i,name:'M'+i});c1.nextId=17;c1.groupSize=4;c1.qualify=2;   // 8 classificados
 A.drawGroups(c1,rnd);A.autoCourts(S,c1);
 const ph=A.koPhases(c1);
 assert.deepStrictEqual(ph.map(p=>p.key+':'+p.n),['2:4','1:2','0:1','T:1']);
 assert.deepStrictEqual(ph.map(p=>p.name),['Quartas de final','Semifinal','Final','Disputa de 3º lugar']);
 const phaseOf=(D,x)=>A.koPhaseKey(D.info[x.gid],3);
 const noOverlap=(D)=>{const by={};D.sched.list.forEach(x=>(by[x.court]=by[x.court]||[]).push(x));Object.values(by).forEach(a=>{a.sort((p,q)=>p.start-q.start);for(let i=1;i<a.length;i++)assert(a[i].start>=a[i-1].end,'choque de quadra');});};
 // escolha geral = 4 quadras; fases ajustadas
 c1.koCourts=[1,2,3,4];
 c1.koRoundCourts={'1':[1,2],'0':[1],'T':[2]};   // quartas seguem o padrão (4 quadras)
 let D=A.derive(S);noOverlap(D);
 const ko=D.sched.list.filter(x=>D.info[x.gid].phase==='ko'),on=k=>[...new Set(ko.filter(x=>phaseOf(D,x)===k).map(x=>x.court))].sort();
 assert.deepStrictEqual(on('1').filter(c=>![1,2].includes(c)),[],'semifinais só nas quadras 1-2');
 assert.deepStrictEqual(on('0'),[1],'final só na quadra 1');
 assert.deepStrictEqual(on('T'),[2],'3º lugar só na quadra 2');
 assert(on('2').length>=3,'quartas usam várias quadras ao mesmo tempo (padrão geral): '+on('2'));
 // dependências respeitadas (check() usa só a escolha geral, então conferimos à mão)
 ko.forEach(x=>{(D.info[x.gid].feeders||[]).forEach(f=>assert(x.start>=D.sched.by['c1/'+f].end,'KO antes do alimentador'));});
 // sem ajustes por fase tudo volta ao padrão geral
 c1.koRoundCourts={};D=A.derive(S);noOverlap(D);
 const k2=D.sched.list.filter(x=>D.info[x.gid].phase==='ko');assert(new Set(k2.map(x=>x.court)).size>=3,'padrão geral: várias quadras');
 // quadra por fase inválida (acima do nº de quadras) é ignorada
 c1.koRoundCourts={'0':[9]};assert.deepStrictEqual(A.koCourtsByKey(S,c1,'0'),[1,2,3,4]);
 // fase com 1 quadra na final: mesmo total de jogos
 c1.koRoundCourts={'0':[3],'T':[4]};D=A.derive(S);assert.strictEqual(D.sched.list.filter(x=>D.info[x.gid].phase==='ko').length,8);
 const f=D.sched.list.find(x=>D.info[x.gid].phase==='ko'&&phaseOf(D,x)==='0');assert.strictEqual(f.court,3);
 // estado antigo sem o campo
 assert.deepStrictEqual(A.migrate(JSON.parse(JSON.stringify({...S,cats:S.cats.map(({koRoundCourts,...r})=>r)}))).cats[0].koRoundCourts,{});
 console.log('quadras por fase ok');
}
console.log('TODOS OS TESTES OK');

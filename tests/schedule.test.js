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
 assert(l1.every(x=>{const m=D.info[x.gid];return m.group===0?x.court===1:x.court===2;}),'grupo->quadra');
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
console.log('TODOS OS TESTES OK');

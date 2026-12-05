const assert=require('assert');
const A=require('../src/core.js');
let seed=5;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const mk=(S,id,name,names,o)=>{const C=A.newCat(id,name,o);names.forEach((n,i)=>C.teams.push({id:'t'+(i+1),name:n}));C.nextId=names.length+1;S.cats.push(C);return C;};
const fresh=(courts)=>{const S=A.newState();S.cats=[];S.cfg.courts=courts;S.cfg.gap=0;S.cfg.rest=0;S.pins={};return S;};

// ---------- 1) horário fixado (inclusive mais cedo que o automático) ----------
{const S=fresh(1);const C=mk(S,'c1','A',['a1 / a2','b1 / b2','c1 / c2','d1 / d2'],{groupSize:4,ko:false});A.drawGroups(C,rnd);
 let D=A.derive(S);const L=D.sched.list;assert.strictEqual(L.length,6);
 const last=L[5],natural=last.start;assert(natural>A.toMin('08:00'));
 S.pins[last.gid]={t:'08:00'};
 D=A.derive(S);
 assert.strictEqual(D.sched.by[last.gid].start,A.toMin('08:00'),'o jogo fixado fica exatamente no horário pedido');
 const L2=D.sched.list;assert.strictEqual(L2.length,6);
 // quadra única: ninguém pode sobrepor o jogo fixado
 const c1=L2.filter(x=>x.court===1).sort((a,b)=>a.start-b.start);
 for(let i=1;i<c1.length;i++)assert(c1[i].start>=c1[i-1].end,'sem sobreposição na quadra');
 assert.deepStrictEqual(A.conflicts(D).filter(x=>x.type==='quadra'),[]);
 // horário ainda mais cedo que o início do dia também é respeitado
 S.pins[last.gid]={t:'07:00'};D=A.derive(S);assert.strictEqual(D.sched.by[last.gid].start,A.toMin('07:00'));
 delete S.pins[last.gid];D=A.derive(S);assert.strictEqual(D.sched.by[last.gid].start,natural,'remover o ajuste volta ao automático');
 console.log('pin de horário ok');}

// ---------- 2) só a quadra, e troca de dois jogos ----------
{const S=fresh(2);const C=mk(S,'c1','A',['a1 / a2','b1 / b2','c1 / c2','d1 / d2','e1 / e2','f1 / f2'],{groupSize:3,ko:false});A.drawGroups(C,rnd);C.groupCourts={0:[1],1:[1]};
 let D=A.derive(S);const L=D.sched.list;assert(L.every(x=>x.court===1));
 const x=L[3];S.pins[x.gid]={c:2};D=A.derive(S);assert.strictEqual(D.sched.by[x.gid].court,2,'mudou de quadra');
 delete S.pins[x.gid];
 // troca: A fica no lugar de B e vice-versa
 D=A.derive(S);const a=D.sched.by[L[1].gid],b=D.sched.by[L[4].gid];
 S.pins[L[1].gid]={c:b.court,t:A.fmt(b.start)};S.pins[L[4].gid]={c:a.court,t:A.fmt(a.start)};
 D=A.derive(S);
 assert.strictEqual(D.sched.by[L[1].gid].start,b.start);assert.strictEqual(D.sched.by[L[1].gid].court,b.court);
 assert.strictEqual(D.sched.by[L[4].gid].start,a.start);assert.strictEqual(D.sched.by[L[4].gid].court,a.court);
 assert.strictEqual(D.sched.list.length,L.length);
 assert.deepStrictEqual(A.conflicts(D).filter(c=>c.type==='quadra'),[],'a troca não gera choque de quadra');
 console.log('troca de jogos ok');}

// ---------- 3) conflitos: mesmo atleta em dois jogos ao mesmo tempo ----------
{const S=fresh(2);
 const c1=mk(S,'c1','Misto',['João Silva / Maria','X1 / X2'],{groupSize:2,ko:false});
 const c2=mk(S,'c2','Masculino',['joão  silva / Pedro','Z1 / Z2'],{groupSize:2,ko:false});   // mesmo João (caixa/acento/espaços diferentes)
 A.drawGroups(c1,rnd);A.drawGroups(c2,rnd);
 let D=A.derive(S);
 const cf=A.conflicts(D).filter(c=>c.type==='atleta');
 assert.strictEqual(cf.length,1,'um conflito de atleta');assert(/João Silva/.test(cf[0].msg)&&/Misto/.test(cf[0].msg)&&/Masculino/.test(cf[0].msg),cf[0].msg);
 // resolvendo à mão: joga o jogo do masculino para depois
 S.pins['c2/G0.0.0']={t:'09:00'};D=A.derive(S);
 assert.deepStrictEqual(A.conflicts(D),[],'sem conflitos depois de reordenar');
 // dois jogos fixados na mesma quadra e hora -> conflito de quadra
 const S2=fresh(1);const k=mk(S2,'c1','A',['a1 / a2','b1 / b2','c1 / c2','d1 / d2'],{groupSize:4,ko:false});A.drawGroups(k,rnd);
 const g=A.derive(S2).sched.list;S2.pins[g[0].gid]={t:'10:00'};S2.pins[g[1].gid]={t:'10:05'};
 const q=A.conflicts(A.derive(S2)).filter(c=>c.type==='quadra');assert(q.length>=1,'sobreposição na mesma quadra detectada');
 console.log('conflitos ok');}

// ---------- 4) dupla retirada: W.O. automático ----------
{const S=fresh(2);const C=mk(S,'c1','A',['a1 / a2','b1 / b2','c1 / c2','d1 / d2'],{groupSize:4,ko:false});A.drawGroups(C,rnd);
 const gm=A.groupMatches(C);
 // um jogo da dupla t1 já foi jogado; os demais não
 const played=gm.find(m=>m.a==='t1'||m.b==='t1');C.results[played.id]=played.a==='t1'?{a:18,b:7}:{a:7,b:18};
 C.teams.find(t=>t.id==='t1').out=true;
 const n=A.autoWO(C);
 assert.strictEqual(n,2,'os 2 jogos restantes de t1 viram W.O.');
 assert.deepStrictEqual(C.results[played.id],played.a==='t1'?{a:18,b:7}:{a:7,b:18},'o jogo já jogado é preservado');
 gm.filter(m=>(m.a==='t1'||m.b==='t1')&&m!==played).forEach(m=>{const r=C.results[m.id];assert(r&&r.wo);assert.strictEqual(r.a>r.b,m.b==='t1','vence o adversário');assert.strictEqual(Math.max(r.a,r.b),18);assert.strictEqual(Math.min(r.a,r.b),0);});
 assert.strictEqual(A.autoWO(C),0,'idempotente');
 const st=A.standings(C,0);assert.strictEqual(st.find(r=>r.id==='t1').j,3,'t1 tem 3 jogos (1 jogado + 2 W.O.)');
 console.log('retirar dupla (grupos) ok');}

// ---------- 5) dupla retirada no mata-mata: avança sozinho ----------
{const S=fresh(2);const C=mk(S,'c1','A',Array.from({length:8},(_,i)=>'p'+(i+1)+' / q'+(i+1)),{groupSize:4,qualify:2});A.drawGroups(C,rnd);
 A.groupMatches(C).forEach((m,i)=>C.results[m.id]={a:18,b:i%9});A.createBracket(C);
 let ko=A.koMatches(C);const semi=ko.filter(m=>m.round===0&&!m.bye);assert.strictEqual(semi.length,2);
 const out=semi[0].a;C.teams.find(t=>t.id===out).out=true;
 let n=A.autoWO(C,{group:false});assert.strictEqual(n,1);
 ko=A.koMatches(C);const s0=ko.find(m=>m.id===semi[0].id);
 assert(s0.result&&s0.result.wo);assert.strictEqual(s0.winner,semi[0].b,'o adversário avança');
 // a final só fica conhecida quando a outra semi termina
 const s1=ko.find(m=>m.id===semi[1].id);C.results[s1.id]={a:18,b:3,ta:s1.a,tb:s1.b};
 ko=A.koMatches(C);const fin=ko.find(m=>!m.third&&m.round===1);assert(fin.a&&fin.b);
 // a dupla retirada, se chegasse à final, também perderia por W.O. (o 3º lugar envolve o perdedor da semi 1 = dupla retirada)
 const thr=ko.find(m=>m.third);assert.strictEqual(thr.a,out,'a dupla retirada vai para o 3º lugar');
 n=A.autoWO(C,{group:false});assert.strictEqual(n,1,'3º lugar vira W.O. para o adversário');
 const thr2=A.koMatches(C).find(m=>m.third);assert.strictEqual(thr2.winner,thr2.b);
 console.log('retirar dupla (mata-mata) ok');}

console.log('MANUAL OK');

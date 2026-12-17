/* Lógica pura do torneio (sem DOM): sorteio, classificação, chaveamento e agenda por quadra.
   Funciona no navegador (script clássico) e no Node (require), para poder ser testada. */
const DEFAULT_CFG={name:'Torneio de Futevôlei',courts:2,start:'08:00',gap:0,rest:0};
function newCat(id,name,o){return{id,name,teams:[],nextId:1,groupSize:4,qualify:2,qualMode:'group',target:8,third:true,ko:true,dur:15,notBefore:'',groups:null,results:{},bracket:null,groupCourts:{},koCourts:null,koRoundCourts:{},...(o||{})};}
function newState(){return{v:2,cfg:{...DEFAULT_CFG},cats:[newCat('c1','Categoria 1')],nextCat:2,cur:'c1',overrides:{},pins:{},pub:null,id:'',owner:'',at:0};}
/* ---- SEGURANÇA: todo estado que entra no sistema (aparelho, backup, nuvem, página pública) passa por sanitizeState.
   Ele reconstrói o estado só com os campos conhecidos (lista permitida) e valores seguros: ids em [A-Za-z0-9_.-], números como
   números dentro de limites, horários HH:MM, textos sem caracteres de controle e com tamanho máximo. Assim, um backup ou um torneio
   publicado por outra pessoa não consegue injetar HTML/JS nem estourar o navegador, mesmo que algum ponto da tela esqueça de escapar. ---- */
const SAFE_ID_RE=/[^A-Za-z0-9_.-]/g,MATCH_ID_RE=/^(G\d{1,3}\.\d{1,3}\.\d{1,3}|K\d{1,2}\.\d{1,4}|K3rd)$/,KEY_RE=/^[A-Za-z0-9_.-]{1,64}\/(G\d{1,3}\.\d{1,3}\.\d{1,3}|K\d{1,2}\.\d{1,4}|K3rd)$/;
const sanId=(x,fb)=>{const v=String(x==null?'':x).replace(SAFE_ID_RE,'_').slice(0,64);return v||(fb==null?'':fb);};
const CTRL_RE=new RegExp('['+String.fromCharCode(0)+'-'+String.fromCharCode(31)+String.fromCharCode(127)+String.fromCharCode(8232)+String.fromCharCode(8233)+']','g');
const sanStr=(x,max)=>String(x==null?'':x).replace(CTRL_RE,' ').slice(0,max);
const sanInt=(x,def,lo,hi)=>{const n=Math.trunc(Number(x));return Number.isFinite(n)?Math.min(hi,Math.max(lo,n)):def;};
const sanTime=(x,def)=>/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(x))?String(x):def;
const sanList=(a,lo,hi,max)=>(Array.isArray(a)?a:[]).slice(0,max).map(v=>sanInt(v,NaN,lo,hi)).filter(Number.isFinite);
const isObj=o=>o&&typeof o==='object'&&!Array.isArray(o);
function sanitizeCat(c,used){
  c=isObj(c)?c:{};
  let id=sanId(c.id,'c'),k=1;while(used.has(id))id=sanId(c.id,'c')+'_'+(k++);used.add(id);
  const teams=(Array.isArray(c.teams)?c.teams:[]).slice(0,1000).map(t=>{t=isObj(t)?t:{};const o={id:sanId(t.id,'t'),name:sanStr(t.name,120)};if(t.out)o.out=true;return o;});
  const groups=Array.isArray(c.groups)?c.groups.slice(0,200).map(g=>{g=isObj(g)?g:{};return{name:sanStr(g.name,8),teams:(Array.isArray(g.teams)?g.teams:[]).slice(0,1000).map(x=>sanId(x,'t'))};}):null;
  /* consistência: grupos só citam duplas que existem; sem dupla existente o grupo some */
  const tid=new Set(teams.map(t=>t.id));
  let grp=groups;
  if(grp){grp.forEach(g=>{g.teams=g.teams.filter(x=>tid.has(x));});grp=grp.filter(g=>g.teams.length);if(!grp.length)grp=null;}
  const results={};
  if(isObj(c.results))Object.keys(c.results).slice(0,20000).forEach(k=>{
    if(!MATCH_ID_RE.test(k))return;const r=c.results[k];if(!isObj(r))return;
    const o={a:sanInt(r.a,0,0,999),b:sanInt(r.b,0,0,999)};
    if(r.wo)o.wo=true;if(r.ta!=null)o.ta=sanId(r.ta,'t');if(r.tb!=null)o.tb=sanId(r.tb,'t');
    results[k]=o;
  });
  let bracket=null;
  if(isObj(c.bracket)){
    const size=sanInt(c.bracket.size,0,2,256);
    if(size&&(size&(size-1))===0){
      const slots=Array.from({length:size},(_,i)=>{const v=(Array.isArray(c.bracket.slots)?c.bracket.slots:[])[i];return v==null?null:sanId(v,'t');});
      /* a chave só vale se citar duplas que existem; a disputa de 3º lugar só existe em chave de 4 ou mais */
      if(grp&&slots.every(x=>x==null||tid.has(x)))bracket={size,slots,n:Math.min(size,sanInt(c.bracket.n,2,2,256)),third:!!c.bracket.third&&size>=4};
    }
  }
  const groupCourts={};
  if(isObj(c.groupCourts))Object.keys(c.groupCourts).slice(0,200).forEach(k=>{if(/^\d{1,3}$/.test(k))groupCourts[k]=sanList(c.groupCourts[k],1,50,50);});
  const koRoundCourts={};
  if(isObj(c.koRoundCourts))Object.keys(c.koRoundCourts).slice(0,20).forEach(k=>{if(/^(T|\d{1,2})$/.test(k))koRoundCourts[k]=sanList(c.koRoundCourts[k],1,50,50);});
  return newCat(id,sanStr(c.name,120)||'Categoria',{
    teams,nextId:sanInt(c.nextId,teams.length+1,1,1000000),groupSize:sanInt(c.groupSize,4,2,64),qualify:sanInt(c.qualify,2,1,64),
    qualMode:['group','best','overall'].includes(c.qualMode)?c.qualMode:'group',target:sanInt(c.target,8,2,512),
    third:c.third!==false,ko:c.ko!==false,dur:sanInt(c.dur,15,1,600),notBefore:sanTime(c.notBefore,''),
    groups:grp,results,bracket,groupCourts,koCourts:Array.isArray(c.koCourts)?sanList(c.koCourts,1,50,50):null,koRoundCourts
  });
}
function sanitizeState(s){
  s=isObj(s)?s:{};const cfg=isObj(s.cfg)?s.cfg:{},used=new Set();
  let cats=(Array.isArray(s.cats)?s.cats:[]).slice(0,100).map(c=>sanitizeCat(c,used));
  if(!cats.length)cats=[newCat('c1','Categoria 1')];
  const cur=sanId(s.cur,'');
  const overrides={},pins={};
  if(isObj(s.overrides))Object.keys(s.overrides).slice(0,20000).forEach(k=>{if(KEY_RE.test(k)&&/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(s.overrides[k])))overrides[k]=String(s.overrides[k]);});
  if(isObj(s.pins))Object.keys(s.pins).slice(0,20000).forEach(k=>{
    const p=s.pins[k];if(!KEY_RE.test(k)||!isObj(p))return;
    const o={};if(p.c!=null){const c=sanInt(p.c,0,1,50);if(c)o.c=c;}if(p.t!=null&&/^([01]?\d|2[0-3]):[0-5]\d$/.test(String(p.t)))o.t=String(p.t);
    if(o.c||o.t)pins[k]=o;
  });
  const pub=isObj(s.pub)?{on:!!s.pub.on,...(s.pub.id!=null?{id:sanId(s.pub.id,'')}:{})}:null;
  return{v:2,id:sanId(s.id,''),owner:sanId(s.owner,''),at:Number.isFinite(+s.at)?+s.at:0,
    cfg:{name:sanStr(cfg.name,120)||DEFAULT_CFG.name,courts:sanInt(cfg.courts,2,1,50),start:sanTime(cfg.start,'08:00'),gap:sanInt(cfg.gap,0,0,600),rest:sanInt(cfg.rest,0,0,600)},
    cats,nextCat:sanInt(s.nextCat,cats.length+1,1,1000000),cur:cats.some(c=>c.id===cur)?cur:cats[0].id,overrides,pins,pub};
}
/* Primeiro valida, depois usa: estado v2 vai direto ao validador (nunca lê campos antes de validar); só o formato antigo (v1) passa pela conversão. */
function migrate(s){
  if(isObj(s)&&s.v===2&&Array.isArray(s.cats)&&s.cats.length)return sanitizeState(s);
  return sanitizeState(migrateRaw(s));
}
function migrateRaw(s){
  const b=newState();
  if(s&&s.v===2&&Array.isArray(s.cats)&&s.cats.length)return{...b,...s,cfg:{...b.cfg,...(s.cfg||{})},cats:s.cats.map(c=>newCat(c.id,c.name,c))};
  if(s&&Array.isArray(s.teams)){
    const c=s.cfg||{};
    const cat=newCat('c1','Categoria 1',{teams:s.teams,nextId:s.nextId||1,groupSize:c.groupSize||4,qualify:c.qualify||2,third:c.third!==false,dur:c.dur||15,groups:s.groups||null,results:s.results||{},bracket:s.bracket||null});
    return{...b,cfg:{...b.cfg,name:c.name||b.cfg.name,courts:c.courts||2,start:c.start||'08:00',gap:c.gap!=null?c.gap:0},cats:[cat],cur:'c1',nextCat:2,overrides:{}};
  }
  return b;
}
function toMin(s){const m=/^(\d{1,2}):(\d{2})$/.exec(s||'');return m?(+m[1])*60+(+m[2]):480;}
function fmt(min){min=((Math.round(min)%1440)+1440)%1440;return String(Math.floor(min/60)).padStart(2,'0')+':'+String(min%60).padStart(2,'0');}
function gname(i){return i<26?String.fromCharCode(65+i):'G'+(i+1);}
function teamMap(C){const m={};C.teams.forEach(t=>m[t.id]=t);return m;}
function groupLayout(n,size){
  if(n<2)return[];
  size=Math.max(2,size|0);
  const g=Math.ceil(n/size),base=Math.floor(n/g),extra=n%g;
  return Array.from({length:g},(_,i)=>base+(i<extra?1:0));
}
function shuffle(arr,rnd=Math.random){const a=arr.slice();for(let i=a.length-1;i>0;i--){const j=Math.floor(rnd()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a;}
function clearOverrides(S,C){[S.overrides,S.pins||{}].forEach(o=>Object.keys(o).forEach(k=>{if(k.startsWith(C.id+'/'))delete o[k];}));}
function drawGroups(C,rnd){
  const sizes=groupLayout(C.teams.length,C.groupSize);
  const ids=shuffle(C.teams.map(t=>t.id),rnd);
  let p=0;
  C.groups=sizes.map((sz,i)=>{const t=ids.slice(p,p+sz);p+=sz;return{name:gname(i),teams:t};});
  C.results={};C.bracket=null;
}
function groupMatches(C){
  const out=[];
  (C.groups||[]).forEach((g,gi)=>{
    let arr=g.teams.slice();if(arr.length%2)arr.push(null);
    const n=arr.length;
    for(let r=0;r<n-1;r++){
      for(let k=0;k<n/2;k++){const a=arr[k],b=arr[n-1-k];if(a&&b)out.push({id:`G${gi}.${r}.${k}`,phase:'group',group:gi,round:r,a,b});}
      arr=[arr[0],arr[n-1],...arr.slice(1,n-1)];
    }
  });
  return out;
}
function standings(C,gi){
  const tm=teamMap(C),g=C.groups[gi],rows={},res=[],games=[];
  g.teams.forEach(id=>rows[id]={id,name:tm[id].name,j:0,v:0,d:0,pp:0,pc:0,sp:0});
  groupMatches(C).filter(m=>m.group===gi).forEach(m=>{
    const r=C.results[m.id];if(!r)return;
    const A=rows[m.a],B=rows[m.b];
    A.j++;B.j++;A.pp+=r.a;A.pc+=r.b;B.pp+=r.b;B.pc+=r.a;
    games.push({a:m.a,b:m.b,pa:r.a,pb:r.b});
    if(r.a>r.b){A.v++;B.d++;res.push([m.a,m.b]);}else{B.v++;A.d++;res.push([m.b,m.a]);}
  });
  const list=Object.values(rows);list.forEach(r=>r.sp=r.pp-r.pc);
  /* Desempate: vitórias › saldo › confronto direto › pontos pró.
     Confronto direto entre as duplas empatadas (mini-ranking só com os jogos entre elas: vitórias, depois saldo). */
  list.sort((a,b)=>b.v-a.v||b.sp-a.sp||a.name.localeCompare(b.name,'pt'));
  const out=[];
  for(let i=0;i<list.length;){
    let j=i+1;while(j<list.length&&list[j].v===list[i].v&&list[j].sp===list[i].sp)j++;
    const blk=list.slice(i,j);
    if(blk.length>1){
      const ids=new Set(blk.map(r=>r.id)),mini={};
      blk.forEach(r=>mini[r.id]={v:0,sp:0});
      games.forEach(x=>{if(!ids.has(x.a)||!ids.has(x.b))return;mini[x.a].sp+=x.pa-x.pb;mini[x.b].sp+=x.pb-x.pa;mini[x.pa>x.pb?x.a:x.b].v++;});
      blk.sort((a,b)=>mini[b.id].v-mini[a.id].v||mini[b.id].sp-mini[a.id].sp||b.pp-a.pp||a.name.localeCompare(b.name,'pt'));
    }
    out.push(...blk);i=j;
  }
  out.forEach((r,i)=>r.pos=i+1);
  return out;
}
function groupsDone(C){const gm=groupMatches(C);return gm.length>0&&gm.every(m=>C.results[m.id]);}
/* Ranking entre grupos. Com grupos de tamanhos diferentes, descarta os confrontos contra as duplas
   que ficaram abaixo do tamanho do menor grupo (jogos equivalentes); compara por aproveitamento. */
function crossRank(C){
  if(!C.groups)return[];
  const sizes=C.groups.map(g=>g.teams.length),minS=Math.min(...sizes),unequal=sizes.some(s=>s!==minS),out=[];
  C.groups.forEach((g,gi)=>{
    const st=standings(C,gi),pos={},rows={};
    st.forEach(r=>{pos[r.id]=r.pos;rows[r.id]={id:r.id,name:r.name,group:gi,pos:r.pos,j:0,v:0,pp:0,pc:0};});
    groupMatches(C).filter(m=>m.group===gi).forEach(m=>{
      const r=C.results[m.id];if(!r)return;
      const add=(me,op,pf,pa)=>{if(unequal&&pos[op]>minS)return;const x=rows[me];x.j++;x.pp+=pf;x.pc+=pa;if(pf>pa)x.v++;};
      add(m.a,m.b,r.a,r.b);add(m.b,m.a,r.b,r.a);
    });
    Object.values(rows).forEach(x=>{x.sp=x.pp-x.pc;x.apr=x.j?x.v/x.j:0;x.spj=x.j?x.sp/x.j:0;x.ppj=x.j?x.pp/x.j:0;out.push(x);});
  });
  out.sort((a,b)=>b.apr-a.apr||b.spj-a.spj||b.ppj-a.ppj||a.pos-b.pos||a.name.localeCompare(b.name,'pt'));
  return out;
}
/* modos: 'group' (N por grupo) | 'best' (N por grupo + melhores colocados seguintes até completar o total) | 'overall' (ranking geral) */
function qualPlan(C,sizes){
  sizes=sizes||(C.groups?C.groups.map(g=>g.teams.length):groupLayout(C.teams.length,C.groupSize));
  const N=sizes.reduce((a,b)=>a+b,0),mode=C.qualMode||'group';
  const direct=mode==='overall'?0:sizes.reduce((a,sz)=>a+Math.min(C.qualify,sz),0);
  let total=direct,wild=0;
  if(mode==='best'){total=Math.min(N,Math.max(direct,C.target|0));wild=total-direct;}
  else if(mode==='overall')total=Math.min(N,Math.max(2,C.target|0));
  return{mode,sizes,N,direct,wild,total};
}
function qualView(C){
  const plan=qualPlan(C);
  if(!C.groups)return{plan,q:[],list:[],cut:0};
  const rank=crossRank(C),idx={},byId={};
  rank.forEach((r,i)=>{idx[r.id]=i;byId[r.id]=r;});
  if(plan.mode==='overall'){
    const q=rank.slice(0,plan.total).map(r=>({...r,wild:false}));
    return{plan,q,list:rank,cut:plan.total};
  }
  const direct=[];
  C.groups.forEach((g,gi)=>standings(C,gi).slice(0,Math.min(C.qualify,g.teams.length)).forEach(r=>direct.push({...byId[r.id],wild:false})));
  const dset=new Set(direct.map(r=>r.id));
  let wild=[],list=[];
  if(plan.mode==='best'&&plan.wild>0){
    list=rank.filter(r=>!dset.has(r.id)).sort((a,b)=>a.pos-b.pos||idx[a.id]-idx[b.id]);
    wild=list.slice(0,plan.wild).map(r=>({...r,wild:true}));
  }
  const q=[...direct,...wild].sort((a,b)=>a.pos-b.pos||idx[a.id]-idx[b.id]);
  return{plan,q,list,cut:wild.length};
}
function qualified(C){return qualView(C).q;}
function bracketOrder(size){let o=[1,2];while(o.length<size){const m=o.length*2+1,n=[];for(const s of o)n.push(s,m-s);o=n;}return o;}
function fixConflicts(slots,grp){
  const conf=s=>{let c=0;for(let i=0;i<s.length;i+=2)if(s[i]!=null&&s[i+1]!=null&&grp[s[i]]===grp[s[i+1]])c++;return c;};
  let best=conf(slots),improved=true,guard=0;
  while(best>0&&improved&&guard++<50){
    improved=false;
    outer:for(let i=1;i<slots.length;i+=2){
      if(slots[i]==null||slots[i-1]==null)continue;
      for(let j=1;j<slots.length;j+=2){
        if(j===i||slots[j]==null||slots[j-1]==null)continue;
        const t=slots.slice();[t[i],t[j]]=[t[j],t[i]];
        const c=conf(t);
        if(c<best){slots=t;best=c;improved=true;break outer;}
      }
    }
  }
  return slots;
}
/* Calcula a chave (tamanho e posições) a partir dos classificados atuais, sem gravar. */
function bracketSlots(C){
  const q=qualified(C),N=q.length;
  if(N<2)throw new Error('Poucas duplas classificadas');
  let size=2;while(size<N)size*=2;
  const grp={};q.forEach(x=>grp[x.id]=x.group);
  let slots=bracketOrder(size).map(s=>s<=N?q[s-1].id:null);
  slots=fixConflicts(slots,grp);
  return{size,slots,n:N};
}
function createBracket(C){
  const b=bracketSlots(C);
  C.bracket={...b,third:!!C.third&&b.n>=4};
}
function koMatches(C){
  const b=C.bracket;if(!b)return[];
  const R=Math.log2(b.size),ms=[],by={};
  const code=r=>{const d=R-1-r;return d===0?'F':d===1?'SF':d===2?'QF':d===3?'OF':'R'+(r+1);};
  const rname=r=>{const d=R-1-r;return d===0?'Final':d===1?'Semifinal':d===2?'Quartas de final':d===3?'Oitavas de final':'Fase '+(r+1);};
  const push=m=>{ms.push(m);by[m.id]=m;};
  for(let r=0;r<R;r++){const n=b.size/2**(r+1);for(let i=0;i<n;i++)push({id:`K${r}.${i}`,phase:'ko',round:r,idx:i,rname:rname(r),label:r===R-1?'Final':code(r)+(i+1),tag:r===R-1?'Final':rname(r)+' '+(i+1)});}
  if(b.third)push({id:'K3rd',phase:'ko',third:true,round:R-1,idx:0,rname:'Final',label:'3º lugar',tag:'Disputa de 3º lugar'});
  for(const m of ms){
    if(m.third){const s0=by[`K${R-2}.0`],s1=by[`K${R-2}.1`];m.a=s0.loser||null;m.b=s1.loser||null;m.aSrc='Perd. '+s0.label;m.bSrc='Perd. '+s1.label;m.feeders=[s0.id,s1.id];}
    else if(m.round===0){m.a=b.slots[2*m.idx]||null;m.b=b.slots[2*m.idx+1]||null;m.feeders=[];}
    else{const p0=by[`K${m.round-1}.${2*m.idx}`],p1=by[`K${m.round-1}.${2*m.idx+1}`];m.a=p0.winner||null;m.b=p1.winner||null;m.aSrc='Venc. '+p0.label;m.bSrc='Venc. '+p1.label;m.feeders=[p0.id,p1.id];}
    m.bye=m.round===0&&!m.third&&((m.a==null)!==(m.b==null));
    const r=C.results[m.id];
    m.result=(r&&m.a&&m.b&&r.ta===m.a&&r.tb===m.b)?r:null;
    if(m.bye)m.winner=m.a||m.b;
    else if(m.result){const aw=m.result.a>m.result.b;m.winner=aw?m.a:m.b;m.loser=aw?m.b:m.a;}
  }
  ms.forEach(m=>{m.feeders=(m.feeders||[]).filter(id=>!by[id].bye);});
  return ms;
}
/* Chave PREVISTA: enquanto a fase de grupos não termina (não há chave real), o mata-mata já ocupa a agenda
   com o formato esperado pelo critério de classificação (ex.: 8 classificados = 4 quartas + 2 semis + final + 3º lugar).
   Os "slots" são marcadores '#n' (n-ésimo classificado); os ids dos jogos são os mesmos da chave real. */
function provBracket(C){
  if(C.ko===false||C.bracket||!C.groups)return null;
  const N=qualPlan(C).total;
  if(N<2)return null;
  let size=2;while(size<N)size*=2;
  return{size,slots:bracketOrder(size).map(s=>s<=N?'#'+s:null),n:N,third:!!C.third&&N>=4,prov:true};
}
function koAll(C){const b=C.ko===false?null:(C.bracket||provBracket(C));return b?koMatches({...C,bracket:b}):[];}
/* quadras permitidas: kind 'g' (grupo g) ou 'k' (mata-mata) */
function courtList(S,C,kind,g){
  const n=Math.max(1,S.cfg.courts|0);
  let l=(kind==='g'?C.groupCourts[g]:C.koCourts)||[];
  l=l.filter(c=>c>=1&&c<=n);
  return l.length?l:Array.from({length:n},(_,i)=>i+1);
}
/* Quadras do mata-mata POR FASE. A fase é contada a partir da final (assim vale para qualquer tamanho de chave):
   '0' = final, '1' = semifinal, '2' = quartas, '3' = oitavas...; 'T' = disputa de 3º lugar.
   C.koRoundCourts[fase] (opcional) sobrepõe a escolha geral C.koCourts. */
function koPhaseKey(m,R){return m.third?'T':String(R-1-m.round);}
function koCourtsByKey(S,C,key){
  const n=Math.max(1,S.cfg.courts|0),o=((C.koRoundCourts||{})[key]||[]).filter(c=>c>=1&&c<=n);
  return o.length?o:courtList(S,C,'k');
}
function koCourtsFor(S,C,m,R){return koCourtsByKey(S,C,koPhaseKey(m,R));}
/* Fases existentes (da primeira à final; 3º lugar por último), com o nº de jogos de cada uma (sem folgas). */
function koPhases(C){
  const all=koAll(C);if(!all.length)return[];
  const R=Math.max(...all.filter(m=>!m.third).map(m=>m.round))+1,out=[];
  for(let r=0;r<R;r++){
    const l=all.filter(m=>!m.third&&m.round===r&&!m.bye);
    if(l.length)out.push({key:String(R-1-r),name:all.find(m=>!m.third&&m.round===r).rname,n:l.length});
  }
  if(all.some(m=>m.third&&!m.bye))out.push({key:'T',name:'Disputa de 3º lugar',n:1});
  return out;
}
function autoCourts(S,C){
  const nC=Math.max(1,S.cfg.courts|0),G=(C.groups||[]).length;
  if(!G)return;
  C.groupCourts={};
  if(G>=nC){for(let g=0;g<G;g++)C.groupCourts[g]=[g%nC+1];}
  else{for(let g=0;g<G;g++)C.groupCourts[g]=[];for(let c=0;c<nC;c++)C.groupCourts[Math.floor(c*G/nC)].push(c+1);}
}
/* Agenda global: categorias na ordem da lista; cada jogo vai para a quadra permitida que dá o menor horário de início */
function schedule(S){
  const dayStart=toMin(S.cfg.start),gap=Math.max(0,+S.cfg.gap||0),rest=Math.max(0,+S.cfg.rest||0),nC=Math.max(1,S.cfg.courts|0);
  const floorOf=C=>C.notBefore?toMin(C.notBefore):0;
  let T;
  /* cada quadra guarda seus intervalos ocupados [início, fim+intervalo); um jogo entra no primeiro
     buraco em que cabe, então quadras liberadas no meio do dia (ex.: mata-mata em menos quadras)
     podem ser usadas por outra categoria. */
  const fresh=()=>({busy:Array.from({length:nC+1},()=>[]),tf:{},end:{},ge:{}});
  const fit=(c,s,dur)=>{
    for(const iv of T.busy[c]){if(s<iv.e&&s+dur+gap>iv.s)s=iv.e;}
    return s;
  };
  const startFor=(it,c,useOv)=>{
    const C=it.C;let s=Math.max(dayStart,floorOf(C));
    if(it.phase==='group'){s=Math.max(s,T.tf[C.id+':'+it.a]||0,T.tf[C.id+':'+it.b]||0);}
    else{
      if(it.round===0&&!it.third&&T.ge[C.id]!=null)s=Math.max(s,T.ge[C.id]+rest);
      for(const d of it.deps)s=Math.max(s,(T.end[d]||0)+rest);
    }
    if(useOv){const o=S.overrides[it.gid];if(o)s=Math.max(s,toMin(o));}
    return fit(c,s,it.dur);
  };
  const commit=(it,c,s,reserved)=>{
    const e=s+it.dur;if(!reserved){T.busy[c].push({s,e:e+gap});T.busy[c].sort((x,y)=>x.s-y.s);}T.end[it.gid]=e;
    if(it.phase==='group'){T.tf[it.C.id+':'+it.a]=e+rest;T.tf[it.C.id+':'+it.b]=e+rest;T.ge[it.C.id]=Math.max(T.ge[it.C.id]||0,e);}
    return e;
  };
  const plan=[];
  T=fresh();
  S.cats.forEach(C=>{
    const dur=Math.max(1,+C.dur||15);
    let rem=groupMatches(C).map((m,i)=>({...m,C,dur,i,gid:C.id+'/'+m.id,courts:courtList(S,C,'g',m.group),deps:[]}));
    while(rem.length){
      const left={};rem.forEach(m=>left[m.group]=(left[m.group]||0)+1);
      let best=null;
      for(const it of rem)for(const c of it.courts){
        const s=startFor(it,c,false),key=[s,it.group,it.round,-left[it.group],it.i,c];
        if(!best||cmp(key,best.key)<0)best={it,c,s,key};
      }
      commit(best.it,best.c,best.s);plan.push({it:best.it,court:best.c});
      rem=rem.filter(m=>m!==best.it);
    }
    const kall=koAll(C),KR=kall.length?Math.max(...kall.filter(m=>!m.third).map(m=>m.round))+1:0;
    const ko=kall.filter(m=>!m.bye).sort((a,b)=>a.round-b.round||(a.third?-1:0)-(b.third?-1:0)||a.idx-b.idx);
    ko.forEach((m,i)=>{
      const it={...m,C,dur,i,gid:C.id+'/'+m.id,courts:koCourtsFor(S,C,m,KR),deps:m.feeders.map(f=>C.id+'/'+f)};
      let best=null;
      for(const c of it.courts){const s=startFor(it,c,false);if(!best||s<best.s)best={c,s};}
      commit(it,best.c,best.s);plan.push({it,court:best.c});
    });
  });
  T=fresh();
  const by={},list=[],range={};
  /* Ordem manual: S.pins[gid]={c:quadra, t:'HH:MM'}. Com horário (t) o jogo fica exatamente ali (pode ser mais cedo
     que o automático) e reserva a quadra antes dos demais; só com quadra (c) ele muda de quadra e se encaixa no 1º buraco. */
  const pins=S.pins||{};
  const PL=plan.map(p=>{const pn=pins[p.it.gid]||null;return{p,pn,court:pn&&pn.c>=1&&pn.c<=nC?pn.c:p.court,fixed:!!(pn&&pn.t)};});
  PL.forEach(x=>{if(x.fixed){const s0=toMin(x.pn.t);T.busy[x.court].push({s:s0,e:s0+x.p.it.dur+gap});}});
  T.busy.forEach(a=>a.sort((x,y)=>x.s-y.s));
  PL.forEach(({p,pn,court,fixed})=>{
    const s=fixed?toMin(pn.t):startFor(p.it,court,true),e=commit(p.it,court,s,fixed),cid=p.it.C.id;
    by[p.it.gid]={court,start:s,end:e,cat:cid};
    list.push({gid:p.it.gid,court,start:s,end:e,cat:cid});
    const r=range[cid]||(range[cid]={start:s,end:e});r.start=Math.min(r.start,s);r.end=Math.max(r.end,e);
  });
  list.sort((a,b)=>a.start-b.start||a.court-b.court);
  return{by,list,range,start:list.length?Math.min(...list.map(x=>x.start)):null,end:list.length?Math.max(...list.map(x=>x.end)):null};
}
/* Dupla retirada (t.out): os jogos que faltam viram W.O. (18x0) para o adversário.
   opts.group / opts.ko (padrão: ambos). No mata-mata repete até não surgir mais confronto com dupla retirada. */
function autoWO(C,opts){
  opts=opts||{};const doG=opts.group!==false,doK=opts.ko!==false;
  const out=new Set(C.teams.filter(t=>t.out).map(t=>t.id));
  if(!out.size||!C.groups)return 0;
  let n=0;
  const wo=(id,m,ko)=>{const ao=out.has(m.a),bo=out.has(m.b);if(ao===bo)return false;const r={a:ao?0:18,b:ao?18:0,wo:true};if(ko){r.ta=m.a;r.tb=m.b;}C.results[id]=r;return true;};
  if(doG)groupMatches(C).forEach(m=>{if(!C.results[m.id]&&wo(m.id,m,false))n++;});
  if(doK&&C.bracket){
    for(let guard=0,again=true;again&&guard<12;guard++){again=false;
      koMatches(C).forEach(m=>{if(m.bye||m.result||!m.a||!m.b)return;if(wo(m.id,m,true)){n++;again=true;}});}
  }
  return n;
}
const _cn=s=>String(s==null?'':s).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\s+/g,' ').trim();
/* Conflitos na agenda (úteis quando se ajusta a ordem à mão): mesmo atleta em dois jogos ao mesmo tempo, dois jogos na
   mesma quadra ao mesmo tempo e jogo do mata-mata começando antes de o jogo que o alimenta terminar. */
function conflicts(D){
  const out=[],L=D.sched.list,info=D.info;
  const lb=gid=>info[gid].catName+' · '+info[gid].tag;
  const byP={},byC={};
  L.forEach(x=>{
    (byC[x.court]=byC[x.court]||[]).push(x);
    const m=info[x.gid];if(m.prov||!m.known)return;
    const seen=new Map();
    [m.aName,m.bName].forEach(n=>String(n).split('/').forEach(p=>{const k=_cn(p);if(k&&!seen.has(k))seen.set(k,p.trim());}));
    seen.forEach((orig,k)=>{(byP[k]=byP[k]||{orig,l:[]}).l.push(x);});
  });
  const overl=(a,f)=>{a.sort((x,y)=>x.start-y.start);for(let i=0;i<a.length;i++)for(let j=i+1;j<a.length&&a[j].start<a[i].end;j++)f(a[i],a[j]);};
  Object.values(byP).forEach(({orig,l})=>overl(l,(x,y)=>out.push({type:'atleta',a:x.gid,b:y.gid,at:y.start,msg:orig+' está em dois jogos ao mesmo tempo ('+fmt(y.start)+'): '+lb(x.gid)+' e '+lb(y.gid)})));
  Object.entries(byC).forEach(([ct,l])=>overl(l,(x,y)=>out.push({type:'quadra',a:x.gid,b:y.gid,at:y.start,msg:'Dois jogos na Quadra '+ct+' ao mesmo tempo ('+fmt(y.start)+'): '+lb(x.gid)+' e '+lb(y.gid)})));
  L.forEach(x=>{(info[x.gid].feeders||[]).forEach(f=>{const fx=D.sched.by[info[x.gid].cat+'/'+f];if(fx&&x.start<fx.end)out.push({type:'dep',a:x.gid,b:info[x.gid].cat+'/'+f,at:x.start,msg:lb(x.gid)+' começa antes de '+lb(info[x.gid].cat+'/'+f)+' terminar'});});});
  return out;
}
function cmp(a,b){for(let i=0;i<a.length;i++){if(a[i]!==b[i])return a[i]-b[i];}return 0;}
function derive(S){
  const info={},ko={};
  S.cats.forEach(C=>{
    const tm=teamMap(C),nm=id=>id?(id[0]==='#'?id.slice(1)+'º classificado':(tm[id]?tm[id].name:'?')):null;
    groupMatches(C).forEach(m=>{
      const r=C.results[m.id]||null,gid=C.id+'/'+m.id;
      info[gid]={...m,gid,lid:m.id,cat:C.id,catName:C.name,tag:'Grupo '+C.groups[m.group].name,aName:nm(m.a),bName:nm(m.b),result:r,done:!!r,known:true,winner:r?(r.a>r.b?m.a:m.b):null};
    });
    const prov=!C.bracket,kl=koAll(C);
    ko[C.id]=prov?[]:kl;
    kl.forEach(m=>{const gid=C.id+'/'+m.id;info[gid]={...m,gid,lid:m.id,cat:C.id,catName:C.name,tag:prov?m.tag+' (previsto)':m.tag,prov,aName:nm(m.a)||m.aSrc||'A definir',bName:nm(m.b)||m.bSrc||'A definir',done:!!m.result||m.bye,known:!prov&&!!(m.a&&m.b)};});
  });
  return{info,ko,sched:schedule(S)};
}

if(typeof module!=='undefined'&&module.exports){module.exports={newCat,newState,migrate,sanitizeState,toMin,fmt,gname,teamMap,groupLayout,shuffle,clearOverrides,drawGroups,groupMatches,standings,groupsDone,crossRank,qualPlan,qualView,qualified,bracketOrder,fixConflicts,bracketSlots,createBracket,provBracket,koAll,koMatches,courtList,koPhaseKey,koCourtsByKey,koCourtsFor,koPhases,autoCourts,schedule,cmp,derive,autoWO,conflicts,DEFAULT_CFG};}

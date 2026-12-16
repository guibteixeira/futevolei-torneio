/* Segurança do estado: tudo que entra no sistema (aparelho, backup, nuvem, página pública) passa por migrate() → sanitizeState().
   1) estado legítimo NÃO muda; 2) campos hostis NÃO passam; 3) dados corrompidos/aleatórios NÃO derrubam o sistema. */
const assert=require('assert');
const A=require('../src/core.js');
let seed=+process.env.FUZZ_SEED||42;const rnd=()=>{seed=(seed*16807)%2147483647;return seed/2147483647;};
const clone=o=>JSON.parse(JSON.stringify(o));

// ---------- um estado completo e legítimo ----------
function legit(){
  const s=A.newState();s.id='abc123def456';s.owner='uid9X';s.at=1234567890123;s.cfg={name:'Open 2026',courts:3,start:'08:30',gap:2,rest:5};
  const c1=s.cats[0];c1.name='Misto';for(let i=1;i<=8;i++)c1.teams.push({id:'t'+i,name:'Ana'+i+' / Bia'+i});c1.nextId=9;c1.groupSize=4;c1.qualify=2;
  A.drawGroups(c1,rnd);A.autoCourts(s,c1);
  A.groupMatches(c1).forEach((m,i)=>{c1.results[m.id]=i===2?{a:18,b:0,wo:true}:{a:18,b:i%9};});
  A.createBracket(c1);
  const k=A.koMatches(c1).find(m=>m.round===0&&!m.bye);c1.results[k.id]={a:18,b:7,ta:k.a,tb:k.b};
  c1.koRoundCourts={'1':[1,2],T:[2]};c1.koCourts=[1,2,3];c1.teams[1].out=true;c1.notBefore='09:00';c1.qualMode='best';c1.target=4;
  const c2=A.newCat('c2','Masculino',{ko:false,dur:20});['Zeca / Tito','Nando / Vitor'].forEach((n,i)=>c2.teams.push({id:'t'+(i+1),name:n}));c2.nextId=3;
  s.cats.push(c2);s.nextCat=3;A.drawGroups(c2,rnd);
  s.overrides={'c1/G0.0.0':'09:00'};s.pins={'c2/G0.0.0':{c:2,t:'08:30'},'c1/G0.1.0':{c:3}};s.pub={on:true};s.cur='c2';
  return s;
}

// ---------- 1) estado legítimo atravessa o validador sem mudar ----------
{const s=clone(legit());
 assert.deepStrictEqual(A.migrate(clone(s)),s,'estado legítimo precisa sair idêntico');
 assert.deepStrictEqual(A.migrate(A.migrate(clone(s))),s,'idempotente');
 // estado antigo (v1) também passa e vira estado válido
 const old={cfg:{name:'X',courts:3,dur:20,gap:7,start:'09:00',groupSize:4,qualify:2,third:true},teams:[{id:'t1',name:'a'},{id:'t2',name:'b'}],nextId:3,groups:null,results:{},overrides:{},bracket:null};
 const m=A.migrate(old);assert.strictEqual(m.cats[0].teams.length,2);assert.strictEqual(m.cfg.courts,3);assert.doesNotThrow(()=>A.derive(m));
 console.log('estado legítimo intacto ok');}

// ---------- 2) campos hostis NÃO passam ----------
const PAY='"><img src=x onerror=window.__xss=1><svg/onload=1>\'`</textarea><script>alert(1)</script>';
const SAFE_ID=/^[A-Za-z0-9_.-]*$/,TIME=/^([01]?\d|2[0-3]):[0-5]\d$/;
const mut=o=>typeof o==='string'?o+PAY:Array.isArray(o)?o.map(mut):(o&&typeof o==='object')?Object.fromEntries(Object.entries(o).map(([k,v])=>[k,mut(v)])):o;
{const h=mut(clone(legit()));
 h.cfg.start=PAY;h.cfg.courts=PAY;h.cfg.gap=PAY;h.cats.forEach(c=>{c.notBefore=PAY;c.dur=PAY;c.groupSize=PAY;c.nextId=PAY;c.qualMode=PAY;});
 h.overrides[PAY]='10:00';h.pins[PAY]={c:1,t:'10:00'};h.cats[0].results[PAY]={a:1,b:0};h.evil={x:1};h.cats[0].evil='<b>';h.cats[0].teams[0].evil=1;
 const m=A.migrate(h);
 // ids
 const ids=[m.id,m.owner,m.cur,...m.cats.map(c=>c.id),...m.cats.flatMap(c=>c.teams.map(t=>t.id)),...m.cats.flatMap(c=>(c.groups||[]).flatMap(g=>g.teams)),...m.cats.flatMap(c=>c.bracket?c.bracket.slots.filter(x=>x!=null):[]),...m.cats.flatMap(c=>Object.values(c.results).flatMap(r=>[r.ta,r.tb].filter(x=>x!=null)))];
 ids.forEach(x=>assert(SAFE_ID.test(x),'id inseguro: '+x));
 // números e horários
 assert(Number.isInteger(m.cfg.courts)&&m.cfg.courts>=1&&m.cfg.courts<=50);assert(Number.isInteger(m.cfg.gap)&&Number.isInteger(m.cfg.rest));assert(TIME.test(m.cfg.start));
 m.cats.forEach(c=>{assert(Number.isInteger(c.dur)&&Number.isInteger(c.groupSize)&&Number.isInteger(c.nextId)&&Number.isInteger(c.qualify)&&Number.isInteger(c.target));assert(c.notBefore===''||TIME.test(c.notBefore));assert(['group','best','overall'].includes(c.qualMode));
   Object.entries(c.results).forEach(([k,r])=>{assert(/^(G\d+\.\d+\.\d+|K\d+\.\d+|K3rd)$/.test(k),'chave de resultado: '+k);assert(Number.isInteger(r.a)&&Number.isInteger(r.b));});
   Object.keys(c.groupCourts).forEach(k=>assert(/^\d+$/.test(k)));});
 Object.entries(m.overrides).forEach(([k,v])=>{assert(/^[A-Za-z0-9_.-]+\/(G|K)/.test(k));assert(TIME.test(v));});
 Object.entries(m.pins).forEach(([k,p])=>{assert(/^[A-Za-z0-9_.-]+\/(G|K)/.test(k));if(p.t)assert(TIME.test(p.t));if(p.c)assert(Number.isInteger(p.c));});
 // chaves desconhecidas são descartadas
 assert(!('evil' in m)&&!('evil' in m.cats[0])&&!('evil' in m.cats[0].teams[0]));
 // nada hostil sobrou em nenhum campo que não seja nome (nomes são texto livre: a saída da tela os escapa)
 const semNomes=clone(m);semNomes.cfg.name='';semNomes.cats.forEach(c=>{c.name='';c.teams.forEach(t=>t.name='');c.groups&&c.groups.forEach(g=>g.name='');});
 const txt=JSON.stringify(semNomes);assert(!/[<>"'`]/.test(txt.replace(/"[^"]*":?/g,'')===''?'':txt.replace(/\\"/g,'').replace(/"[A-Za-z0-9_.:\/ \-]*"/g,'').replace(/[\[\]{},:0-9.\-]|true|false|null/g,'')),'sobrou caractere perigoso fora de nomes');
 assert.doesNotThrow(()=>A.derive(m),'estado hostil sanitizado ainda precisa ser processável');
 console.log('campos hostis bloqueados ok');}

// ---------- poluição de protótipo e tamanhos ----------
{const evil=JSON.parse('{"v":2,"__proto__":{"polluted":1},"cats":[{"id":"c1","name":"x","__proto__":{"polluted":2},"results":{"__proto__":{"a":1,"b":0},"constructor":{"a":1,"b":0}},"teams":[]}],"overrides":{"__proto__":"09:00"},"cfg":{"__proto__":{"polluted":3}}}');
 const m=A.migrate(evil);
 assert.strictEqual({}.polluted,undefined,'protótipo global intacto');assert.strictEqual(m.polluted,undefined);
 assert(!Object.prototype.hasOwnProperty.call(m.cats[0].results,'__proto__')&&!Object.prototype.hasOwnProperty.call(m.cats[0].results,'constructor'));
 const big={v:2,cats:Array.from({length:500},(_,i)=>({id:'c'+i,name:'x'.repeat(10000),teams:Array.from({length:5000},(_,j)=>({id:'t'+j,name:'n'}))}))};
 const mb=A.migrate(big);assert(mb.cats.length<=100);assert(mb.cats[0].teams.length<=1000);assert(mb.cats[0].name.length<=120);
 assert.strictEqual(A.migrate('texto').cats.length,1);assert.strictEqual(A.migrate(null).cats.length,1);assert.strictEqual(A.migrate([1,2]).cats.length,1);assert.strictEqual(A.migrate(42).cats.length,1);
 // ids repetidos viram únicos (não confundem categorias)
 const dup=A.migrate({v:2,cats:[{id:'c1',name:'a',teams:[]},{id:'c1',name:'b',teams:[]}]});assert.notStrictEqual(dup.cats[0].id,dup.cats[1].id);
 console.log('protótipo e limites ok');}

// ---------- 3) dados corrompidos/aleatórios não derrubam o sistema ----------
{const tipos=[()=>null,()=>undefined,()=>Math.floor(rnd()*1e9)-5e8,()=>rnd()*1e300,()=>-1,()=>NaN,()=>Infinity,()=>'',()=>'x'.repeat(300),()=>PAY,()=>[],()=>[1,'a',null,{}],()=>({}),()=>({a:{b:{}}}),()=>true];
 const escolhe=()=>tipos[Math.floor(rnd()*tipos.length)]();
 const corrompe=(o,p)=>{if(Array.isArray(o))return o.map(v=>rnd()<p?escolhe():corrompe(v,p));if(o&&typeof o==='object')return Object.fromEntries(Object.entries(o).map(([k,v])=>[k,rnd()<p?escolhe():corrompe(v,p)]));return o;};
 const base=clone(legit());let falhas=0;
 for(let i=0;i<(+process.env.FUZZ_N||1500);i++){
   const lixo=corrompe(base,0.05+rnd()*0.3);
   let m;try{m=A.migrate(lixo);A.derive(m);}catch(e){falhas++;if(falhas<=3)console.error('FALHA com estado corrompido:',e.message);}
 }
 assert.strictEqual(falhas,0,falhas+' estados corrompidos derrubaram o processamento');
 console.log((+process.env.FUZZ_N||1500)+' estados corrompidos aleatórios processados sem erro');}
console.log('SECURITY OK');

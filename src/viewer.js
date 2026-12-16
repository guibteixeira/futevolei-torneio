/* Página pública (somente leitura) para os atletas. Lê o estado publicado no Firebase e reaproveita core.js.
   ver.html?t=<código>   |   ver.html?demo  (pré-visualiza o torneio salvo neste navegador, sem Firebase) */
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const norm=s=>String(s||'').normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase();
const P=new URLSearchParams(location.search),TID=P.get('t'),DEMO=P.has('demo');
const v={S:null,D:null,tab:'jogos',cat:'',court:0,pending:false,q:'',at:0,fail:false,err:''};
const TABS=[['jogos','Jogos'],['grupos','Grupos'],['mata','Mata-mata']];
const ICON={"duplas":"<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8\"/>","grupos":"<rect x=\"3\" y=\"3\" width=\"7.5\" height=\"7.5\" rx=\"2\"/><rect x=\"13.5\" y=\"3\" width=\"7.5\" height=\"7.5\" rx=\"2\"/><rect x=\"3\" y=\"13.5\" width=\"7.5\" height=\"7.5\" rx=\"2\"/><rect x=\"13.5\" y=\"13.5\" width=\"7.5\" height=\"7.5\" rx=\"2\"/>","jogos":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.2 2\"/>","mata":"<path d=\"M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z\"/><path d=\"M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3\"/>","ajustes":"<path d=\"M4 6h9M19 6h1M4 12h3M13 12h7M4 18h11M21 18h-1\"/><circle cx=\"16\" cy=\"6\" r=\"2.2\"/><circle cx=\"10\" cy=\"12\" r=\"2.2\"/><circle cx=\"18\" cy=\"18\" r=\"2.2\"/>"};
const ic=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;

const hhmm=ts=>new Date(ts).toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});

async function api(p){
  const r=await fetch(FIREBASE.databaseURL.replace(/\/+$/,'')+'/torneios/'+encodeURIComponent(TID)+p+'.json',{cache:'no-store'});
  if(!r.ok)throw new Error('HTTP '+r.status);
  return r.json();
}
function setState(S,at){v.S=migrate(S);v.D=derive(v.S);v.at=at;v.err='';}
async function tick(){
  try{
    if(DEMO){
      /* pré-visualização: usa o torneio aberto neste navegador (índice futevolei-idx → futevolei-t-<id>) */
      let raw=null;try{const ix=JSON.parse(localStorage.getItem('futevolei-idx')||'null');if(ix&&ix.cur)raw=localStorage.getItem('futevolei-t-'+ix.cur);}catch(e){}
      if(!raw)raw=localStorage.getItem('futevolei-torneio-v1');
      if(!raw)throw new Error('Nenhum torneio salvo neste navegador');const at=raw.length;if(at!==v.at)setState(JSON.parse(raw),at);}
    else{
      if(!TID||!FIREBASE.databaseURL)throw new Error('Link inválido');
      const at=await api('/at');
      if(at==null)throw new Error('Torneio não encontrado');
      if(at!==v.at)setState(JSON.parse(await api('/data')),at);
    }
    v.fail=false;v.err='';
  }catch(e){v.fail=true;if(!v.S)v.err=e.message;}
  render();
}
const cats=()=>v.S.cats;
const catOf=id=>cats().find(c=>c.id===id);
function chipRow(items,act,cur){return`<div class="chips">`+items.map(([k,l])=>`<button class="chip ${String(cur)===String(k)?'on':''}" data-a="${act}" data-k="${esc(k)}">${esc(l)}</button>`).join('')+`</div>`;}

function mcard(m){
  const at=v.D.sched.by[m.gid],r=m.result;
  const row=(id,name,pts)=>`<div class="mrow ${m.winner&&m.winner===id?'w':''}"><span class="nm ${id?'':'tbd'}">${esc(name)}</span><span class="pt">${r?pts:''}</span></div>`;
  const multi=cats().length>1;
  const rail=at?`<div class="rail"><b class="mt">${fmt(at.start)}</b><span class="mc">Quadra ${at.court}</span></div>`:'';
  return`<div class="match ${m.done?'done':''}">${rail}<div class="mbody"><div class="mtag">${multi?'<b>'+esc(m.catName)+'</b>':''}<span>${esc(m.tag)}</span>${r&&r.wo?'<b class="wotag">W.O.</b>':''}</div>${row(m.a,m.aName,r&&r.a)}${row(m.b,m.bName,r&&r.b)}</div></div>`;
}
function bJogos(){
  const D=v.D,nC=Math.max(1,v.S.cfg.courts|0),all=D.sched.list;
  if(!all.length)return`<div class="card empty">Os jogos aparecem aqui assim que os grupos forem sorteados.</div>`;
  const done=all.filter(x=>D.info[x.gid].done).length,q=norm(v.q);
  const list=all.filter(x=>{
    const m=D.info[x.gid];
    return(!v.cat||x.cat===v.cat)&&(!v.court||x.court===v.court)&&(!v.pending||!m.done)&&(!q||norm(m.aName).includes(q)||norm(m.bName).includes(q));
  });
  let h=`<div class="sum"><span><b>${done}/${all.length}</b> jogos concluídos</span><span>início <b>${fmt(D.sched.start)}</b></span><span>término previsto <b>${fmt(D.sched.end)}</b></span></div><div class="prog" aria-hidden="true"><i style="width:${Math.round(done*100/all.length)}%"></i></div>`;
  h+=`<div id="chips">`;
  if(cats().length>1)h+=chipRow([['','Todas as categorias'],...cats().map(c=>[c.id,c.name])],'cat',v.cat);
  h+=`<div class="chips">`+[[0,'Todas as quadras'],...Array.from({length:nC},(_,i)=>[i+1,'Quadra '+(i+1)])].map(([k,l])=>`<button class="chip ${String(v.court)===String(k)?'on':''}" data-a="court" data-k="${k}">${l}</button>`).join('')+`<span class="sep"></span><button class="chip ${v.pending?'on':''}" data-a="pending">Só pendentes</button></div></div>`;
  if(!list.length)return h+`<div class="card empty">Nenhum jogo encontrado.</div>`;
  const groups=[];list.forEach(x=>{const g=groups[groups.length-1];if(g&&g.t===x.start)g.items.push(x);else groups.push({t:x.start,items:[x]});});
  h+=groups.map(g=>`<section class="tg"><h3>${fmt(g.t)}</h3><div class="mgrid">${g.items.map(x=>mcard(D.info[x.gid])).join('')}</div></section>`).join('');
  return h+`<p class="legend">Os horários são previsões e podem mudar conforme os jogos terminam.</p>`;
}
function catPick(){
  const id=v.cat&&catOf(v.cat)?v.cat:cats()[0].id;
  return{C:catOf(id),bar:cats().length>1?chipRow(cats().map(c=>[c.id,c.name]),'cat',id):''};
}
function bGrupos(){
  const{C,bar}=catPick();let h=bar;
  if(!C.groups)return h+`<div class="card empty">Os grupos serão divulgados após o sorteio.</div>`;
  const qv=qualView(C),mode=qv.plan.mode,qmap=C.ko===false?new Map():new Map(qv.q.map(r=>[r.id,r.wild?'w':'q']));
  h+=`<div class="ggrid">`+C.groups.map((g,gi)=>`<section class="card"><h2>Grupo ${esc(g.name)}</h2><table class="st"><thead><tr><th>#</th><th>Dupla</th><th>J</th><th>V</th><th>PP</th><th>PC</th><th>SP</th></tr></thead><tbody>`+
    standings(C,gi).map(r=>`<tr class="${qmap.get(r.id)||''}"><td>${r.pos}</td><td>${esc(r.name)}${(C.teams.find(t=>t.id===r.id)||{}).out?' <span class="tag">retirada</span>':''}</td><td>${r.j}</td><td>${r.v}</td><td>${r.pp}</td><td>${r.pc}</td><td>${r.sp>0?'+':''}${r.sp}</td></tr>`).join('')+`</tbody></table></section>`).join('')+`</div>`;
  if(C.ko!==false&&mode!=='group'&&qv.list.length)h+=`<section class="card" style="margin-top:12px"><h2>${mode==='best'?'Melhores '+(C.qualify+1)+'º colocados':'Ranking geral'}</h2><table class="st"><thead><tr><th>#</th><th>Dupla</th><th>Gr</th><th>Pos</th><th>J</th><th>V</th><th>SP</th></tr></thead><tbody>`+
    qv.list.map((r,i)=>`<tr class="${i<qv.cut?(mode==='best'?'w':'q'):''}"><td>${i+1}</td><td>${esc(r.name)}</td><td>${esc(C.groups[r.group].name)}</td><td>${r.pos}º</td><td>${r.j}</td><td>${r.v}</td><td>${r.sp>0?'+':''}${r.sp}</td></tr>`).join('')+`</tbody></table></section>`;
  return h+`<p class="legend">J jogos · V vitórias · PP pontos pró · PC pontos contra · SP saldo. Desempate: vitórias › saldo › confronto direto › pontos pró. Destaque = dupla classificada.</p>`;
}
function bMata(){
  const{C,bar}=catPick();let h=bar;
  if(C.ko===false)return h+`<div class="card empty">Esta categoria é decidida apenas na fase de grupos.</div>`;
  if(!C.bracket)return h+`<div class="card empty">O mata-mata será definido ao fim da fase de grupos.</div>`;
  const ko=v.D.ko[C.id],R=Math.log2(C.bracket.size),tm=teamMap(C),nm=id=>id&&tm[id]?tm[id].name:'';
  const fin=ko.find(m=>!m.third&&m.round===R-1),thr=ko.find(m=>m.third);
  if(fin&&fin.winner)h+=`<div class="champ"><small>Campeões · ${esc(C.name)}</small><b>${esc(nm(fin.winner))}</b><small>Vice: ${esc(nm(fin.loser))}${thr&&thr.winner?' · 3º: '+esc(nm(thr.winner)):''}</small></div>`;
  h+=`<div class="rounds">`;
  for(let r=0;r<R;r++){
    const l=ko.filter(m=>m.round===r&&!m.third);
    h+=`<div class="round"><h3>${esc(l[0].rname)}</h3>`+l.map(m=>m.bye?`<div class="match bye"><b>${esc(nm(m.winner))}</b><br>avança direto (folga)</div>`:mcard(v.D.info[C.id+'/'+m.id])).join('');
    if(r===R-1&&thr)h+=`<h3>Disputa de 3º lugar</h3>`+mcard(v.D.info[C.id+'/'+thr.id]);
    h+=`</div>`;
  }
  return h+`</div>`;
}
function render(){
  const sub=$('#sub');
  if(!v.S){sub.innerHTML='<span>'+esc(v.err||'Carregando…')+'</span>';$('#body').innerHTML=v.err?`<div class="card empty">${esc(v.err)}</div>`:'';$('#tabs').innerHTML='';return;}
  $('#title').textContent=v.S.cfg.name;document.title=v.S.cfg.name;
  sub.innerHTML='<span>'+(DEMO?'pré-visualização deste navegador':'atualizado às '+hhmm(v.at))+'</span>'+(v.fail?'<span class="cl err">sem conexão, tentando de novo</span>':'<span class="cl">atualiza sozinho</span>');
  $('#tabs').innerHTML=TABS.map(([k,l])=>`<button data-a="tab" data-k="${k}" class="${v.tab===k?'on':''}">${ic(k)}<span>${l}</span></button>`).join('');
  $('#q').style.display=v.tab==='jogos'?'':'none';
  $('#body').innerHTML={jogos:bJogos,grupos:bGrupos,mata:bMata}[v.tab]();
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-a]');if(!el||!v.S)return;
  const a=el.dataset.a,k=el.dataset.k;
  if(a==='tab'){v.tab=k;window.scrollTo(0,0);}
  else if(a==='cat')v.cat=k;
  else if(a==='court')v.court=+k;
  else if(a==='pending')v.pending=!v.pending;
  render();
});
$('#q').addEventListener('input',e=>{v.q=e.target.value;if(v.S)render();});
tick();setInterval(()=>{if(DEMO||!document.hidden)tick();},DEMO?3000:15000);document.addEventListener('visibilitychange',()=>{if(!document.hidden&&!DEMO)tick();});
document.addEventListener('visibilitychange',()=>{if(!document.hidden)tick();});

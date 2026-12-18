/* Interface: renderização, eventos e persistência. Usa core.js (lógica), import.js (planilhas) e sync.js (conta/nuvem).
   Cada torneio fica numa chave própria do localStorage (futevolei-t-<id>); futevolei-idx guarda o índice (nome, data, dono). */
const LEGACY='futevolei-torneio-v1',IDXK='futevolei-idx',TK=id=>'futevolei-t-'+id;
const newId=()=>{const a=new Uint8Array(8);crypto.getRandomValues(a);return Array.from(a,x=>(x%36).toString(36)).join('')+Date.now().toString(36);};
const lsGet=k=>{try{return localStorage.getItem(k);}catch(e){return null;}};
let storeWarned=false;
const lsSet=(k,v)=>{try{localStorage.setItem(k,v);return true;}catch(e){if(!storeWarned){storeWarned=true;setTimeout(()=>toast('Atenção: não foi possível salvar neste aparelho (armazenamento cheio ou bloqueado)'),0);}return false;}};
const metaOf=s=>({id:s.id,name:s.cfg.name,at:s.at||0,owner:s.owner||'',cats:s.cats.length,teams:s.cats.reduce((a,c)=>a+c.teams.length,0)});
/* cada usuário vê os torneios sem dono (deste aparelho) e os da própria conta */
const visible=m=>!m.owner||m.owner===Sync.uid();
const hhmm=()=>new Date().toLocaleTimeString('pt-BR',{hour:'2-digit',minute:'2-digit'});
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let idx=loadIdx();
let S=loadCur();
const ui={tab:'duplas',fcat:'',court:0,pending:false,view:'time',swap:false,sel:null,D:null,syncMsg:'',moving:null,adj:null,cloud:null,cloudErr:false,drawer:false,savedAt:0};
function loadIdx(){
  try{const o=JSON.parse(lsGet(IDXK)||'null');if(o&&Array.isArray(o.list))return o;}catch(e){}
  const o={cur:'',list:[]};
  try{const raw=lsGet(LEGACY);if(raw){const s=migrate(JSON.parse(raw));s.id=newId();lsSet(TK(s.id),JSON.stringify(s));o.list.push(metaOf(s));o.cur=s.id;}}catch(e){}   // aproveita o torneio da versão antiga
  lsSet(IDXK,JSON.stringify(o));return o;
}
function readT(id){try{const raw=lsGet(TK(id));if(raw){const s=migrate(JSON.parse(raw));s.id=id;return s;}}catch(e){}return null;}
function blankT(name){
  const s=newState();s.id=newId();s.owner=Sync.canSync()?Sync.uid():'';if(name)s.cfg.name=name;
  lsSet(TK(s.id),JSON.stringify(s));idx.list.push(metaOf(s));idx.cur=s.id;lsSet(IDXK,JSON.stringify(idx));
  return s;
}
function loadCur(){
  const vis=idx.list.filter(visible),m=vis.find(x=>x.id===idx.cur)||vis[0];
  return(m&&readT(m.id))||blankT('');
}
function ensureVisible(){if(visible(metaOf(S)))return;const m=idx.list.filter(visible)[0];S=(m&&readT(m.id))||blankT('');idx.cur=S.id;lsSet(IDXK,JSON.stringify(idx));}
function save(){
  S.at=Date.now();ui.savedAt=S.at;
  lsSet(TK(S.id),JSON.stringify(S));
  const m=metaOf(S),i=idx.list.findIndex(x=>x.id===S.id);
  if(i>=0)idx.list[i]=m;else idx.list.push(m);
  idx.cur=S.id;lsSet(IDXK,JSON.stringify(idx));
  schedulePush(S);
}
/* ---------- nuvem: salva a cada alteração (e, se ativado, atualiza o link ao vivo dos atletas) ---------- */
let pt=null;
const cloudOn=s=>!!(s&&s.owner&&Sync.canSync()&&s.owner===Sync.uid());   // só com e-mail confirmado
function setSt(t){ui.syncMsg=t;document.querySelectorAll('.syncst').forEach(el=>{el.textContent=t;});renderSub();}
function schedulePush(s){
  if(!cloudOn(s))return;
  clearTimeout(pt);setSt('Salvando na nuvem…');
  pt=setTimeout(()=>pushNow(s),1200);
}
async function pushNow(s){
  clearTimeout(pt);pt=null;
  if(!cloudOn(s)||!idx.list.some(x=>x.id===s.id))return;
  try{await Sync.save(s,{pub:!!(s.pub&&s.pub.on)});ui.cloudErr=false;setSt('Salvo na nuvem às '+hhmm());}
  catch(e){ui.cloudErr=true;setSt('Não salvou na nuvem: '+e.message+' (nova tentativa na próxima alteração)');}
}
async function flushPush(){if(pt)await pushNow(S);}
function liveUrl(){return new URL('ver.html?t='+encodeURIComponent(S.id),location.href).href;}
/* dupla retirada: nas fases seguintes do mata-mata o W.O. é lançado automaticamente */
function commit(){S.cats.forEach(C=>{if(C.bracket)autoWO(C,{group:false});});save();render();}
function cur(){return S.cats.find(c=>c.id===S.cur)||S.cats[0];}
function catOf(id){return S.cats.find(c=>c.id===id);}
function isOut(C,id){const t=C.teams.find(x=>x.id===id);return !!(t&&t.out);}
let tt;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2800);}
let modalRes=null;
function openModal(html){$('#modal').innerHTML=`<div class="ov"><div class="dlg">${html}</div></div>`;}
function closeModal(){$('#modal').innerHTML='';}
function confirmBox(msg,ok){return new Promise(res=>{modalRes=res;openModal(`<p>${esc(msg)}</p><div class="acts"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn danger" data-m="yes">${esc(ok||'Continuar')}</button></div>`);});}
/* Confirmação reforçada para ações que apagam o andamento do torneio: o botão só habilita depois de digitar a palavra pedida. */
function typedConfirm(msg,word,ok){return new Promise(res=>{modalRes=res;openModal(`<p>${esc(msg)}</p><label>Para confirmar, digite <b>${esc(word)}</b><input id="tconf" data-word="${esc(word)}" autocomplete="off" autocapitalize="characters" spellcheck="false"></label><div class="acts"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn danger" data-m="yes" id="tconfok" disabled>${esc(ok||'Continuar')}</button></div>`);setTimeout(()=>{const i=$('#tconf');if(i)i.focus();},30);});}
const progressOf=C=>{const n=Object.keys(C.results||{}).length;return n?n+(n===1?' resultado já lançado':' resultados já lançados'):'';};
function wipe(C){C.groups=null;C.results={};C.bracket=null;clearOverrides(S,C);}
function guardWipe(C,fn){
  if(C.groups){const pr=progressOf(C),q=pr?typedConfirm('Isso desfaz o sorteio, a agenda e os resultados desta categoria ('+pr+'). Não dá para voltar.','DESFAZER','Desfazer e continuar'):confirmBox('Isso desfaz o sorteio e a agenda desta categoria. Continuar?','Desfazer e continuar');q.then(ok=>{if(ok){wipe(C);fn();commit();}});}
  else{fn();commit();}
}

/* ---------- views ---------- */
function empty(msg,btn){return`<div class="card empty">${esc(msg)}${btn||''}</div>`;}
function catBar(C){
  return`<div class="catbar">`+S.cats.map(c=>`<button class="chip ${c.id===C.id?'on':''}" data-act="selCat" data-id="${c.id}">${esc(c.name)}</button>`).join('')+`<button class="chip" data-act="editCat" aria-label="Editar categoria">✎ Editar</button><button class="chip add" data-act="newCat">+ Categoria</button></div>`;
}
function courtChips(list,act,extra){
  const n=Math.max(1,S.cfg.courts|0);
  return Array.from({length:n},(_,i)=>`<button class="cc ${list.includes(i+1)?'on':''}" data-act="${act}" data-c="${i+1}" ${extra||''}>${i+1}</button>`).join('');
}
function vTeams(D,C){
  const n=C.teams.length;
  let h=`<section class="card"><h2>Adicionar dupla</h2><div class="two"><input id="p1" placeholder="Jogador 1" autocomplete="off"><input id="p2" placeholder="Jogador 2" autocomplete="off"></div><button class="btn block" data-act="addTeam">Adicionar</button></section>`;
  h+=`<details class="card"><summary>Adicionar várias de uma vez</summary><p class="hint">Uma dupla por linha, por exemplo: João / Pedro</p><textarea id="bulk" rows="5" placeholder="João / Pedro&#10;Ana / Bia"></textarea><button class="btn" data-act="bulk">Importar lista</button></details>`;
  h+=`<details class="card"><summary>Importar de planilha (Excel ou CSV)</summary><p class="hint">Arquivo <b>.xlsx</b> ou <b>.csv</b>. Colunas aceitas: <b>Jogador 1</b> e <b>Jogador 2</b> (ou uma coluna <b>Dupla</b> com “João / Pedro”) e, se quiser, uma coluna <b>Categoria</b> — categorias novas são criadas e as existentes recebem as duplas. Sem a coluna Categoria, as duplas entram na categoria atual. Repetidas são ignoradas e você confere tudo antes de confirmar.</p><input id="xfile" type="file" accept=".xlsx,.csv,.txt,text/csv" data-change="file"><div class="row" style="margin-top:10px"><button class="btn ghost sm" data-act="tpl">Baixar modelo (CSV)</button></div></details>`;
  h+=`<section class="card"><h2>Duplas <span class="count">${n}</span></h2>`;
  if(!n)h+=`<div class="empty">Nenhuma dupla cadastrada nesta categoria.</div>`;
  else h+=`<ol class="teams">`+C.teams.map((t,i)=>`<li class="${t.out?'out':''}"><span class="num">${i+1}</span><span class="nm">${esc(t.name)}${t.out?' <span class="tag">retirada</span>':''}${C.groups?`<br><button class="clr" data-act="${t.out?'reinTeam':'outTeam'}" data-id="${t.id}">${t.out?'Reinscrever':'Retirar da competição'}</button>`:''}</span><button class="ico" data-act="editTeam" data-id="${t.id}" aria-label="Editar">✎</button><button class="ico" data-act="delTeam" data-id="${t.id}" aria-label="Remover">✕</button></li>`).join('')+`</ol>`+(C.groups?`<p class="hint">“Retirar” é para desistência ou lesão: os jogos que faltam viram W.O. para os adversários e o sorteio é mantido. “✕” remove a dupla e desfaz o sorteio.</p>`:'');
  h+=`</section>`;
  if(n>=2)h+=`<button class="btn block" data-tab="grupos">Continuar para os grupos</button>`;
  return h;
}
function vGroups(D,C){
  const n=C.teams.length,pl=qualPlan(C),sizes=pl.sizes,mode=pl.mode;
  let bs=2;while(bs<pl.total)bs*=2;
  let prev;
  if(n<2)prev='Cadastre ao menos 2 duplas.';
  else{
    prev=`${n} duplas ficam em ${sizes.length} grupo${sizes.length>1?'s':''} (${sizes.join(' / ')} duplas). `;
    if(mode==='group')prev+=`Classificam ${pl.total}`;
    else if(mode==='best')prev+=`Classificam ${pl.direct} diretos e ${pl.wild} melhor${pl.wild>1?'es':''} ${C.qualify+1}º colocado${pl.wild>1?'s':''}, ${pl.total} no total`+(C.target<pl.direct?` (o total não pode ser menor que os diretos)`:'');
    else prev+=`Classificam os ${pl.total} melhores do ranking geral`;
    if(pl.total>=2)prev+=`; a chave tem ${bs} vagas${bs>pl.total?' e '+(bs-pl.total)+' folga'+(bs-pl.total>1?'s':''):''}`;
    prev+='.';
    if(mode!=='overall'&&Math.min(...sizes)<=C.qualify)prev+=' Atenção: há grupo em que todas as duplas se classificam.';
  }
  const hasRes=Object.keys(C.results).length>0;
  const noKO=C.ko===false;
  const qv=qualView(C),qmap=noKO?new Map():new Map(qv.q.map(r=>[r.id,r.wild?'w':'q']));
  const mchip=(v,l)=>`<button class="chip ${mode===v?'on':''}" data-act="qmode" data-v="${v}">${l}</button>`;
  const num=(l,k,v,lo,hi)=>`<label>${l}<input type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${v}" data-change="cat" data-k="${k}"></label>`;
  let h=noKO?`<section class="card"><h2>Configurar grupos</h2><div class="two">${num('Duplas por grupo','groupSize',C.groupSize,2,12)}</div><p class="hint">${esc(n<2?'Cadastre ao menos 2 duplas.':n+' duplas → '+sizes.length+' grupo'+(sizes.length>1?'s':'')+' ('+sizes.join(' / ')+' duplas) · categoria sem mata-mata')}</p><button class="btn block" data-act="draw" ${n<2?'disabled':''}>${C.groups?'Sortear novamente':'Sortear grupos'}</button></section>`:`<section class="card"><h2>Configurar grupos</h2><p class="hint" style="margin-top:0">Como as duplas se classificam:</p><div class="chips" style="padding-bottom:6px;flex-wrap:wrap">${mchip('group','Por grupo')}${mchip('best','Por grupo + melhores')}${mchip('overall','Ranking geral')}</div><div class="two">${num('Duplas por grupo','groupSize',C.groupSize,2,12)}${mode==='overall'?num('Total de classificados','target',C.target,2,64):num(mode==='best'?'Diretos por grupo':'Classificam por grupo','qualify',C.qualify,1,8)}</div>${mode==='best'?`<div style="margin-top:8px">${num('Total de classificados (diretos + melhores)','target',C.target,2,64)}</div>`:''}<p class="hint">${esc(prev)}</p><button class="btn block" data-act="draw" ${n<2?'disabled':''}>${C.groups?'Sortear novamente':'Sortear grupos'}</button></section>`;
  if(!C.groups)return h+empty('Os grupos aparecem aqui depois do sorteio.');
  h+=`<div class="row" style="margin:0 2px 10px"><button class="btn ghost sm" data-act="swapMode" ${hasRes?'disabled':''}>${ui.swap?'Concluir ajuste':'Trocar duplas de grupo'}</button><button class="btn ghost sm" data-act="autoCourts">Dividir grupos pelas quadras</button>${hasRes?'<span class="hint">Troca só antes de lançar resultados.</span>':''}${ui.swap?'<span class="hint">Toque em duas duplas para trocá-las.</span>':''}</div>`;
  h+=`<div class="ggrid">`+C.groups.map((g,gi)=>{
    const st=standings(C,gi),cl=courtList(S,C,'g',gi);
    return`<section class="card"><h2>Grupo ${esc(g.name)}</h2><table class="st"><thead><tr><th>#</th><th>Dupla</th><th>J</th><th>V</th><th>PP</th><th>PC</th><th>SP</th></tr></thead><tbody>`+
      st.map(r=>`<tr class="${qmap.get(r.id)||''}"><td>${r.pos}</td><td>${ui.swap?`<button class="pick ${ui.sel===r.id?'sel':''}" data-act="pick" data-id="${r.id}">${esc(r.name)}</button>`:esc(r.name)+(isOut(C,r.id)?' <span class="tag">retirada</span>':'')}</td><td>${r.j}</td><td>${r.v}</td><td>${r.pp}</td><td>${r.pc}</td><td>${r.sp>0?'+':''}${r.sp}</td></tr>`).join('')+
      `</tbody></table><div class="courts">Quadras: ${courtChips(cl,'gcourt','data-g="'+gi+'"')}</div></section>`;
  }).join('')+`</div>`;
  if(!noKO&&mode!=='group'&&qv.list.length){
    h+=`<section class="card" style="margin-top:12px"><h2>${mode==='best'?'Melhores '+(C.qualify+1)+'º colocados':'Ranking geral'} <span class="count">${qv.cut} ${mode==='best'?'passam':'passam de '+qv.list.length}</span></h2><table class="st"><thead><tr><th>#</th><th>Dupla</th><th>Gr</th><th>Pos</th><th>J</th><th>V</th><th>SP</th></tr></thead><tbody>`+
      qv.list.map((r,i)=>`<tr class="${i<qv.cut?(mode==='best'?'w':'q'):''}"><td>${i+1}</td><td>${esc(r.name)}</td><td>${esc(C.groups[r.group].name)}</td><td>${r.pos}º</td><td>${r.j}</td><td>${r.v}</td><td>${r.sp>0?'+':''}${r.sp}</td></tr>`).join('')+`</tbody></table><p class="hint">Comparação entre grupos por aproveitamento (vitórias ÷ jogos), depois saldo e pontos pró por jogo. Com grupos de tamanhos diferentes, os confrontos contra as duplas das últimas colocações dos grupos maiores são desconsiderados nesta tabela, para todos jogarem o mesmo número de jogos.</p></section>`;
  }
  h+=`<p class="legend">J jogos · V vitórias · PP pontos pró · PC pontos contra · SP saldo. Desempate no grupo: vitórias › saldo › confronto direto › pontos pró. Destaque forte = classificado direto${mode!=='group'?'; destaque claro = classificado pelo ranking (provisório até o fim dos grupos)':''}. Em "Quadras", marque onde cada grupo joga.</p>`;
  return h;
}
function matchCard(m,D,opts){
  opts=opts||{};
  const C=catOf(m.cat);
  const dis=!m.known?'disabled':'';
  const r=m.result,at=D.sched.by[m.gid];
  const wob=side=>dis?'':`<button class="wo" data-act="wo" data-mid="${m.gid}" data-side="${side}" title="Vitória por W.O. (18×0)">W.O.</button>`;
  const row=(side,id,name)=>`<div class="mrow ${m.winner&&m.winner===id?'w':''}"><span class="nm ${id?'':'tbd'}">${esc(name)}</span>${wob(side)}<input class="sc" type="number" inputmode="numeric" min="0" max="99" ${dis} data-side="${side}" value="${r?r[side]:''}" aria-label="Pontos de ${esc(name)}"></div>`;
  const multi=S.cats.length>1&&opts.cat;
  /* cartão-placar: trilho com horário e quadra à esquerda; à direita a fase, as duplas e os pontos */
  const pn=S.pins&&S.pins[m.gid],adj=!!(opts.edit&&at&&ui.adj===m.gid);
  /* o dia a dia é só o placar: os controles de horário/quadra ficam atrás do botão "Horário" (abre só neste jogo) */
  const acts=`${r?`<button class="clr" data-act="clear" data-mid="${m.gid}">limpar placar</button>`:''}${opts.edit&&at?`<button class="clr" data-act="adj" data-gid="${m.gid}" aria-expanded="${adj}">${adj?'Fechar':'Horário'}</button>`:''}`;
  const head=`<div class="mtag">${multi?'<b>'+esc(m.catName)+'</b>':''}<span>${esc(m.tag)}</span>${r&&r.wo?'<b class="wotag">W.O.</b>':''}<span class="macts">${acts}</span></div>`;
  const rail=at?`<div class="rail"><b class="mt">${fmt(at.start)}</b><span class="mc">Quadra ${at.court}</span></div>`:'';
  const mvOther=opts.edit&&ui.moving&&ui.moving!==m.gid?`<button class="btn sm block" data-act="moveTo" data-gid="${m.gid}">Trocar de lugar com este jogo</button>`:'';
  const csel=at?`<select class="csel" data-change="mcourt" data-gid="${m.gid}" aria-label="Quadra">${Array.from({length:Math.max(1,S.cfg.courts|0)},(_,i)=>`<option value="${i+1}" ${at.court===i+1?'selected':''}>Quadra ${i+1}</option>`).join('')}</select>`:'';
  const mv=ui.moving===m.gid?`<button class="btn sm" data-act="moveFrom" data-gid="${m.gid}">Cancelar troca</button>`:`<button class="btn ghost sm" data-act="moveFrom" data-gid="${m.gid}" title="Trocar de lugar com outro jogo">Trocar de lugar</button>`;
  const foot=adj?`<div class="mfoot"><input type="time" value="${fmt(at.start)}" data-change="mtime" data-gid="${m.gid}" aria-label="Horário">${csel}<button class="btn ghost sm" data-act="delay" data-gid="${m.gid}" data-start="${at.start}">+5 min</button>${mv}${(S.overrides[m.gid]||pn)?`<button class="btn ghost sm" data-act="unover" data-gid="${m.gid}">Voltar ao automático</button>`:''}</div>`:'';
  return`<div class="match ${m.done?'done':''} ${ui.moving===m.gid?'moving':''}" data-mid="${m.gid}">${rail}<div class="mbody">${head}${row('a',m.a,m.aName)}${row('b',m.b,m.bName)}${mvOther}${foot}</div></div>`;
}
function vGames(D){
  if(!S.cats.some(c=>c.groups))return empty('Sorteie os grupos de uma categoria para gerar a agenda.',`<br><button class="btn" data-tab="grupos">Ir para grupos</button>`);
  const nC=Math.max(1,S.cfg.courts|0);
  if(ui.court>nC)ui.court=0;
  if(ui.fcat&&!catOf(ui.fcat))ui.fcat='';
  const all=D.sched.list,done=all.filter(x=>D.info[x.gid].done).length;
  const list=all.filter(x=>(!ui.fcat||x.cat===ui.fcat)&&(!ui.court||x.court===ui.court)&&(!ui.pending||!D.info[x.gid].done));
  let h=`<div class="sum"><span><b>${done}/${all.length}</b> jogos concluídos</span><span>início <b>${fmt(D.sched.start)}</b></span><span>término previsto <b>${fmt(D.sched.end)}</b></span></div><div class="prog" aria-hidden="true"><i style="width:${all.length?Math.round(done*100/all.length):0}%"></i></div>`;
  const cf=conflicts(D);
  if(cf.length)h+=`<div class="warn"><b>⚠ ${cf.length} conflito${cf.length>1?'s':''} na agenda</b><ul>${cf.slice(0,6).map(c=>`<li>${esc(c.msg)}</li>`).join('')}</ul>${cf.length>6?`<span class="hint">e mais ${cf.length-6}…</span>`:''}<span class="hint">Ajuste o horário, a quadra ou use “Trocar” nos jogos envolvidos.</span></div>`;
  if(ui.moving&&D.info[ui.moving])h+=`<div class="warn info"><b>Trocar de lugar:</b> toque em “Trocar com este” no outro jogo. <button class="btn ghost sm" data-act="moveFrom" data-gid="${ui.moving}">Cancelar</button></div>`;
  if(S.cats.length>1)h+=`<div class="ranges">`+S.cats.filter(c=>D.sched.range[c.id]).map(c=>`<span><b>${esc(c.name)}</b> ${fmt(D.sched.range[c.id].start)}–${fmt(D.sched.range[c.id].end)}</span>`).join('')+`</div>`;
  if(S.cats.length>1)h+=`<div class="chips"><button class="chip ${!ui.fcat?'on':''}" data-act="fcat" data-id="">Todas as categorias</button>`+S.cats.map(c=>`<button class="chip ${ui.fcat===c.id?'on':''}" data-act="fcat" data-id="${c.id}">${esc(c.name)}</button>`).join('')+`</div>`;
  h+=`<div class="chips"><button class="chip ${ui.court===0?'on':''}" data-act="court" data-n="0">Todas as quadras</button>`+Array.from({length:nC},(_,i)=>`<button class="chip ${ui.court===i+1?'on':''}" data-act="court" data-n="${i+1}">Quadra ${i+1}</button>`).join('')+`<span class="sep"></span><button class="chip ${ui.view==='time'?'on':''}" data-act="view" data-v="time">Por horário</button><button class="chip ${ui.view==='court'?'on':''}" data-act="view" data-v="court">Por quadra</button><span class="sep"></span><button class="chip ${ui.pending?'on':''}" data-act="pending">Só pendentes</button></div>`;
  if(!list.length)return h+empty(ui.pending?'Nenhum jogo pendente nesse filtro.':'Nenhum jogo nesse filtro.');
  const card=x=>matchCard(D.info[x.gid],D,{edit:true,cat:true});
  if(ui.view==='time'){
    const groups=[];list.forEach(x=>{const g=groups[groups.length-1];if(g&&g.t===x.start)g.items.push(x);else groups.push({t:x.start,items:[x]});});
    h+=groups.map(g=>`<section class="tg"><h3>${fmt(g.t)}</h3><div class="mgrid">${g.items.map(card).join('')}</div></section>`).join('');
  }else{
    for(let c=1;c<=nC;c++){
      const items=list.filter(x=>x.court===c);
      if(items.length)h+=`<section class="tg"><h3>Quadra ${c}</h3><div class="mgrid">${items.map(x=>`<div><div class="hint" style="margin:0 2px 4px"><b>${fmt(x.start)}</b></div>${card(x)}</div>`).join('')}</div></section>`;
    }
  }
  h+=`<p class="legend"><b>Ordem manual:</b> mude o horário de um jogo (mais tarde ou mais cedo), a quadra, ou use “Trocar” para inverter dois jogos de lugar. Atrasos (e +5 min) deslocam sozinhos os jogos que dependem dele; um horário mais cedo fica fixo exatamente onde você pôs, e o aviso de conflitos mostra se algum atleta, quadra ou fase ficou em choque. “↺ auto” devolve o jogo ao cálculo automático. Para corrigir um placar digitado errado, basta alterar os números (ou usar “limpar”).</p>`;
  return h;
}
/* Quantas (e quais) quadras o mata-mata usa. Mais quadras antecipam os jogos; as que ficam de fora liberam espaço para outras categorias. */
function koCourtsCard(D,C){
  const nC=Math.max(1,S.cfg.courts|0),sel=courtList(S,C,'k');
  const kl=D.sched.list.filter(x=>x.cat===C.id&&D.info[x.gid].phase==='ko');
  const range=kl.length?`Mata-mata previsto: <b>${fmt(Math.min(...kl.map(x=>x.start)))}</b> às <b>${fmt(Math.max(...kl.map(x=>x.end)))}</b>, ${kl.length} jogo${kl.length>1?'s':''}`:'';
  const cnt=Array.from({length:nC},(_,i)=>`<button class="chip ${sel.length===i+1?'on':''}" data-act="kcount" data-n="${i+1}">${i+1} quadra${i?'s':''}</button>`).join('');
  /* ajuste opcional por fase (ex.: quartas em 4 quadras, semifinal em 2, final em 1); sem ajuste a fase segue o padrão acima */
  const ph=koPhases(C);
  const per=ph.length>1?`<div class="phases"><p class="hint" style="margin:0 0 2px"><b>Por fase</b> (opcional): ajuste as quadras de cada fase. Sem ajuste, a fase usa as quadras escolhidas acima.</p>`+ph.map(p=>{
    const eff=koCourtsByKey(S,C,p.key),custom=!!((C.koRoundCourts||{})[p.key]||[]).length;
    return`<div class="phase"><div><b>${esc(p.name)}</b> <span class="hint">${p.n} jogo${p.n>1?'s':''}${custom?'':' · padrão'}</span></div><div class="courts" style="margin-top:4px">${Array.from({length:nC},(_,i)=>`<button class="cc ${eff.includes(i+1)?'on':''}" data-act="kphase" data-k="${p.key}" data-c="${i+1}">${i+1}</button>`).join('')}${custom?`<button class="clr" data-act="kphaseReset" data-k="${p.key}">↺ padrão</button>`:''}</div></div>`;
  }).join('')+`</div>`:'';
  /* recolhido quando a chave já existe (o que interessa é a chave); aberto enquanto ela não foi gerada */
  const open=ui.kopen!=null?ui.kopen:!C.bracket;
  const sum=sel.length+(sel.length>1?' quadras':' quadra')+(kl.length?', '+fmt(Math.min(...kl.map(x=>x.start)))+' às '+fmt(Math.max(...kl.map(x=>x.end))):'');
  return`<section class="card"><button class="chead" data-act="ktoggle" aria-expanded="${open}"><span>Quadras do mata-mata</span><span class="hint">${sum} ${open?'▴':'▾'}</span></button>${open?`<div class="cbody"><p class="hint" style="margin-top:0">Quantas quadras usar (padrão para todas as fases):</p><div class="chips" style="padding-bottom:6px">${cnt}</div><p class="hint" style="margin:0 0 6px">Quais (toque para ligar ou desligar):</p><div class="courts" style="margin-top:0">${courtChips(sel,'kcourt')}</div>${per}${range?`<p class="hint"><b>${range}</b></p>`:''}<p class="hint">Mais quadras terminam o mata-mata mais cedo; as que você deixar de fora ficam livres para as outras categorias.</p></div>`:''}</section>`;
}
function vKO(D,C){
  if(C.ko===false)return empty('Esta categoria não tem mata-mata (só fase de grupos). Para ativar, use “Editar” na barra de categorias.');
  if(!C.groups)return empty('Sorteie os grupos desta categoria primeiro.',`<br><button class="btn" data-tab="grupos">Ir para grupos</button>`);
  const gm=groupMatches(C),gd=gm.filter(m=>C.results[m.id]).length,done=groupsDone(C);
  const courtsCard=koCourtsCard(D,C);
  if(!C.bracket){
    const q=qualified(C);
    let h=courtsCard+`<section class="card"><h2>Chaveamento</h2><p class="hint">Fase de grupos: <b>${gd}/${gm.length}</b> jogos concluídos.</p>`;
    h+=`<label class="chk"><input type="checkbox" ${C.third?'checked':''} data-change="cat" data-k="third"> Disputa de 3º lugar</label>`;
    h+=`<button class="btn block" data-act="makeBracket" ${done?'':'disabled'}>Gerar mata-mata</button>`;
    if(!done)h+=`<p class="hint">Disponível quando todos os jogos dos grupos tiverem placar.</p>`;
    h+=`</section>`;
    if(done)h+=`<section class="card"><h2>Classificados <span class="count">${q.length}</span></h2><ol class="q-list">${q.map(x=>`<li>${esc(x.name)} <span class="hint">· ${x.pos}º do Grupo ${esc(C.groups[x.group].name)}${x.wild?' (melhor '+x.pos+'º)':''}${C.qualMode==='overall'?' (ranking geral)':''}</span></li>`).join('')}</ol></section>`;
    return h;
  }
  const ko=D.ko[C.id],R=Math.log2(C.bracket.size);
  const fin=ko.find(m=>!m.third&&m.round===R-1),thr=ko.find(m=>m.third);
  const tm=teamMap(C),nm=id=>id&&tm[id]?tm[id].name:'';
  let h='';
  if(fin&&fin.winner)h+=`<div class="champ"><small>Campeões · ${esc(C.name)}</small><b>${esc(nm(fin.winner))}</b><small>Vice: ${esc(nm(fin.loser))}${thr&&thr.winner?' · 3º: '+esc(nm(thr.winner)):''}</small></div>`;
  h+=courtsCard+`<div class="rounds">`;
  for(let r=0;r<R;r++){
    const list=ko.filter(m=>m.round===r&&!m.third);
    h+=`<div class="round"><h3>${esc(list[0].rname)}</h3>`+list.map(m=>{
      if(m.bye)return`<div class="match bye"><b>${esc(nm(m.winner))}</b><br>avança direto (folga)</div>`;
      return matchCard(D.info[C.id+'/'+m.id],D);
    }).join('');
    if(r===R-1&&thr)h+=`<h3>Disputa de 3º lugar</h3>`+matchCard(D.info[C.id+'/'+thr.id],D);
    h+=`</div>`;
  }
  h+=`</div>`;
  h+=`<div><button class="btn ghost sm" data-act="resetBracket">Refazer chaveamento</button></div>`;
  return h;
}
/* aviso mostrado enquanto o e-mail da conta não foi confirmado (as regras do banco só aceitam gravações de e-mail confirmado) */
function verifyBanner(){
  if(!Sync.signedIn()||Sync.canSync())return'';
  return`<div class="verify"><b>Confirme seu e-mail</b><p class="hint" style="margin:4px 0 8px">Enviamos um link para ${esc(Sync.email())}. Abra o e-mail, toque no link e volte aqui. Até lá, seus torneios ficam só neste aparelho.</p><div class="row"><button class="btn sm" data-act="verCheck">Já confirmei</button><button class="btn ghost sm" data-act="verResend">Reenviar e-mail</button></div></div>`;
}
function vLive(){
  let b;
  if(!Sync.configured())b=`<p class="hint">Recurso desligado. Para os atletas acompanharem por um link, configure o Firebase em <b>src/config.js</b> (passo a passo no README, seção “Conta e nuvem”).</p>`;
  else if(!Sync.signedIn())b=`<p class="hint">O link ao vivo exige uma conta. Toque em “Torneios” no topo da tela e entre ou crie a sua.</p><button class="btn" data-act="home">Ir para Torneios</button>`;
  else if(!Sync.canSync())b=verifyBanner()+`<p class="hint">O link ao vivo precisa de uma conta com e-mail confirmado.</p>`;
  else if(!cloudOn(S))b=`<p class="hint">Este torneio está salvo só neste aparelho. Salve-o na nuvem para poder ativar o link ao vivo.</p><button class="btn" data-act="tCloud" data-id="${S.id}">Salvar este torneio na nuvem</button>`;
  else if(!(S.pub&&S.pub.on))b=`<p class="hint">Ao ativar, cada alteração é publicada e os atletas veem tudo em tempo real, sem poder editar.${S.pub?' O link continua o mesmo de antes.':''}</p><button class="btn" data-act="liveOn">Ativar link ao vivo</button>`;
  else{
    const u=liveUrl();
    b=`<p class="hint">Envie este link aos atletas. Eles acompanham jogos, grupos e mata-mata sem criar conta e sem login, e não conseguem editar nada:</p><input id="lurl" readonly value="${esc(u)}" data-select="1"><div class="qrbox"><div class="qr">${qrSvg(u)}</div><div><p class="hint" style="margin-top:0"><b>QR code do link</b></p><p class="hint">Aponte a câmera do celular para abrir o acompanhamento. Imprima o cartaz e cole no ginásio.</p></div></div><p class="hint syncst">${esc(ui.syncMsg)}</p>${location.protocol==='file:'?'<p class="hint"><b>Atenção:</b> abra o sistema por um endereço http(s) (veja o README) para o link funcionar nos outros aparelhos.</p>':''}<div class="row"><button class="btn" data-act="liveCopy">Copiar link</button><a class="btn ghost" href="${esc(whatsappUrl(S.cfg.name,u))}" target="_blank" rel="noopener">Enviar no WhatsApp</a>${typeof navigator.share==='function'?'<button class="btn ghost" data-act="liveShare">Compartilhar</button>':''}</div><div class="row" style="margin-top:8px"><button class="btn ghost sm" data-act="poster">Imprimir cartaz com QR</button><button class="btn ghost sm" data-act="liveNow">Publicar agora</button><button class="btn ghost sm" data-act="liveOff">Pausar o link</button></div>`;
  }
  return`<section class="card"><h2>Link ao vivo para os atletas</h2>${b}</section>`;
}
/* ---------- aba lateral (menu da conta) ---------- */
function drawerHTML(){
  const sin=Sync.signedIn(),cfgd=Sync.configured();
  const row=(act,label,cls)=>`<button class="drow ${cls||''}" data-act="${act}">${label}</button>`;
  let h=`<div class="dov" data-act="drawerClose"></div><aside class="dpanel" role="dialog" aria-label="Menu da conta"><div class="dhead"><b>Menu</b><button class="ico" data-act="drawerClose" aria-label="Fechar">✕</button></div>`;
  h+=`<div class="dsec"><div class="dlabel">Conta</div>`;
  if(!cfgd)h+=`<p class="hint" style="margin-top:0">Contas e nuvem não estão ativadas neste site; os torneios ficam só neste aparelho.</p>`;
  else if(!sin)h+=`<p class="hint" style="margin-top:0">Você não está conectado. Entre para guardar seus torneios na nuvem.</p>`+row('home','Entrar ou criar conta');
  else h+=`<div class="duser"><span class="avatar">${esc(Sync.email().charAt(0).toUpperCase())}</span><div class="nm"><b>${esc(Sync.email())}</b><br><span class="hint">${!Sync.canSync()?'e-mail não confirmado':(ui.cloudErr?'⚠ sem sincronizar':'☁ conectado')}</span></div></div>`+verifyBanner()+row('pwOpen','Alterar senha')+row('authReset2','Enviar e-mail de redefinição de senha')+row('authLogout','Sair da conta');
  h+=`</div><div class="dsec"><div class="dlabel">Torneios</div>`+row('home','Meus torneios')+row('tNew','+ Novo torneio')+`</div>`;
  h+=`<div class="dsec"><div class="dlabel">Torneio atual</div><p class="hint" style="margin-top:0"><b>${esc(S.cfg.name)}</b></p>`+row('goSettings','Ajustes e link ao vivo')+row('saveNow','Salvar alterações agora')+row('bkdl','Baixar cópia de segurança (.json)')+`</div>`;
  if(cfgd&&sin)h+=`<div class="dsec"><div class="dlabel">Zona de perigo</div>`+row('delAcc','Excluir minha conta','danger')+`</div>`;
  return h+`</aside>`;
}
function openDrawer(){ui.drawer=true;$('#drawer').innerHTML=drawerHTML();document.body.classList.add('noscroll');}
function closeDrawer(){ui.drawer=false;$('#drawer').innerHTML='';document.body.classList.remove('noscroll');}
/* ---------- tela "Torneios": conta + lista de torneios ---------- */
const when=ts=>ts?new Date(ts).toLocaleString('pt-BR',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit'}):'—';
function vHome(){
  const sin=Sync.signedIn();
  let acc;
  if(!Sync.configured())acc=`<p class="hint" style="margin-top:0">Os torneios ficam salvos <b>só neste aparelho</b>. Para guardá-los na nuvem, acessar de qualquer lugar e não perder nada, configure o Firebase (README, seção “Conta e nuvem”).</p>`;
  else if(!sin)acc=`<p class="hint" style="margin-top:0">Entre ou crie uma conta para guardar seus torneios na nuvem e acessá-los de qualquer aparelho. A senha não fica salva no aparelho.</p><div class="two"><label>E-mail<input id="aem" type="email" autocomplete="username"></label><label>Senha<input id="apw" type="password" autocomplete="current-password"></label></div><div class="row" style="margin-top:10px"><button class="btn" data-act="authLogin">Entrar</button><button class="btn ghost" data-act="authSignup">Criar conta</button><button class="btn ghost sm" data-act="authReset">Esqueci a senha</button></div>${FIREBASE.authDomain?`<div class="or"><span>ou</span></div><button class="btn ghost block" style="margin-top:0" data-act="authGoogle">Entrar com o Google</button>`:''}`;
  else acc=`${verifyBanner()}<p class="hint" style="margin-top:0">Conectado como <b>${esc(Sync.email())}</b>. ${Sync.canSync()?'Seus torneios são salvos na nuvem a cada alteração.':'Enquanto o e-mail não for confirmado, os torneios ficam só neste aparelho.'}</p><p class="hint syncst">${esc(ui.syncMsg)}</p><div class="row"><button class="btn ghost sm" data-act="authLogout">Sair da conta</button></div>`;
  const list=idx.list.filter(visible).slice().sort((a,b)=>(b.at||0)-(a.at||0));
  const have=new Set(idx.list.map(m=>m.id)),cloudOnly=(ui.cloud||[]).filter(x=>!have.has(x.id));
  let rows=list.map(m=>{
    const isCur=m.id===S.id,r=(ui.cloud||[]).find(x=>x.id===m.id);
    const tag=m.owner?(Sync.canSync()?'<span class="tag">☁ na nuvem</span>':'<span class="tag warn">☁ confirme o e-mail</span>'):'<span class="tag">neste aparelho</span>';
    const newer=r&&r.at>(m.at||0)?' <span class="tag warn">versão mais nova na nuvem</span>':'';
    return`<div class="trow ${isCur?'cur':''}"><div class="tinfo"><b>${esc(m.name)}</b>${isCur?' <span class="tag on">aberto</span>':''}<br><span class="hint">${m.cats||0} categoria${m.cats===1?'':'s'} · ${m.teams||0} dupla${m.teams===1?'':'s'} · ${when(m.at)} ${tag}${newer}</span></div><div class="row"><button class="btn sm" data-act="tOpen" data-id="${m.id}">${isCur?'Continuar':'Abrir'}</button><button class="btn ghost sm" data-act="tDup" data-id="${m.id}">Duplicar</button>${Sync.canSync()&&!m.owner?`<button class="btn ghost sm" data-act="tCloud" data-id="${m.id}">Salvar na nuvem</button>`:''}<button class="btn ghost sm" data-act="tDel" data-id="${m.id}">Excluir</button></div></div>`;
  }).join('');
  rows+=cloudOnly.map(x=>`<div class="trow"><div class="tinfo"><b>${esc(x.name)}</b> <span class="tag">☁ só na nuvem</span><br><span class="hint">${when(x.at)}</span></div><div class="row"><button class="btn sm" data-act="tPull" data-id="${x.id}">Baixar e abrir</button><button class="btn ghost sm" data-act="tDel" data-id="${x.id}" data-cloud="1">Excluir</button></div></div>`).join('');
  return`<section class="card"><h2>Conta</h2>${acc}</section><section class="card"><h2>Meus torneios <span class="count">${list.length+cloudOnly.length}</span></h2>${rows||'<div class="empty">Nenhum torneio ainda.</div>'}<button class="btn block" data-act="tNew">+ Novo torneio</button></section>`;
}
function vSettings(){
  const c=S.cfg;
  const hh=ts=>new Date(ts).toLocaleTimeString('pt-BR');
  let h=`<section class="card"><h2>Salvar</h2><p class="hint" style="margin-top:0">As alterações já são gravadas sozinhas a cada mudança. Use o botão para gravar agora e conferir.</p><button class="btn block" data-act="saveNow" style="margin-top:0">Salvar alterações</button><p class="hint">${ui.savedAt?'Última gravação neste aparelho às '+hh(ui.savedAt)+'.':'Nenhuma alteração nesta sessão ainda.'} ${cloudOn(S)?'<span class="syncst">'+esc(ui.syncMsg)+'</span>':'Este torneio está salvo só neste aparelho.'}</p></section>
<section class="card"><h2>Torneio</h2><label>Nome<input value="${esc(c.name)}" data-change="cfg" data-k="name"></label></section>
<section class="card"><h2>Quadras e horários</h2><div class="two"><label>Quadras<input type="number" inputmode="numeric" min="1" max="12" value="${c.courts}" data-change="cfg" data-k="courts"></label><label>Primeiro jogo do dia<input type="time" value="${esc(c.start)}" data-change="cfg" data-k="start"></label><label>Intervalo na quadra (min)<input type="number" inputmode="numeric" min="0" max="120" value="${c.gap}" data-change="cfg" data-k="gap"></label><label>Descanso mínimo da dupla (min)<input type="number" inputmode="numeric" min="0" max="120" value="${c.rest}" data-change="cfg" data-k="rest"></label></div><p class="hint">Cada quadra é reaproveitada assim que libera: a próxima categoria entra na quadra quando o último jogo anterior termina (mais o intervalo). A agenda se recalcula na hora.</p></section>`;
  h+=`<section class="card"><h2>Categorias <span class="count">${S.cats.length}</span></h2><p class="hint">A ordem define a prioridade nas quadras: categorias de cima são agendadas primeiro.</p>`+S.cats.map((c,i)=>`<div class="catrow"><span class="nm"><b>${esc(c.name)}</b><br><span class="hint">${c.teams.length} duplas · jogos de ${c.dur} min${c.ko===false?' · sem mata-mata':''}${c.notBefore?' · a partir de '+esc(c.notBefore):''}</span></span><button class="ico" data-act="catUp" data-id="${c.id}" ${i===0?'disabled':''} aria-label="Subir">↑</button><button class="ico" data-act="catDown" data-id="${c.id}" ${i===S.cats.length-1?'disabled':''} aria-label="Descer">↓</button><button class="ico" data-act="editCat" data-id="${c.id}" aria-label="Editar">✎</button></div>`).join('')+`<button class="btn block" data-act="newCat">+ Nova categoria</button></section>`;
  h+=`<section class="card"><h2>Cópia de segurança</h2><p class="hint">${cloudOn(S)?'Este torneio já é salvo na nuvem a cada alteração. ':'Este torneio está salvo só neste aparelho — baixe um arquivo de vez em quando (ou entre na sua conta para salvar na nuvem). '}Você também pode guardar uma cópia em arquivo ou levá-la para outro aparelho.</p><div class="row"><button class="btn ghost" data-act="bkdl">Baixar arquivo (.json)</button></div><label style="margin-top:10px">Restaurar de arquivo<input type="file" accept=".json,application/json" data-change="bkfile"></label><details style="margin-top:10px"><summary>Copiar e colar como texto</summary><textarea id="bk" rows="4" placeholder="Cole aqui um backup para restaurar"></textarea><div class="row" style="margin-top:8px"><button class="btn ghost" data-act="backup">Gerar texto</button><button class="btn ghost" data-act="restore">Restaurar texto</button></div></details></section>
${vLive()}
<section class="card"><h2>Começar de novo</h2><button class="btn danger" data-act="resetAll">Apagar tudo e criar novo torneio</button></section>`;
  return h;
}
const ICON={"duplas":"<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/><path d=\"M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8\"/>","grupos":"<rect x=\"3\" y=\"3\" width=\"7.5\" height=\"7.5\" rx=\"2\"/><rect x=\"13.5\" y=\"3\" width=\"7.5\" height=\"7.5\" rx=\"2\"/><rect x=\"3\" y=\"13.5\" width=\"7.5\" height=\"7.5\" rx=\"2\"/><rect x=\"13.5\" y=\"13.5\" width=\"7.5\" height=\"7.5\" rx=\"2\"/>","jogos":"<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3.2 2\"/>","mata":"<path d=\"M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z\"/><path d=\"M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3\"/>","ajustes":"<path d=\"M4 6h9M19 6h1M4 12h3M13 12h7M4 18h11M21 18h-1\"/><circle cx=\"16\" cy=\"6\" r=\"2.2\"/><circle cx=\"10\" cy=\"12\" r=\"2.2\"/><circle cx=\"18\" cy=\"18\" r=\"2.2\"/>"};
const ic=k=>`<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>`;
const TABS=[['duplas','Duplas'],['grupos','Grupos'],['jogos','Jogos'],['mata','Mata-mata'],['ajustes','Ajustes']];
function renderSub(){
  const D=ui.D;if(!D)return;
  /* botão Salvar do cabeçalho: ponto âmbar = gravando na nuvem; vermelho = a nuvem não recebeu a última alteração */
  const sb=$('#savebtn');
  if(sb){
    sb.classList.toggle('pend',!!pt);sb.classList.toggle('err',!!ui.cloudErr&&cloudOn(S));
    sb.title=ui.savedAt?'Salvar alterações (última gravação às '+new Date(ui.savedAt).toLocaleTimeString('pt-BR')+')':'Salvar alterações';
  }
  if(ui.tab==='torneios'){$('#title').textContent='Meus torneios';$('#sub').innerHTML='<span>'+esc(Sync.signedIn()?Sync.email():'neste aparelho')+'</span>';return;}
  $('#title').textContent=S.cfg.name;
  const nt=S.cats.reduce((a,c)=>a+c.teams.length,0);
  const chip=(t,c)=>`<span${c?` class="${c}"`:''}>${esc(t)}</span>`;
  $('#sub').innerHTML=chip(nt+(nt===1?' dupla':' duplas'))+chip(S.cfg.courts+(S.cfg.courts>1?' quadras':' quadra'))+(D.sched.end!=null?chip('termina '+fmt(D.sched.end)):'')+(cloudOn(S)?(ui.cloudErr?chip('sem sincronizar','cl err'):chip('na nuvem','cl')):'');
}
function render(){
  const C=cur();S.cur=C.id;
  const D=derive(S);ui.D=D;
  renderSub();
  /* selos de andamento: duplas cadastradas; ✓ quando o passo está feito; nº de jogos que ainda faltam */
  const nTeams=S.cats.reduce((a,c)=>a+c.teams.length,0),L=D.sched.list;
  const pend=L.filter(x=>!D.info[x.gid].done).length,koPend=L.filter(x=>D.info[x.gid].phase==='ko'&&!D.info[x.gid].prov&&!D.info[x.gid].done).length;
  const BD={
    duplas:nTeams?[String(nTeams),'']:null,
    grupos:S.cats.some(c=>c.groups)?['✓','ok']:null,
    jogos:L.length?(pend?[String(pend),'todo']:['✓','ok']):null,
    mata:S.cats.some(c=>c.bracket)?(koPend?[String(koPend),'todo']:['✓','ok']):null
  };
  const TIP={duplas:'duplas cadastradas',grupos:'grupos sorteados',jogos:pend+' jogos pendentes',mata:koPend+' jogos do mata-mata pendentes'};
  $('#tabs').innerHTML=TABS.map(([k,l])=>{const b=BD[k];return`<button data-tab="${k}" class="${ui.tab===k?'on':''}">${ic(k)}<span>${l}</span>${b?`<i class="bd ${b[1]}" title="${b[0]==='✓'?'concluído':TIP[k]}">${b[0]}</i>`:''}</button>`;}).join('');
  const v={duplas:vTeams,grupos:vGroups,jogos:vGames,mata:vKO,ajustes:vSettings,torneios:vHome}[ui.tab]||vTeams;
  const scoped=['duplas','grupos','mata'].includes(ui.tab);
  $('#app').innerHTML=(scoped?catBar(C):'')+v(D,C);
}

/* ---------- actions ---------- */
function normName(s){
  s=s.trim().replace(/\s+/g,' ');
  if(s.includes('/'))s=s.split('/').map(x=>x.trim()).filter(Boolean).join(' / ');
  return s;
}
/* ---------- importação de planilha ---------- */
function importPlan(plan){
  return plan.cats.map(g=>{
    const C=g.name?S.cats.find(c=>_nz(c.name)===_nz(g.name)):cur();
    const have=new Set(C?C.teams.map(t=>t.name.toLowerCase()):[]);
    const add=g.teams.filter(n=>!have.has(n.toLowerCase()));
    return{g,C,add,skip:g.teams.length-add.length};
  });
}
async function onFile(el){
  const f=el.files&&el.files[0];if(!f)return;
  try{
    if(/\.xls$/i.test(f.name))throw new Error('salve como .xlsx ou .csv (formato .xls antigo não é aceito)');
    if(f.size>MAX_FILE)throw new Error('arquivo grande demais (máximo 8 MB)');
    const buf=await f.arrayBuffer();
    const rows=(/\.xlsx$/i.test(f.name)||isZip(buf))?await parseXlsx(buf):parseCSV(decodeText(buf));
    const plan=rowsToTeams(rows);
    if(!plan.total){toast('Nenhuma dupla encontrada na planilha');return;}
    ui.imp=plan;
    const ip=importPlan(plan),n=ip.reduce((s,x)=>s+x.add.length,0);
    const li=ip.map(x=>{
      const nome=x.g.name||(x.C&&x.C.name)||'';
      const ex=x.add.slice(0,3).map(esc).join('; ')+(x.add.length>3?'; …':'');
      return`<li><b>${esc(nome)}</b>${x.C?'':' <span class="hint">(categoria nova)</span>'}: ${x.add.length} dupla${x.add.length===1?'':'s'}${x.skip?', '+x.skip+' já cadastrada'+(x.skip>1?'s (ignoradas)':' (ignorada)'):''}${x.C&&x.C.groups&&x.add.length?'<br><span class="hint">O sorteio desta categoria será desfeito.</span>':''}${ex?'<br><span class="hint">'+ex+'</span>':''}</li>`;}).join('');
    openModal(`<p><b>Importar planilha</b></p><p class="hint" style="margin-top:0">${plan.total} dupla${plan.total===1?'':'s'} lida${plan.total===1?'':'s'}${plan.dups?'; '+plan.dups+' repetida'+(plan.dups>1?'s':'')+' na própria planilha (ignorada'+(plan.dups>1?'s':'')+')':''}.</p><ul class="q-list" style="padding-left:18px">${li}</ul>${n?'':'<p class="hint">Todas já estão cadastradas; nada a importar.</p>'}<div class="acts" style="margin-top:14px"><button class="btn ghost" data-m="no">Cancelar</button>${n?'<button class="btn" data-m="impok">Importar '+n+'</button>':''}</div>`);
  }catch(e){toast('Não foi possível ler a planilha: '+e.message);}
  el.value='';
}
function applyImport(){
  const ip=importPlan(ui.imp);let n=0,created=0;
  ip.forEach(x=>{
    if(!x.add.length)return;
    let C=x.C;
    if(!C){C=newCat('c'+(S.nextCat++),x.g.name,{dur:cur().dur});S.cats.push(C);created++;}
    if(C.groups)wipe(C);
    x.add.forEach(nm=>C.teams.push({id:'t'+(C.nextId++),name:nm}));n+=x.add.length;
  });
  ui.imp=null;commit();
  toast(n+' dupla'+(n===1?'':'s')+' importada'+(n===1?'':'s')+(created?' · '+created+' categoria'+(created>1?'s':'')+' criada'+(created>1?'s':''):''));
}
function addTeams(C,names){
  const have=new Set(C.teams.map(t=>t.name.toLowerCase()));
  const add=[];let dup=0;
  names.forEach(n=>{n=normName(n);if(!n)return;if(have.has(n.toLowerCase())){dup++;return;}have.add(n.toLowerCase());add.push(n);});
  if(!add.length){toast(dup?'Essa dupla já está cadastrada nesta categoria':'Informe o nome da dupla');return false;}
  guardWipe(C,()=>{add.forEach(n=>C.teams.push({id:'t'+(C.nextId++),name:n}));});
  if(dup)toast(dup+' repetida(s) ignorada(s)');
  return true;
}
/* Toda alteração de placar (digitar, W.O., limpar) passa por aqui. Se o jogo é da fase de grupos e o
   mata-mata já existe, uma correção que muda classificados/cruzamentos pede confirmação e refaz a chave. */
function koDoneCount(C){return koMatches(C).filter(m=>m.result).length;}
function resetKO(C){
  Object.keys(C.results).forEach(k=>{if(k[0]==='K')delete C.results[k];});
  [S.overrides,S.pins||{}].forEach(o=>Object.keys(o).forEach(k=>{if(k.startsWith(C.id+'/K'))delete o[k];}));
  C.bracket=null;
}
/* Retirar dupla (desistência/lesão): jogos pendentes viram W.O.; se isso muda os classificados com a chave já feita, confirma antes. */
function retireTeam(C,t){
  const snap=JSON.stringify(C.results);
  t.out=true;
  const n=autoWO(C);
  if(C.bracket){
    let nb=null;try{nb=bracketSlots(C);}catch(e){}
    const same=nb&&JSON.stringify(nb)===JSON.stringify({size:C.bracket.size,slots:C.bracket.slots,n:C.bracket.n});
    if(!same){
      confirmBox('Retirar esta dupla muda os classificados ou o cruzamento do mata-mata. A chave será refeita e os resultados do mata-mata desta categoria serão apagados. Continuar?','Retirar e refazer a chave').then(ok=>{
        if(!ok){C.results=JSON.parse(snap);t.out=false;return render();}
        resetKO(C);if(nb&&groupsDone(C))createBracket(C);autoWO(C);
        commit();toast('Dupla retirada; mata-mata refeito');
      });
      return;
    }
  }
  commit();toast(n?'Dupla retirada: '+n+' jogo'+(n>1?'s':'')+' por W.O.':'Dupla retirada');
}
function warnConflicts(){const n=conflicts(ui.D).length;if(n)toast('⚠ '+n+' conflito'+(n>1?'s':'')+' na agenda — veja o aviso no topo de Jogos');}
function applyBackup(o){
  if(!o||(!Array.isArray(o.teams)&&!Array.isArray(o.cats)))throw new Error('formato');
  const keep={id:S.id,owner:S.owner,pub:S.pub};
  S=migrate(o);S.id=keep.id;S.owner=keep.owner;S.pub=keep.pub;
  S.cats.forEach(C=>{if(C.bracket)autoWO(C,{group:false});});
}
/* ---------- torneios (abrir, criar, duplicar, excluir, nuvem) ---------- */
function goDefaultTab(){ui.tab=S.cats.some(c=>c.groups)?'jogos':(cur().teams.length>=2?'grupos':'duplas');ui.fcat='';ui.court=0;ui.moving=null;}
async function openT(id){
  await flushPush();
  let s=readT(id);const m=idx.list.find(x=>x.id===id);
  if(s&&m&&cloudOn(m)){
    const r=(ui.cloud||[]).find(x=>x.id===id);
    if(r&&r.at>(s.at||0)&&await confirmBox('Existe uma versão mais recente deste torneio na nuvem (editada em outro aparelho). Usar a da nuvem?','Usar a da nuvem')){
      try{const c=await Sync.get(id);if(c){c.id=id;c.owner=Sync.uid();s=migrate(c);lsSet(TK(id),JSON.stringify(s));}}catch(e){toast('Não foi possível baixar da nuvem: '+e.message);}
    }
  }
  if(!s){toast('Torneio não encontrado neste aparelho');return;}
  S=s;idx.cur=id;const i=idx.list.findIndex(x=>x.id===id);if(i>=0)idx.list[i]=metaOf(s);lsSet(IDXK,JSON.stringify(idx));
  goDefaultTab();render();window.scrollTo(0,0);
}
async function refreshCloud(){
  if(!Sync.configured()||!Sync.signedIn())return;
  try{ui.cloud=await Sync.list();}catch(e){ui.cloud=null;toast('Não foi possível ler a nuvem: '+e.message);}
  if(ui.tab==='torneios')render();
}
function afterAuth(){ui.syncMsg='';ui.cloud=null;ensureVisible();render();refreshCloud();if(cloudOn(S))schedulePush(S);}
async function doLogout(){
  await flushPush();Sync.logout();clearTimeout(pt);pt=null;
  ui.cloud=null;ui.syncMsg='';ui.cloudErr=false;ensureVisible();goDefaultTab();ui.tab='torneios';render();toast('Você saiu da conta');
}
function setResult(m,rec){
  const C=catOf(m.cat),old=C.results[m.lid],before=C.bracket?koDoneCount(C):0;
  if(rec)C.results[m.lid]=rec;else delete C.results[m.lid];
  if(m.phase==='group'&&C.bracket){
    let nb=null;try{nb=bracketSlots(C);}catch(e){}
    const same=nb&&JSON.stringify(nb)===JSON.stringify({size:C.bracket.size,slots:C.bracket.slots,n:C.bracket.n});
    if(!same){
      confirmBox('Esta correção muda os classificados ou o cruzamento do mata-mata. A chave será refeita e os resultados do mata-mata desta categoria serão apagados. Continuar?','Corrigir e refazer a chave').then(ok=>{
        if(!ok){if(old)C.results[m.lid]=old;else delete C.results[m.lid];return render();}
        resetKO(C);if(nb&&groupsDone(C))createBracket(C);
        commit();toast('Placar corrigido; mata-mata refeito');
      });
      return;
    }
  }
  commit();
  if(C.bracket&&koDoneCount(C)<before-(m.phase==='ko'&&!rec?1:0))toast('Placar corrigido; jogos seguintes que dependiam dele foram desconsiderados');
  else toast(rec?'Placar salvo':'Placar removido');
}
function onScore(inp){
  const card=inp.closest('[data-mid]'),gid=card.dataset.mid,ins=card.querySelectorAll('input.sc');
  const m=ui.D.info[gid];
  const va=ins[0].value.trim(),vb=ins[1].value.trim();
  if(va===''&&vb==='')return setResult(m,null);
  if(va===''||vb==='')return;
  const a=parseInt(va,10),b=parseInt(vb,10);
  if(!(a>=0&&b>=0)){toast('Placar inválido');return render();}
  if(a===b){toast('Não há empate: informe o placar final');return render();}
  const rec={a,b};
  if(m.phase==='ko'){rec.ta=m.a;rec.tb=m.b;}
  setResult(m,rec);
}
const LIM={courts:[1,12],gap:[0,120],rest:[0,120]},LIMC={groupSize:[2,12],qualify:[1,8],target:[2,64]};
function onCfg(el){
  const k=el.dataset.k;
  if(k==='name')S.cfg.name=el.value.trim()||DEFAULT_CFG.name;
  else if(k==='start')S.cfg.start=el.value||'08:00';
  else{const[lo,hi]=LIM[k];let v=parseInt(el.value,10);if(isNaN(v))v=DEFAULT_CFG[k];S.cfg[k]=Math.min(hi,Math.max(lo,v));}
  commit();
}
function onCat(el){
  const C=cur(),k=el.dataset.k;
  if(k==='third')C.third=el.checked;
  else{const[lo,hi]=LIMC[k];let v=parseInt(el.value,10);if(isNaN(v))v=4;C[k]=Math.min(hi,Math.max(lo,v));}
  commit();
}
function catModal(C){
  const d=C?C.dur:(cur().dur||15);
  openModal(`<p><b>${C?'Editar categoria':'Nova categoria'}</b></p><label>Nome<input id="cn" value="${C?esc(C.name):''}" placeholder="Ex.: Masculino Open"></label><div class="two" style="margin:8px 0 0"><label>Duração do jogo (min)<input id="cd" type="number" inputmode="numeric" min="5" max="180" value="${d}"></label><label>Não começar antes de<input id="cb" type="time" value="${C?esc(C.notBefore):''}"></label></div><p class="hint">Deixe o horário vazio para a categoria começar assim que houver quadra livre.</p><label class="chk"><input type="checkbox" id="ck" ${!C||C.ko!==false?'checked':''}> Terá mata-mata</label><p class="hint" style="margin-top:0">Desmarque para categorias só de fase de grupos: não reserva quadras para mata-mata nem oferece chaveamento.</p><div class="acts" style="margin-top:14px">${C?`<button class="btn danger" style="margin-right:auto" data-m="catdel" data-id="${C.id}">Excluir</button>`:''}<button class="btn ghost" data-m="no">Cancelar</button><button class="btn" data-m="catsave" data-id="${C?C.id:''}">Salvar</button></div>`);
  setTimeout(()=>{const f=$('#cn');f&&f.focus();},0);
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act],[data-m],[data-tab]');if(!el||el.disabled)return;
  if(el.dataset.m){
    const m=el.dataset.m;
    if(m==='save'){const C=cur(),v=normName($('#en').value);if(!v)return toast('Informe o nome');const t=C.teams.find(x=>x.id===el.dataset.id);if(C.teams.some(x=>x.id!==t.id&&x.name.toLowerCase()===v.toLowerCase()))return toast('Nome já usado');t.name=v;closeModal();return commit();}
    if(m==='catsave'){
      const name=$('#cn').value.trim();if(!name)return toast('Informe o nome da categoria');
      let dur=parseInt($('#cd').value,10);if(isNaN(dur))dur=15;dur=Math.min(180,Math.max(5,dur));
      const nb=$('#cb').value||'',ko=$('#ck').checked;
      const id=el.dataset.id;
      if(id){const C=catOf(id);if(!ko&&C.bracket)return toast('Antes, desfaça o mata-mata desta categoria (aba Mata-mata › Refazer chaveamento)');C.name=name;C.dur=dur;C.notBefore=nb;C.ko=ko;}
      else{const nid='c'+(S.nextCat++);S.cats.push(newCat(nid,name,{dur,notBefore:nb,ko}));S.cur=nid;ui.tab='duplas';}
      closeModal();return commit();
    }
    if(m==='pwok'){
      const p0=$('#pw0').value,p1=$('#pw1').value,p2=$('#pw2').value;
      if(!p0)return toast('Informe a senha atual');
      if(p1.length<10)return toast('A nova senha precisa ter ao menos 10 caracteres');
      if(p1!==p2)return toast('A confirmação não confere com a nova senha');
      if(p1===p0)return toast('A nova senha deve ser diferente da atual');
      el.disabled=true;
      Sync.changePassword(p0,p1).then(()=>{closeModal();toast('Senha alterada');},e=>{toast(e.message);el.disabled=false;});
      return;
    }
    if(m==='delok'){
      const pw=$('#dpw').value;if(!pw)return toast('Digite sua senha para confirmar');
      const uid=Sync.uid();el.disabled=true;
      Sync.deleteAccount(pw).then(()=>{
        /* as cópias deste aparelho continuam, agora como torneios só locais */
        idx.list.forEach(x=>{if(x.owner===uid){const s=x.id===S.id?S:readT(x.id);if(s){s.owner='';s.pub=null;lsSet(TK(s.id),JSON.stringify(s));}x.owner='';}});
        lsSet(IDXK,JSON.stringify(idx));
        clearTimeout(pt);pt=null;ui.cloud=null;ui.syncMsg='';ui.cloudErr=false;
        closeModal();ui.tab='torneios';render();toast('Conta excluída. Seus torneios continuam neste aparelho.');
      },e=>{toast(e.message);el.disabled=false;});
      return;
    }
    if(m==='impok'){closeModal();return applyImport();}
    if(m==='tnok'){
      const nm=$('#tn').value.trim()||'Novo torneio';closeModal();
      flushPush().then(()=>{S=blankT(nm);ui.cloud=null;ui.fcat='';ui.court=0;ui.moving=null;ui.tab='duplas';commit();toast('Torneio criado');});
      return;
    }
    if(m==='catdel'){
      closeModal();
      if(S.cats.length<2)return toast('É preciso manter ao menos uma categoria');
      const C=catOf(el.dataset.id);
      confirmBox('Excluir "'+C.name+'" com todas as duplas e resultados?','Excluir').then(ok=>{if(ok){clearOverrides(S,C);S.cats=S.cats.filter(x=>x!==C);S.cur=S.cats[0].id;commit();}});
      return;
    }
    closeModal();if(modalRes){modalRes(m==='yes');modalRes=null;}return;
  }
  if(el.dataset.tab){ui.tab=el.dataset.tab;ui.swap=false;ui.sel=null;render();window.scrollTo(0,0);return;}
  const a=el.dataset.act,id=el.dataset.id,C=cur();
  if(ui.drawer&&a!=='drawerClose'&&el.closest('#drawer'))closeDrawer();
  switch(a){
    case'menu':openDrawer();break;
    case'drawerClose':closeDrawer();break;
    case'goSettings':ui.tab='ajustes';render();window.scrollTo(0,0);break;
    case'saveNow':{
      /* aplica o campo que ainda está sendo editado (o "change" normal só dispara ao sair do campo) */
      const ae=document.activeElement;
      if(ae&&ae.dataset&&(ae.dataset.change||(ae.classList&&ae.classList.contains('sc'))))ae.dispatchEvent(new Event('change',{bubbles:true}));
      else if(ae&&ae.blur)ae.blur();
      setTimeout(async()=>{
        save();
        if(cloudOn(S)){await pushNow(S);toast(ui.cloudErr?'Salvo neste aparelho, mas NÃO foi para a nuvem':'Alterações salvas na nuvem');}
        else toast('Alterações salvas neste aparelho');
        render();
      },0);
      break;}
    case'pwOpen':openModal(`<p><b>Alterar senha</b></p><label>Senha atual<input id="pw0" type="password" autocomplete="current-password"></label><label style="margin-top:8px">Nova senha (mín. 10 caracteres)<input id="pw1" type="password" autocomplete="new-password"></label><label style="margin-top:8px">Repita a nova senha<input id="pw2" type="password" autocomplete="new-password"></label><div class="acts" style="margin-top:14px"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn" data-m="pwok">Alterar senha</button></div>`);setTimeout(()=>{const f=$('#pw0');f&&f.focus();},0);break;
    case'authReset2':Sync.reset(Sync.email()).then(()=>toast('Se existir uma conta com este e-mail, enviamos o link para redefinir a senha'),e=>toast(e.message));break;
    case'delAcc':openModal(`<p><b>Excluir minha conta</b></p><p class="hint" style="margin-top:0">Isso apaga sua conta e <b>todos os seus torneios na nuvem</b>, inclusive os links dos atletas. As cópias salvas <b>neste aparelho</b> continuam, só que sem conta. Não dá para desfazer.</p><label>Digite sua senha para confirmar<input id="dpw" type="password" autocomplete="current-password"></label><div class="acts" style="margin-top:14px"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn danger" data-m="delok">Excluir conta</button></div>`);setTimeout(()=>{const f=$('#dpw');f&&f.focus();},0);break;
    case'selCat':S.cur=id;ui.swap=false;ui.sel=null;commit();break;
    case'newCat':catModal(null);break;
    case'editCat':catModal(id?catOf(id):C);break;
    case'catUp':case'catDown':{const i=S.cats.findIndex(c=>c.id===id),j=a==='catUp'?i-1:i+1;if(j>=0&&j<S.cats.length){[S.cats[i],S.cats[j]]=[S.cats[j],S.cats[i]];commit();}break;}
    case'addTeam':{const p1=$('#p1').value.trim(),p2=$('#p2').value.trim();const ok=addTeams(C,[p1&&p2?p1+' / '+p2:(p1||p2)]);if(ok)setTimeout(()=>{const f=$('#p1');f&&f.focus();},0);break;}
    case'bulk':addTeams(C,$('#bulk').value.split('\n'));break;
    case'editTeam':{const t=C.teams.find(x=>x.id===id);openModal(`<p><b>Editar dupla</b></p><input id="en" value="${esc(t.name)}"><div class="acts" style="margin-top:12px"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn" data-m="save" data-id="${id}">Salvar</button></div>`);setTimeout(()=>{const f=$('#en');f&&f.focus();},0);break;}
    case'delTeam':guardWipe(C,()=>{C.teams=C.teams.filter(x=>x.id!==id);});break;
    case'draw':{
      const go=()=>{drawGroups(C);clearOverrides(S,C);autoCourtsIfNeeded(C);autoWO(C);ui.swap=false;ui.sel=null;commit();toast('Grupos sorteados e agenda gerada');};
      if(C.groups){const pr=progressOf(C),extra=C.bracket?(pr?' e ':'')+'o mata-mata':'';
        const q=(pr||C.bracket)?typedConfirm('Sortear de novo troca todas as duplas de grupo e apaga '+(pr||'')+extra+' desta categoria. Não dá para voltar.','SORTEAR','Sortear de novo'):confirmBox('Os grupos já foram sorteados. Sortear de novo troca as duplas de grupo. Continuar?','Sortear de novo');
        q.then(ok=>{if(ok)go();});}
      else go();break;}
    case'qmode':{
      const v=el.dataset.v;
      if(C.qualMode===v)break;
      if(C.bracket)return toast('Refaça o chaveamento antes de mudar o critério');
      C.qualMode=v;
      if(v==='best'){const pl=qualPlan(C);if(C.target<=pl.direct){let t=1;while(t<=pl.direct)t*=2;C.target=Math.min(t,pl.N);}}
      commit();break;}
    case'swapMode':ui.swap=!ui.swap;ui.sel=null;render();break;
    case'pick':{
      if(!ui.sel){ui.sel=id;render();break;}
      if(ui.sel===id){ui.sel=null;render();break;}
      let ga,gb;C.groups.forEach(g=>{const i=g.teams.indexOf(ui.sel),j=g.teams.indexOf(id);if(i>=0)ga=[g,i];if(j>=0)gb=[g,j];});
      ga[0].teams[ga[1]]=id;gb[0].teams[gb[1]]=ui.sel;ui.sel=null;commit();break;}
    case'autoCourts':autoCourts(S,C);commit();toast('Grupos divididos pelas quadras');break;
    case'gcourt':{const g=+el.dataset.g,c=+el.dataset.c,cur2=new Set(courtList(S,C,'g',g));if(cur2.has(c)){if(cur2.size>1)cur2.delete(c);else return toast('Mantenha ao menos uma quadra');}else cur2.add(c);C.groupCourts[g]=[...cur2].sort((x,y)=>x-y);commit();break;}
    case'kcount':{
      const n=+el.dataset.n,l=courtList(S,C,'k').slice(0,n);                 // reduzindo, mantém as primeiras escolhidas
      for(let c=1;l.length<n&&c<=(S.cfg.courts|0);c++)if(!l.includes(c))l.push(c);   // aumentando, acrescenta as de menor número
      C.koCourts=l.sort((x,y)=>x-y);commit();break;}
    case'kphase':{
      const k=el.dataset.k,c=+el.dataset.c,base=courtList(S,C,'k');
      C.koRoundCourts=C.koRoundCourts||{};
      const cur2=new Set(koCourtsByKey(S,C,k));
      if(cur2.has(c)){if(cur2.size>1)cur2.delete(c);else return toast('Mantenha ao menos uma quadra');}else cur2.add(c);
      const l=[...cur2].sort((x,y)=>x-y);
      if(JSON.stringify(l)===JSON.stringify(base))delete C.koRoundCourts[k];   // igual ao padrão: volta a seguir o padrão
      else C.koRoundCourts[k]=l;
      commit();break;}
    case'kphaseReset':if(C.koRoundCourts)delete C.koRoundCourts[el.dataset.k];commit();break;
    case'kcourt':{const c=+el.dataset.c,cur2=new Set(courtList(S,C,'k'));if(cur2.has(c)){if(cur2.size>1)cur2.delete(c);else return toast('Mantenha ao menos uma quadra');}else cur2.add(c);C.koCourts=[...cur2].sort((x,y)=>x-y);commit();break;}
    case'fcat':ui.fcat=id||'';render();break;
    case'court':ui.court=+el.dataset.n;render();break;
    case'view':ui.view=el.dataset.v;render();break;
    case'pending':ui.pending=!ui.pending;render();break;
    case'delay':{const gid=el.dataset.gid,p=S.pins&&S.pins[gid],t=fmt(+el.dataset.start+5);if(p&&p.t)p.t=t;else S.overrides[gid]=t;commit();warnConflicts();break;}
    case'unover':{const gid=el.dataset.gid;delete S.overrides[gid];if(S.pins)delete S.pins[gid];commit();break;}
    case'ktoggle':ui.kopen=!(ui.kopen!=null?ui.kopen:!C.bracket);render();break;
    case'adj':ui.adj=ui.adj===el.dataset.gid?null:el.dataset.gid;render();break;
    case'moveFrom':ui.moving=ui.moving===el.dataset.gid?null:el.dataset.gid;render();if(ui.moving)toast('Agora toque em “Trocar com este” no outro jogo');break;
    case'moveTo':{
      const a=ui.moving,b=el.dataset.gid,by=ui.D.sched.by;
      if(!a||!by[a]||!by[b]){ui.moving=null;render();break;}
      const pa=by[a],pb=by[b];
      S.pins=S.pins||{};
      S.pins[a]={c:pb.court,t:fmt(pb.start)};S.pins[b]={c:pa.court,t:fmt(pa.start)};
      delete S.overrides[a];delete S.overrides[b];
      ui.moving=null;commit();toast('Jogos trocados de lugar');warnConflicts();break;}
    case'outTeam':{
      const t=C.teams.find(x=>x.id===id);
      confirmBox('Retirar “'+t.name+'”? Os jogos que ainda não foram disputados viram W.O. (18×0) para os adversários; os já disputados continuam valendo.','Retirar dupla').then(ok=>{if(ok)retireTeam(C,t);});
      break;}
    case'reinTeam':{const t=C.teams.find(x=>x.id===id);t.out=false;commit();toast('Dupla reinscrita. Os W.O. já lançados continuam; use “limpar” nos jogos para desfazê-los');break;}
    case'wo':{
      const m=ui.D.info[el.dataset.mid],side=el.dataset.side;
      const name=side==='a'?m.aName:m.bName;
      const apply=()=>{const rec={a:side==='a'?18:0,b:side==='b'?18:0,wo:true};if(m.phase==='ko'){rec.ta=m.a;rec.tb=m.b;}setResult(m,rec);};
      if(m.result&&!m.result.wo)confirmBox('Substituir o placar lançado por W.O. (18×0 para '+name+')?','Aplicar W.O.').then(ok=>{if(ok)apply();});
      else apply();
      break;}
    case'clear':{const m=ui.D.info[el.dataset.mid];setResult(m,null);break;}
    case'makeBracket':try{createBracket(C);commit();}catch(err){toast(err.message);}break;
    case'resetBracket':confirmBox('Os resultados do mata-mata desta categoria serão apagados. Continuar?','Refazer').then(ok=>{if(ok){resetKO(C);commit();}});break;
    case'backup':{const j=JSON.stringify(S);const t=$('#bk');t.value=j;t.select();try{navigator.clipboard.writeText(j).then(()=>toast('Backup copiado'),()=>toast('Selecione o texto e copie'));}catch(err){toast('Selecione o texto e copie');}break;}
    case'restore':{try{applyBackup(JSON.parse($('#bk').value));commit();toast('Backup restaurado');}catch(err){toast('Backup inválido');}break;}
    case'bkdl':{
      const url=URL.createObjectURL(new Blob([JSON.stringify(S,null,1)],{type:'application/json'}));
      const l=document.createElement('a');l.href=url;l.download='torneio-'+String(S.cfg.name||'torneio').normalize('NFD').replace(/[^\w-]+/g,'_')+'.json';document.body.appendChild(l);l.click();l.remove();
      setTimeout(()=>URL.revokeObjectURL(url),2000);toast('Arquivo de backup baixado');break;}
    case'tpl':{
      const url=URL.createObjectURL(new Blob([csvTemplate()],{type:'text/csv;charset=utf-8'}));
      const l=document.createElement('a');l.href=url;l.download='modelo-duplas.csv';document.body.appendChild(l);l.click();l.remove();
      setTimeout(()=>URL.revokeObjectURL(url),2000);break;}
    /* conta */
    case'authLogin':case'authSignup':{
      const em=$('#aem').value.trim(),pw=$('#apw').value;
      if(!em||!pw){toast('Informe e-mail e senha');break;}
      el.disabled=true;
      (a==='authLogin'?Sync.login(em,pw):Sync.signUp(em,pw)).then(r=>{
        toast(a==='authLogin'?(Sync.canSync()?'Conectado':'Conectado. Confirme seu e-mail para salvar na nuvem'):(r&&r.emailSent?'Conta criada. Enviamos um e-mail para confirmar seu endereço':'Conta criada, mas não conseguimos enviar o e-mail de confirmação. Toque em “Reenviar e-mail”'));
        afterAuth();
      },e=>{toast(e.message);el.disabled=false;});
      break;}
    case'authGoogle':el.disabled=true;Sync.googleLogin().then(()=>{toast(Sync.canSync()?'Conectado com o Google':'Conectado. Confirme seu e-mail para salvar na nuvem');afterAuth();},e=>{toast(e.message);el.disabled=false;});break;
    case'verCheck':Sync.refreshVerified().then(okv=>{
      if(okv){toast('E-mail confirmado. Seus torneios agora podem ser salvos na nuvem.');afterAuth();}
      else{toast('Ainda não confirmado. Abra o link do e-mail enviado para '+Sync.email()+' e volte aqui.');render();}
    },e=>toast(e.message));break;
    case'verResend':Sync.sendVerification().then(()=>toast('Enviamos o e-mail de novo. Olhe também a caixa de spam.'),e=>toast(e.message));break;
    case'authReset':{const em=$('#aem').value.trim();if(!em){toast('Digite seu e-mail no campo acima');break;}Sync.reset(em).then(()=>toast('Se existir uma conta com este e-mail, enviamos o link para redefinir a senha'),e=>toast(e.message));break;}
    case'authLogout':doLogout();break;
    /* torneios */
    case'home':ui.tab='torneios';ui.swap=false;ui.sel=null;render();window.scrollTo(0,0);refreshCloud();break;
    case'tOpen':openT(id);break;
    case'tNew':openModal(`<p><b>Novo torneio</b></p><label>Nome<input id="tn" value="Novo torneio"></label><div class="acts" style="margin-top:14px"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn" data-m="tnok">Criar</button></div>`);setTimeout(()=>{const f=$('#tn');if(f){f.focus();f.select();}},0);break;
    case'tDup':{
      const src=id===S.id?S:readT(id);if(!src)break;
      const s=migrate(JSON.parse(JSON.stringify(src)));
      s.id=newId();s.owner=Sync.canSync()?Sync.uid():'';s.pub=null;s.at=Date.now();s.cfg.name=src.cfg.name+' (cópia)';
      lsSet(TK(s.id),JSON.stringify(s));idx.list.push(metaOf(s));lsSet(IDXK,JSON.stringify(idx));
      if(cloudOn(s))pushNow(s);
      toast('Torneio duplicado');render();break;}
    case'tDel':{
      const m=idx.list.find(x=>x.id===id),cl=(ui.cloud||[]).find(x=>x.id===id),name=m?m.name:(cl?cl.name:'torneio');
      const inCloud=!!(el.dataset.cloud||(m&&cloudOn(m)));
      confirmBox('Excluir “'+name+'”? '+(inCloud?'Isso apaga também a cópia na nuvem e o link dos atletas. ':'')+'Não dá para desfazer.','Excluir').then(async ok=>{
        if(!ok)return;
        try{if(inCloud)await Sync.remove(id);}catch(e){toast('Não foi possível excluir na nuvem: '+e.message);return;}
        if(S.id===id){clearTimeout(pt);pt=null;}
        try{localStorage.removeItem(TK(id));}catch(e){}
        idx.list=idx.list.filter(x=>x.id!==id);
        if(ui.cloud)ui.cloud=ui.cloud.filter(x=>x.id!==id);
        if(S.id===id){const v=idx.list.filter(visible)[0];S=(v&&readT(v.id))||blankT('');idx.cur=S.id;}
        lsSet(IDXK,JSON.stringify(idx));render();toast('Torneio excluído');
      });
      break;}
    case'tCloud':{
      if(!Sync.signedIn()){toast('Entre na sua conta primeiro');break;}
      if(!Sync.canSync()){toast('Confirme seu e-mail para salvar na nuvem');break;}
      const s=id===S.id?S:readT(id);if(!s)break;
      s.owner=Sync.uid();lsSet(TK(s.id),JSON.stringify(s));
      const i=idx.list.findIndex(x=>x.id===s.id);if(i>=0)idx.list[i]=metaOf(s);lsSet(IDXK,JSON.stringify(idx));
      pushNow(s).then(()=>{toast(ui.cloudErr?'Não foi possível salvar na nuvem':'Torneio salvo na nuvem');refreshCloud();render();});
      render();break;}
    case'tPull':{
      Sync.get(id).then(c=>{
        if(!c){toast('Torneio não encontrado na nuvem');return;}
        c.id=id;c.owner=Sync.uid();const s=migrate(c);
        lsSet(TK(id),JSON.stringify(s));if(!idx.list.some(x=>x.id===id))idx.list.push(metaOf(s));lsSet(IDXK,JSON.stringify(idx));
        openT(id);
      },e=>toast('Não foi possível baixar: '+e.message));
      break;}
    /* link ao vivo (usa o próprio salvamento na nuvem) */
    case'liveOn':S.pub={on:true};ui.syncMsg='';commit();pushNow(S);break;
    case'liveOff':S.pub=S.pub||{};S.pub.on=false;ui.syncMsg='';commit();break;
    case'liveShare':{const u=liveUrl();navigator.share({title:S.cfg.name,text:shareMessage(S.cfg.name,u),url:u}).catch(()=>{});break;}
    case'poster':{
      /* cartaz: só ele aparece na impressão (ver @media print em styles.css) */
      const u=liveUrl();
      $('#poster').innerHTML=`<div class="pbox"><h1>${esc(S.cfg.name)}</h1><p class="pt1">Acompanhe ao vivo: jogos, horários, grupos e mata-mata</p><div class="pqr">${qrSvg(u)}</div><p class="pt2">Aponte a câmera do celular para o QR code.<br>Não precisa de cadastro nem de senha.</p><p class="purl">${esc(u)}</p></div>`;
      document.body.classList.add('printing');
      window.addEventListener('afterprint',()=>{document.body.classList.remove('printing');$('#poster').innerHTML='';},{once:true});
      setTimeout(()=>window.print(),60);
      break;}
    case'liveNow':setSt('Publicando…');pushNow(S);break;
    case'liveCopy':{const u=liveUrl();try{navigator.clipboard.writeText(u).then(()=>toast('Link copiado'),()=>{const i=$('#lurl');i&&i.select();toast('Selecione e copie o link');});}catch(err){const i=$('#lurl');i&&i.select();toast('Selecione e copie o link');}break;}
    case'resetAll':confirmBox('Apagar todas as categorias, duplas e resultados DESTE torneio (os outros torneios não são afetados)?','Apagar tudo').then(ok=>{if(ok){const keep={id:S.id,owner:S.owner,pub:S.pub},nm=S.cfg.name;S=newState();S.id=keep.id;S.owner=keep.owner;S.pub=keep.pub;S.cfg.name=nm;ui.tab='duplas';commit();}});break;
  }
});
/* ao sortear, se ainda não há quadras definidas para os grupos e há mais de uma quadra, divide automaticamente */
function autoCourtsIfNeeded(C){if(!Object.keys(C.groupCourts).length&&(S.cfg.courts|0)>1&&C.groups&&C.groups.length>1)autoCourts(S,C);}
document.addEventListener('input',e=>{const t=e.target;if(t&&t.id==='tconf'){const b=$('#tconfok');if(b)b.disabled=t.value.trim().toUpperCase()!==t.dataset.word;}});
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.classList.contains('sc'))return onScore(el);
  const k=el.dataset.change;
  if(k==='file')return onFile(el);
  if(k==='cfg')return onCfg(el);
  if(k==='cat')return onCat(el);
  if(k==='mtime'){
    /* mais tarde que o automático: atraso (os dependentes se ajustam); mais cedo: horário fixado exatamente ali */
    const gid=el.dataset.gid;S.pins=S.pins||{};
    const keepC=S.pins[gid]&&S.pins[gid].c;
    delete S.overrides[gid];delete S.pins[gid];if(keepC)S.pins[gid]={c:keepC};
    const natural=derive(S).sched.by[gid].start,want=toMin(el.value);
    if(el.value&&want>natural)S.overrides[gid]=el.value;
    else if(el.value&&want<natural)S.pins[gid]={...(keepC?{c:keepC}:{}),t:el.value};
    commit();warnConflicts();
  }
  if(k==='mcourt'){
    const gid=el.dataset.gid;S.pins=S.pins||{};
    S.pins[gid]={...(S.pins[gid]||{}),c:+el.value};
    commit();warnConflicts();
  }
  if(k==='bkfile'){
    const f=el.files&&el.files[0];if(!f)return;if(f.size>20*1024*1024){toast('Arquivo grande demais para ser um backup');return;}
    f.text().then(t=>{
      const o=JSON.parse(t);
      return confirmBox('Substituir o conteúdo DESTE torneio pelo do arquivo “'+f.name+'”?','Restaurar').then(ok=>{if(ok){applyBackup(o);commit();toast('Backup restaurado');}});
    }).catch(()=>toast('Arquivo de backup inválido'));
    el.value='';
  }
});
document.addEventListener('focusin',e=>{const t=e.target;if(t.classList&&t.classList.contains('sc'))t.select();else if(t.dataset&&t.dataset.select&&t.select)t.select();});
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&ui.drawer)closeDrawer();
  if(e.key==='Enter'&&(e.target.id==='pw2'||e.target.id==='dpw')){const b=document.querySelector('[data-m="pwok"],[data-m="delok"]');b&&b.click();}
  if(e.key==='Enter'&&(e.target.id==='p1'||e.target.id==='p2')){e.preventDefault();document.querySelector('[data-act="addTeam"]').click();}
  if(e.key==='Enter'&&e.target.id==='tconf'){const b=$('#tconfok');if(b&&!b.disabled)b.click();}
  if(e.key==='Enter'&&(e.target.id==='en'||e.target.id==='cn')){const b=document.querySelector('[data-m="save"],[data-m="catsave"]');b&&b.click();}
});
goDefaultTab();
window.addEventListener('online',()=>{if(ui.cloudErr&&cloudOn(S))schedulePush(S);});
window.addEventListener('pagehide',()=>{if(pt)pushNow(S);});
render();
if(Sync.signedIn())refreshCloud();

/* Interface: renderização, eventos e persistência (localStorage). Usa as funções de core.js. */
const KEY='futevolei-torneio-v1';
const $=s=>document.querySelector(s);
const esc=s=>String(s==null?'':s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let S=load();
const ui={tab:'duplas',fcat:'',court:0,pending:false,view:'time',swap:false,sel:null,D:null};
function load(){try{const raw=localStorage.getItem(KEY);if(raw)return migrate(JSON.parse(raw));}catch(e){}return newState();}
function save(){try{localStorage.setItem(KEY,JSON.stringify(S));}catch(e){}}
function commit(){save();render();}
function cur(){return S.cats.find(c=>c.id===S.cur)||S.cats[0];}
function catOf(id){return S.cats.find(c=>c.id===id);}
let tt;
function toast(msg){const t=$('#toast');t.textContent=msg;t.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>t.classList.remove('show'),2800);}
let modalRes=null;
function openModal(html){$('#modal').innerHTML=`<div class="ov"><div class="dlg">${html}</div></div>`;}
function closeModal(){$('#modal').innerHTML='';}
function confirmBox(msg,ok){return new Promise(res=>{modalRes=res;openModal(`<p>${esc(msg)}</p><div class="acts"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn danger" data-m="yes">${esc(ok||'Continuar')}</button></div>`);});}
function wipe(C){C.groups=null;C.results={};C.bracket=null;clearOverrides(S,C);}
function guardWipe(C,fn){
  if(C.groups){confirmBox('Isso desfaz o sorteio, a agenda e os resultados já lançados desta categoria. Continuar?','Desfazer e continuar').then(ok=>{if(ok){wipe(C);fn();commit();}});}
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
  h+=`<section class="card"><h2>Duplas <span class="count">${n}</span></h2>`;
  if(!n)h+=`<div class="empty">Nenhuma dupla cadastrada nesta categoria.</div>`;
  else h+=`<ol class="teams">`+C.teams.map((t,i)=>`<li><span class="num">${i+1}</span><span class="nm">${esc(t.name)}</span><button class="ico" data-act="editTeam" data-id="${t.id}" aria-label="Editar">✎</button><button class="ico" data-act="delTeam" data-id="${t.id}" aria-label="Remover">✕</button></li>`).join('')+`</ol>`;
  h+=`</section>`;
  if(n>=2)h+=`<button class="btn block" data-tab="grupos">Próximo: sortear grupos →</button>`;
  return h;
}
function vGroups(D,C){
  const n=C.teams.length,pl=qualPlan(C),sizes=pl.sizes,mode=pl.mode;
  let bs=2;while(bs<pl.total)bs*=2;
  let prev;
  if(n<2)prev='Cadastre ao menos 2 duplas.';
  else{
    prev=`${n} duplas → ${sizes.length} grupo${sizes.length>1?'s':''} (${sizes.join(' / ')} duplas) · `;
    if(mode==='group')prev+=`${pl.total} classificam`;
    else if(mode==='best')prev+=`${pl.direct} diretos + ${pl.wild} melhor${pl.wild>1?'es':''} ${C.qualify+1}º colocado${pl.wild>1?'s':''} = ${pl.total}`+(C.target<pl.direct?` (total ajustado: não pode ser menor que os diretos)`:'');
    else prev+=`${pl.total} melhores do ranking geral`;
    if(pl.total>=2)prev+=` · chave de ${bs}${bs>pl.total?' ('+(bs-pl.total)+' folga'+(bs-pl.total>1?'s':'')+')':''}`;
    if(mode!=='overall'&&Math.min(...sizes)<=C.qualify)prev+=` · atenção: há grupo em que todas as duplas se classificam`;
  }
  const hasRes=Object.keys(C.results).length>0;
  const qv=qualView(C),qmap=new Map(qv.q.map(r=>[r.id,r.wild?'w':'q']));
  const mchip=(v,l)=>`<button class="chip ${mode===v?'on':''}" data-act="qmode" data-v="${v}">${l}</button>`;
  const num=(l,k,v,lo,hi)=>`<label>${l}<input type="number" inputmode="numeric" min="${lo}" max="${hi}" value="${v}" data-change="cat" data-k="${k}"></label>`;
  let h=`<section class="card"><h2>Configurar grupos</h2><p class="hint" style="margin-top:0">Como as duplas se classificam:</p><div class="chips" style="padding-bottom:6px;flex-wrap:wrap">${mchip('group','Por grupo')}${mchip('best','Por grupo + melhores')}${mchip('overall','Ranking geral')}</div><div class="two">${num('Duplas por grupo','groupSize',C.groupSize,2,12)}${mode==='overall'?num('Total de classificados','target',C.target,2,64):num(mode==='best'?'Diretos por grupo':'Classificam por grupo','qualify',C.qualify,1,8)}</div>${mode==='best'?`<div style="margin-top:8px">${num('Total de classificados (diretos + melhores)','target',C.target,2,64)}</div>`:''}<p class="hint">${esc(prev)}</p><button class="btn block" data-act="draw" ${n<2?'disabled':''}>${C.groups?'Sortear novamente':'Sortear grupos'}</button></section>`;
  if(!C.groups)return h+empty('Os grupos aparecem aqui depois do sorteio.');
  h+=`<div class="row" style="margin:0 2px 10px"><button class="btn ghost sm" data-act="swapMode" ${hasRes?'disabled':''}>${ui.swap?'Concluir ajuste':'Trocar duplas de grupo'}</button><button class="btn ghost sm" data-act="autoCourts">Dividir grupos pelas quadras</button>${hasRes?'<span class="hint">Troca só antes de lançar resultados.</span>':''}${ui.swap?'<span class="hint">Toque em duas duplas para trocá-las.</span>':''}</div>`;
  h+=`<div class="ggrid">`+C.groups.map((g,gi)=>{
    const st=standings(C,gi),cl=courtList(S,C,'g',gi);
    return`<section class="card"><h2>Grupo ${esc(g.name)}</h2><table class="st"><thead><tr><th>#</th><th>Dupla</th><th>J</th><th>V</th><th>PP</th><th>PC</th><th>SP</th></tr></thead><tbody>`+
      st.map(r=>`<tr class="${qmap.get(r.id)||''}"><td>${r.pos}</td><td>${ui.swap?`<button class="pick ${ui.sel===r.id?'sel':''}" data-act="pick" data-id="${r.id}">${esc(r.name)}</button>`:esc(r.name)}</td><td>${r.j}</td><td>${r.v}</td><td>${r.pp}</td><td>${r.pc}</td><td>${r.sp>0?'+':''}${r.sp}</td></tr>`).join('')+
      `</tbody></table><div class="courts">Quadras: ${courtChips(cl,'gcourt','data-g="'+gi+'"')}</div></section>`;
  }).join('')+`</div>`;
  if(mode!=='group'&&qv.list.length){
    h+=`<section class="card" style="margin-top:12px"><h2>${mode==='best'?'Melhores '+(C.qualify+1)+'º colocados':'Ranking geral'} <span class="count">${qv.cut} ${mode==='best'?'passam':'passam de '+qv.list.length}</span></h2><table class="st"><thead><tr><th>#</th><th>Dupla</th><th>Gr</th><th>Pos</th><th>J</th><th>V</th><th>SP</th></tr></thead><tbody>`+
      qv.list.map((r,i)=>`<tr class="${i<qv.cut?(mode==='best'?'w':'q'):''}"><td>${i+1}</td><td>${esc(r.name)}</td><td>${esc(C.groups[r.group].name)}</td><td>${r.pos}º</td><td>${r.j}</td><td>${r.v}</td><td>${r.sp>0?'+':''}${r.sp}</td></tr>`).join('')+`</tbody></table><p class="hint">Comparação entre grupos por aproveitamento (vitórias ÷ jogos), depois saldo e pontos pró por jogo. Com grupos de tamanhos diferentes, os confrontos contra as duplas das últimas colocações dos grupos maiores são desconsiderados nesta tabela, para todos jogarem o mesmo número de jogos.</p></section>`;
  }
  h+=`<p class="legend">J jogos · V vitórias · PP pontos pró · PC pontos contra · SP saldo. Desempate no grupo: vitórias › saldo › pontos pró › confronto direto. Destaque forte = classificado direto${mode!=='group'?'; destaque claro = classificado pelo ranking (provisório até o fim dos grupos)':''}. Em "Quadras", marque onde cada grupo joga.</p>`;
  return h;
}
function matchCard(m,D,opts){
  opts=opts||{};
  const C=catOf(m.cat),locked=m.phase==='group'&&!!C.bracket;
  const dis=(!m.known||locked)?'disabled':'';
  const r=m.result,at=D.sched.by[m.gid];
  const row=(side,id,name)=>`<div class="mrow ${m.winner&&m.winner===id?'w':''}"><span class="nm ${id?'':'tbd'}">${esc(name)}</span><input class="sc" type="number" inputmode="numeric" min="0" max="99" ${dis} data-side="${side}" value="${r?r[side]:''}" aria-label="Pontos de ${esc(name)}"></div>`;
  const multi=S.cats.length>1&&opts.cat;
  const head=`<div class="mhead"><span>${multi?esc(m.catName)+' · ':''}${esc(m.tag)}</span><span>${opts.edit?'Quadra '+at.court:(at?fmt(at.start)+' · Quadra '+at.court:'')}</span></div>`;
  const foot=opts.edit&&at?`<div class="mfoot"><input type="time" value="${fmt(at.start)}" data-change="mtime" data-gid="${m.gid}" aria-label="Horário"><button class="btn ghost sm" data-act="delay" data-gid="${m.gid}" data-start="${at.start}">+5 min</button>${S.overrides[m.gid]?`<button class="btn ghost sm" data-act="unover" data-gid="${m.gid}">↺ auto</button>`:''}${r&&!locked?`<button class="clr sp" data-act="clear" data-mid="${m.gid}">limpar</button>`:''}</div>`:(r&&!locked?`<button class="clr" data-act="clear" data-mid="${m.gid}">limpar placar</button>`:'');
  return`<div class="match ${m.done?'done':''}" data-mid="${m.gid}">${head}${row('a',m.a,m.aName)}${row('b',m.b,m.bName)}${foot}</div>`;
}
function vGames(D){
  if(!S.cats.some(c=>c.groups))return empty('Sorteie os grupos de uma categoria para gerar a agenda.',`<br><button class="btn" data-tab="grupos">Ir para grupos</button>`);
  const nC=Math.max(1,S.cfg.courts|0);
  if(ui.court>nC)ui.court=0;
  if(ui.fcat&&!catOf(ui.fcat))ui.fcat='';
  const all=D.sched.list,done=all.filter(x=>D.info[x.gid].done).length;
  const list=all.filter(x=>(!ui.fcat||x.cat===ui.fcat)&&(!ui.court||x.court===ui.court)&&(!ui.pending||!D.info[x.gid].done));
  let h=`<div class="sum"><span><b>${done}/${all.length}</b> jogos</span><span>Início <b>${fmt(D.sched.start)}</b></span><span>Término previsto <b>${fmt(D.sched.end)}</b></span></div>`;
  if(S.cats.length>1)h+=`<div class="ranges">`+S.cats.filter(c=>D.sched.range[c.id]).map(c=>`<span><b>${esc(c.name)}</b> ${fmt(D.sched.range[c.id].start)}–${fmt(D.sched.range[c.id].end)}</span>`).join('')+`</div>`;
  if(S.cats.length>1)h+=`<div class="chips"><button class="chip ${!ui.fcat?'on':''}" data-act="fcat" data-id="">Todas as categorias</button>`+S.cats.map(c=>`<button class="chip ${ui.fcat===c.id?'on':''}" data-act="fcat" data-id="${c.id}">${esc(c.name)}</button>`).join('')+`</div>`;
  h+=`<div class="chips"><button class="chip ${ui.court===0?'on':''}" data-act="court" data-n="0">Todas as quadras</button>`+Array.from({length:nC},(_,i)=>`<button class="chip ${ui.court===i+1?'on':''}" data-act="court" data-n="${i+1}">Quadra ${i+1}</button>`).join('')+`</div>`;
  h+=`<div class="chips"><button class="chip ${ui.view==='time'?'on':''}" data-act="view" data-v="time">Por horário</button><button class="chip ${ui.view==='court'?'on':''}" data-act="view" data-v="court">Por quadra</button><button class="chip ${ui.pending?'on':''}" data-act="pending">Só pendentes</button></div>`;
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
  h+=`<p class="legend">Ao mudar o horário de um jogo (ou usar +5 min), os jogos seguintes daquela quadra, da dupla e do mata-mata que depende dele se deslocam sozinhos. Não é possível antecipar além do que a quadra e as duplas permitem.</p>`;
  return h;
}
function vKO(D,C){
  if(!C.groups)return empty('Sorteie os grupos desta categoria primeiro.',`<br><button class="btn" data-tab="grupos">Ir para grupos</button>`);
  const gm=groupMatches(C),gd=gm.filter(m=>C.results[m.id]).length,done=groupsDone(C);
  const courtsCard=`<section class="card"><h2>Quadras do mata-mata</h2><div class="courts" style="margin-top:0">${courtChips(courtList(S,C,'k'),'kcourt')}</div></section>`;
  if(!C.bracket){
    const q=qualified(C);
    let h=`<section class="card"><h2>Chaveamento</h2><p class="hint">Fase de grupos: <b>${gd}/${gm.length}</b> jogos concluídos.</p>`;
    h+=`<label class="chk"><input type="checkbox" ${C.third?'checked':''} data-change="cat" data-k="third"> Disputa de 3º lugar</label>`;
    h+=`<button class="btn block" data-act="makeBracket" ${done?'':'disabled'}>Gerar mata-mata</button>`;
    if(!done)h+=`<p class="hint">Disponível quando todos os jogos dos grupos tiverem placar.</p>`;
    h+=`</section>`+courtsCard;
    if(done)h+=`<section class="card"><h2>Classificados <span class="count">${q.length}</span></h2><ol class="q-list">${q.map(x=>`<li>${esc(x.name)} <span class="hint">· ${x.pos}º do Grupo ${esc(C.groups[x.group].name)}${x.wild?' (melhor '+x.pos+'º)':''}${C.qualMode==='overall'?' (ranking geral)':''}</span></li>`).join('')}</ol></section>`;
    return h;
  }
  const ko=D.ko[C.id],R=Math.log2(C.bracket.size);
  const fin=ko.find(m=>!m.third&&m.round===R-1),thr=ko.find(m=>m.third);
  const tm=teamMap(C),nm=id=>id&&tm[id]?tm[id].name:'';
  let h='';
  if(fin&&fin.winner)h+=`<div class="champ"><small>Campeões · ${esc(C.name)}</small><b>${esc(nm(fin.winner))}</b><small>Vice: ${esc(nm(fin.loser))}${thr&&thr.winner?' · 3º: '+esc(nm(thr.winner)):''}</small></div>`;
  h+=`<div class="rounds">`;
  for(let r=0;r<R;r++){
    const list=ko.filter(m=>m.round===r&&!m.third);
    h+=`<div class="round"><h3>${esc(list[0].rname)}</h3>`+list.map(m=>{
      if(m.bye)return`<div class="match bye"><b>${esc(nm(m.winner))}</b><br>avança direto (folga)</div>`;
      return matchCard(D.info[C.id+'/'+m.id],D);
    }).join('');
    if(r===R-1&&thr)h+=`<h3>Disputa de 3º lugar</h3>`+matchCard(D.info[C.id+'/'+thr.id],D);
    h+=`</div>`;
  }
  h+=`</div>`+courtsCard;
  h+=`<div><button class="btn ghost sm" data-act="resetBracket">Refazer chaveamento</button></div>`;
  return h;
}
function vSettings(){
  const c=S.cfg;
  let h=`<section class="card"><h2>Torneio</h2><label>Nome<input value="${esc(c.name)}" data-change="cfg" data-k="name"></label></section>
<section class="card"><h2>Quadras e horários</h2><div class="two"><label>Quadras<input type="number" inputmode="numeric" min="1" max="12" value="${c.courts}" data-change="cfg" data-k="courts"></label><label>Primeiro jogo do dia<input type="time" value="${esc(c.start)}" data-change="cfg" data-k="start"></label><label>Intervalo na quadra (min)<input type="number" inputmode="numeric" min="0" max="120" value="${c.gap}" data-change="cfg" data-k="gap"></label><label>Descanso mínimo da dupla (min)<input type="number" inputmode="numeric" min="0" max="120" value="${c.rest}" data-change="cfg" data-k="rest"></label></div><p class="hint">Cada quadra é reaproveitada assim que libera: a próxima categoria entra na quadra quando o último jogo anterior termina (mais o intervalo). A agenda se recalcula na hora.</p></section>`;
  h+=`<section class="card"><h2>Categorias <span class="count">${S.cats.length}</span></h2><p class="hint">A ordem define a prioridade nas quadras: categorias de cima são agendadas primeiro.</p>`+S.cats.map((c,i)=>`<div class="catrow"><span class="nm"><b>${esc(c.name)}</b><br><span class="hint">${c.teams.length} duplas · jogos de ${c.dur} min${c.notBefore?' · a partir de '+esc(c.notBefore):''}</span></span><button class="ico" data-act="catUp" data-id="${c.id}" ${i===0?'disabled':''} aria-label="Subir">↑</button><button class="ico" data-act="catDown" data-id="${c.id}" ${i===S.cats.length-1?'disabled':''} aria-label="Descer">↓</button><button class="ico" data-act="editCat" data-id="${c.id}" aria-label="Editar">✎</button></div>`).join('')+`<button class="btn block" data-act="newCat">+ Nova categoria</button></section>`;
  h+=`<section class="card"><h2>Backup</h2><p class="hint">Os dados ficam salvos neste navegador. Para guardar uma cópia ou levar para outro aparelho, gere o backup e cole o texto depois.</p><textarea id="bk" rows="4" placeholder="Cole aqui um backup para restaurar"></textarea><div class="row" style="margin-top:8px"><button class="btn ghost" data-act="backup">Gerar backup</button><button class="btn ghost" data-act="restore">Restaurar</button></div></section>
<section class="card"><h2>Começar de novo</h2><button class="btn danger" data-act="resetAll">Apagar tudo e criar novo torneio</button></section>`;
  return h;
}
const TABS=[['duplas','Duplas'],['grupos','Grupos'],['jogos','Jogos'],['mata','Mata-mata'],['ajustes','Ajustes']];
function render(){
  const C=cur();S.cur=C.id;
  const D=derive(S);ui.D=D;
  $('#title').textContent=S.cfg.name;
  const nt=S.cats.reduce((a,c)=>a+c.teams.length,0);
  $('#sub').textContent=`${S.cats.length} categoria${S.cats.length>1?'s':''} · ${nt} dupla${nt===1?'':'s'} · ${S.cfg.courts} quadra${S.cfg.courts>1?'s':''}`+(D.sched.end!=null?` · término previsto ${fmt(D.sched.end)}`:'');
  $('#tabs').innerHTML=TABS.map(([k,l])=>`<button data-tab="${k}" class="${ui.tab===k?'on':''}">${l}</button>`).join('');
  const v={duplas:vTeams,grupos:vGroups,jogos:vGames,mata:vKO,ajustes:vSettings}[ui.tab];
  const scoped=['duplas','grupos','mata'].includes(ui.tab);
  $('#app').innerHTML=(scoped?catBar(C):'')+v(D,C);
}

/* ---------- actions ---------- */
function normName(s){
  s=s.trim().replace(/\s+/g,' ');
  if(s.includes('/'))s=s.split('/').map(x=>x.trim()).filter(Boolean).join(' / ');
  return s;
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
function onScore(inp){
  const card=inp.closest('[data-mid]'),gid=card.dataset.mid,ins=card.querySelectorAll('input.sc');
  const m=ui.D.info[gid],C=catOf(m.cat);
  const va=ins[0].value.trim(),vb=ins[1].value.trim();
  if(va===''&&vb===''){delete C.results[m.lid];return commit();}
  if(va===''||vb==='')return;
  const a=parseInt(va,10),b=parseInt(vb,10);
  if(!(a>=0&&b>=0))return toast('Placar inválido');
  if(a===b)return toast('Não há empate: informe o placar final');
  const rec={a,b};
  if(m.phase==='ko'){rec.ta=m.a;rec.tb=m.b;}
  C.results[m.lid]=rec;commit();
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
  const d=C?C.dur:(cur().dur||30);
  openModal(`<p><b>${C?'Editar categoria':'Nova categoria'}</b></p><label>Nome<input id="cn" value="${C?esc(C.name):''}" placeholder="Ex.: Masculino Open"></label><div class="two" style="margin:8px 0 0"><label>Duração do jogo (min)<input id="cd" type="number" inputmode="numeric" min="5" max="180" value="${d}"></label><label>Não começar antes de<input id="cb" type="time" value="${C?esc(C.notBefore):''}"></label></div><p class="hint">Deixe o horário vazio para a categoria começar assim que houver quadra livre.</p><div class="acts" style="margin-top:14px">${C?`<button class="btn danger" style="margin-right:auto" data-m="catdel" data-id="${C.id}">Excluir</button>`:''}<button class="btn ghost" data-m="no">Cancelar</button><button class="btn" data-m="catsave" data-id="${C?C.id:''}">Salvar</button></div>`);
  setTimeout(()=>{const f=$('#cn');f&&f.focus();},0);
}
document.addEventListener('click',e=>{
  const el=e.target.closest('[data-act],[data-m],[data-tab]');if(!el||el.disabled)return;
  if(el.dataset.m){
    const m=el.dataset.m;
    if(m==='save'){const C=cur(),v=normName($('#en').value);if(!v)return toast('Informe o nome');const t=C.teams.find(x=>x.id===el.dataset.id);if(C.teams.some(x=>x.id!==t.id&&x.name.toLowerCase()===v.toLowerCase()))return toast('Nome já usado');t.name=v;closeModal();return commit();}
    if(m==='catsave'){
      const name=$('#cn').value.trim();if(!name)return toast('Informe o nome da categoria');
      let dur=parseInt($('#cd').value,10);if(isNaN(dur))dur=30;dur=Math.min(180,Math.max(5,dur));
      const nb=$('#cb').value||'';
      const id=el.dataset.id;
      if(id){const C=catOf(id);C.name=name;C.dur=dur;C.notBefore=nb;}
      else{const nid='c'+(S.nextCat++);S.cats.push(newCat(nid,name,{dur,notBefore:nb}));S.cur=nid;ui.tab='duplas';}
      closeModal();return commit();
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
  switch(a){
    case'selCat':S.cur=id;ui.swap=false;ui.sel=null;commit();break;
    case'newCat':catModal(null);break;
    case'editCat':catModal(id?catOf(id):C);break;
    case'catUp':case'catDown':{const i=S.cats.findIndex(c=>c.id===id),j=a==='catUp'?i-1:i+1;if(j>=0&&j<S.cats.length){[S.cats[i],S.cats[j]]=[S.cats[j],S.cats[i]];commit();}break;}
    case'addTeam':{const p1=$('#p1').value.trim(),p2=$('#p2').value.trim();const ok=addTeams(C,[p1&&p2?p1+' / '+p2:(p1||p2)]);if(ok)setTimeout(()=>{const f=$('#p1');f&&f.focus();},0);break;}
    case'bulk':addTeams(C,$('#bulk').value.split('\n'));break;
    case'editTeam':{const t=C.teams.find(x=>x.id===id);openModal(`<p><b>Editar dupla</b></p><input id="en" value="${esc(t.name)}"><div class="acts" style="margin-top:12px"><button class="btn ghost" data-m="no">Cancelar</button><button class="btn" data-m="save" data-id="${id}">Salvar</button></div>`);setTimeout(()=>{const f=$('#en');f&&f.focus();},0);break;}
    case'delTeam':guardWipe(C,()=>{C.teams=C.teams.filter(x=>x.id!==id);});break;
    case'draw':{
      const go=()=>{drawGroups(C);clearOverrides(S,C);autoCourtsIfNeeded(C);ui.swap=false;ui.sel=null;commit();toast('Grupos sorteados e agenda gerada');};
      if(C.groups&&(Object.keys(C.results).length||C.bracket))confirmBox('Sortear de novo apaga os resultados e o mata-mata desta categoria. Continuar?','Sortear de novo').then(ok=>{if(ok)go();});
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
    case'kcourt':{const c=+el.dataset.c,cur2=new Set(courtList(S,C,'k'));if(cur2.has(c)){if(cur2.size>1)cur2.delete(c);else return toast('Mantenha ao menos uma quadra');}else cur2.add(c);C.koCourts=[...cur2].sort((x,y)=>x-y);commit();break;}
    case'fcat':ui.fcat=id||'';render();break;
    case'court':ui.court=+el.dataset.n;render();break;
    case'view':ui.view=el.dataset.v;render();break;
    case'pending':ui.pending=!ui.pending;render();break;
    case'delay':S.overrides[el.dataset.gid]=fmt(+el.dataset.start+5);commit();break;
    case'unover':delete S.overrides[el.dataset.gid];commit();break;
    case'clear':{const m=ui.D.info[el.dataset.mid];delete catOf(m.cat).results[m.lid];commit();break;}
    case'makeBracket':try{createBracket(C);commit();}catch(err){toast(err.message);}break;
    case'resetBracket':confirmBox('Os resultados do mata-mata desta categoria serão apagados. Continuar?','Refazer').then(ok=>{if(ok){Object.keys(C.results).forEach(k=>{if(k[0]==='K')delete C.results[k];});C.bracket=null;Object.keys(S.overrides).forEach(k=>{if(k.startsWith(C.id+'/K'))delete S.overrides[k];});commit();}});break;
    case'backup':{const j=JSON.stringify(S);const t=$('#bk');t.value=j;t.select();try{navigator.clipboard.writeText(j).then(()=>toast('Backup copiado'),()=>toast('Selecione o texto e copie'));}catch(err){toast('Selecione o texto e copie');}break;}
    case'restore':{try{const o=JSON.parse($('#bk').value);if(!o||(!Array.isArray(o.teams)&&!Array.isArray(o.cats)))throw 0;S=migrate(o);commit();toast('Backup restaurado');}catch(err){toast('Backup inválido');}break;}
    case'resetAll':confirmBox('Apagar todas as categorias, duplas e resultados deste torneio?','Apagar tudo').then(ok=>{if(ok){S=newState();ui.tab='duplas';commit();}});break;
  }
});
/* ao sortear, se ainda não há quadras definidas para os grupos e há mais de uma quadra, divide automaticamente */
function autoCourtsIfNeeded(C){if(!Object.keys(C.groupCourts).length&&(S.cfg.courts|0)>1&&C.groups&&C.groups.length>1)autoCourts(S,C);}
document.addEventListener('change',e=>{
  const el=e.target;
  if(el.classList.contains('sc'))return onScore(el);
  const k=el.dataset.change;
  if(k==='cfg')return onCfg(el);
  if(k==='cat')return onCat(el);
  if(k==='mtime'){
    const gid=el.dataset.gid;
    const had=S.overrides[gid];delete S.overrides[gid];
    const natural=derive(S).sched.by[gid].start,want=toMin(el.value);
    if(el.value&&want>natural)S.overrides[gid]=el.value;
    else{if(el.value&&want<natural)toast('Mais cedo que '+fmt(natural)+' não dá: quadra ou dupla ocupada');}
    commit();
  }
});
document.addEventListener('keydown',e=>{
  if(e.key==='Enter'&&(e.target.id==='p1'||e.target.id==='p2')){e.preventDefault();document.querySelector('[data-act="addTeam"]').click();}
  if(e.key==='Enter'&&(e.target.id==='en'||e.target.id==='cn')){const b=document.querySelector('[data-m="save"],[data-m="catsave"]');b&&b.click();}
});
if(S.cats.some(c=>c.groups))ui.tab='jogos';else if(cur().teams.length>=2)ui.tab='grupos';
render();

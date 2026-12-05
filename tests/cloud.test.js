const assert=require('assert');
const {start}=require('./fake-firebase.js');
const A=require('../src/core.js');
const store={};
globalThis.localStorage={getItem:k=>(k in store?store[k]:null),setItem:(k,v)=>{store[k]=String(v);},removeItem:k=>{delete store[k];}};
(async()=>{
  const fb=await start();
  globalThis.FIREBASE={apiKey:'KEY',databaseURL:fb.url,authURL:fb.url,tokenURL:fb.url};
  const Sync=require('../src/sync.js');
  const raw=async(method,path,tok,body)=>{const r=await fetch(fb.url+path+'.json'+(tok?'?auth='+tok:''),{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});return{status:r.status,json:await r.json().catch(()=>null)};};
  const tokenNow=()=>JSON.parse(store['futevolei-auth']).idToken;

  assert(Sync.configured());assert(!Sync.signedIn());
  await assert.rejects(()=>Sync.save({id:'x',at:1,cfg:{name:'n'}}),/Entre na sua conta/);

  // ---- cadastro e login ----
  await assert.rejects(()=>Sync.signUp('a@x.com','123'),/Senha fraca/);
  await Sync.signUp('a@x.com','segredo1');
  assert(Sync.signedIn());assert.strictEqual(Sync.email(),'a@x.com');const uidA=Sync.uid();assert(uidA);
  assert(!JSON.stringify(store).includes('segredo1'),'a senha não pode ser guardada');
  await assert.rejects(()=>Sync.signUp('a@x.com','segredo1'),/Já existe uma conta/);
  Sync.logout();assert(!Sync.signedIn());
  await assert.rejects(()=>Sync.login('a@x.com','errada'),/E-mail ou senha incorretos/);
  await Sync.login('a@x.com','segredo1');assert.strictEqual(Sync.uid(),uidA);

  // ---- recuperação de senha ----
  await Sync.reset('a@x.com');
  await assert.rejects(()=>Sync.reset('ninguem@x.com'),/Não há conta com este e-mail/);

  // ---- salvar torneio (chaves com "." e "/" vão dentro do texto JSON) ----
  const S=A.newState();S.id='torn1';S.owner=uidA;S.at=111;S.cfg.name='Open A';
  S.cats[0].results={'G0.0.0':{a:18,b:3}};S.overrides={'c1/G0.0.0':'09:00'};
  await Sync.save(S,{pub:true});
  const t=fb.tree();
  assert.strictEqual(typeof t.usuarios[uidA].torneios.torn1.data,'string');
  assert.deepStrictEqual(t.usuarios[uidA].indice.torn1,{name:'Open A',at:111});
  assert.strictEqual(t.torneios.torn1.owner,uidA);
  assert.deepStrictEqual(await Sync.list(),[{id:'torn1',name:'Open A',at:111}]);
  const back=await Sync.get('torn1');
  assert.deepStrictEqual(back.cats[0].results,{'G0.0.0':{a:18,b:3}});assert.deepStrictEqual(back.overrides,{'c1/G0.0.0':'09:00'});
  assert.strictEqual(await Sync.get('inexistente'),null);
  // sem pub: a cópia pública não é criada/alterada
  const S2=A.newState();S2.id='torn2';S2.at=222;S2.cfg.name='Só nuvem';await Sync.save(S2,{pub:false});
  assert(!fb.tree().torneios.torn2,'sem link ao vivo não há cópia pública');
  assert.strictEqual((await Sync.list()).length,2);

  // ---- o link público é lido sem login ----
  const pub=await raw('GET','/torneios/torn1/at',null);assert.strictEqual(pub.status,200);assert.strictEqual(pub.json,111);
  assert.strictEqual((await raw('GET','/usuarios/'+uidA+'/indice',null)).status,401,'dados da conta não são públicos');

  // ---- isolamento entre usuários ----
  const tokA=tokenNow();Sync.logout();
  await Sync.signUp('b@x.com','segredo2');const uidB=Sync.uid(),tokB=tokenNow();
  assert.notStrictEqual(uidB,uidA);
  assert.deepStrictEqual(await Sync.list(),[],'B não vê os torneios de A');
  assert.strictEqual(await Sync.get('torn1'),null);
  assert.strictEqual((await raw('GET','/usuarios/'+uidA+'/torneios/torn1',tokB)).status,401,'B não lê dados de A');
  assert.strictEqual((await raw('PUT','/usuarios/'+uidA+'/torneios/torn1',tokB,{x:1})).status,401,'B não escreve em A');
  assert.strictEqual((await raw('PATCH','/',tokB,{['torneios/torn1']:{owner:uidB,at:9,name:'roubado',data:'{}'}})).status,401,'B não sobrescreve link público de A');
  assert.strictEqual((await raw('PATCH','/',tokB,{['torneios/torn1']:null})).status,401,'B não apaga link público de A');
  assert.strictEqual((await raw('PATCH','/',tokB,{['torneios/novo']:{owner:uidA,at:9,name:'x',data:'{}'}})).status,401,'B não cria link em nome de A');
  const SB=A.newState();SB.id='tornB';SB.at=5;SB.cfg.name='Do B';await Sync.save(SB,{pub:true});
  assert.deepStrictEqual((await Sync.list()).map(x=>x.id),['tornB']);
  assert.strictEqual(fb.tree().torneios.torn1.owner,uidA,'link de A intacto');

  // ---- remover apaga tudo do dono ----
  Sync.logout();await Sync.login('a@x.com','segredo1');
  await Sync.remove('torn1');
  assert(!fb.tree().usuarios[uidA].torneios.torn1&&!fb.tree().usuarios[uidA].indice.torn1&&!fb.tree().torneios.torn1);
  assert.deepStrictEqual((await Sync.list()).map(x=>x.id),['torn2']);

  // ---- alterar senha (exige a senha atual) ----
  Sync.logout();await Sync.login('a@x.com','segredo1');
  await assert.rejects(()=>Sync.changePassword('errada','novasenha1'),/Senha atual incorreta/);
  await assert.rejects(()=>Sync.changePassword('segredo1','123'),/Senha fraca/);
  await Sync.changePassword('segredo1','novasenha1');
  assert(Sync.signedIn(),'continua logado com o novo token');assert(!JSON.stringify(store).includes('novasenha1'),'senha nova não é guardada');
  Sync.logout();
  await assert.rejects(()=>Sync.login('a@x.com','segredo1'),/incorretos/,'a senha antiga deixa de valer');
  await Sync.login('a@x.com','novasenha1');

  // ---- excluir conta: apaga dados, links públicos e o usuário ----
  const SA=A.newState();SA.id='tornX';SA.at=7;SA.cfg.name='Para apagar';await Sync.save(SA,{pub:true});
  const uidAA=Sync.uid();assert(fb.tree().usuarios[uidAA]&&fb.tree().torneios.tornX);
  await assert.rejects(()=>Sync.deleteAccount('errada'),/Senha atual incorreta/);
  assert(fb.tree().usuarios[uidAA],'senha errada não apaga nada');
  await Sync.deleteAccount('novasenha1');
  assert(!Sync.signedIn());assert(!fb.tree().usuarios||!fb.tree().usuarios[uidAA],'dados do usuário apagados');
  assert(!fb.tree().torneios||!fb.tree().torneios.tornX,'link público apagado');
  assert(!fb.users['a@x.com'],'usuário removido do Auth');
  await assert.rejects(()=>Sync.login('a@x.com','novasenha1'),/incorretos/);

  // ---- sessão expirada é renovada sozinha ----
  Sync.logout();await Sync.signUp('short1@x.com','segredo3');   // o servidor falso devolve validade de 1 s
  const before=tokenNow();await Sync.list();
  assert.notStrictEqual(tokenNow(),before,'token renovado');
  console.log('CLOUD OK');
  fb.server.close();
})().catch(e=>{console.error(e);process.exit(1);});

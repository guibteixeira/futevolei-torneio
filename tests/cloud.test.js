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
  const mk=(id,name,at)=>{const s=A.newState();s.id=id;s.at=at||1;s.cfg.name=name;return s;};
  /* o usuário clica no link do e-mail e volta ao app tocando em "Já confirmei" */
  const confirm=async(email)=>{fb.verifyEmail(email);assert.strictEqual(await Sync.refreshVerified(),true);};

  assert(Sync.configured());assert(!Sync.signedIn());assert(!Sync.canSync());
  await assert.rejects(()=>Sync.save(mk('x','n')),/Entre na sua conta/);

  // ---- cadastro: a conta nasce SEM permissão de gravar e o e-mail de confirmação é enviado ----
  await assert.rejects(()=>Sync.signUp('a@x.com','123'),/Senha fraca/);
  const su=await Sync.signUp('a@x.com','segredo1-longa');
  assert.strictEqual(su.emailSent,true);
  assert(fb.mails.some(m=>m.type==='VERIFY_EMAIL'&&m.email==='a@x.com'),'e-mail de confirmação enviado');
  assert(Sync.signedIn());assert.strictEqual(Sync.email(),'a@x.com');const uidA=Sync.uid();assert(uidA);
  assert(!JSON.stringify(store).includes('segredo1-longa'),'a senha não pode ser guardada');
  await assert.rejects(()=>Sync.signUp('a@x.com','segredo1-longa'),/Já existe uma conta/);

  // ---- confirmação de e-mail ----
  assert(!Sync.verified()&&!Sync.canSync(),'conta nova: e-mail ainda não confirmado');
  await assert.rejects(()=>Sync.save(mk('antes','Antes de confirmar')),/Confirme seu e-mail/,'sem confirmar não grava na nuvem');
  assert.deepStrictEqual(await Sync.list(),[],'mas pode ler a própria área');
  assert.strictEqual(fb.tree().usuarios,undefined,'nada foi gravado');
  const n0=fb.mails.length;await Sync.sendVerification();assert.strictEqual(fb.mails.length,n0+1,'reenviar o e-mail');
  assert.strictEqual(await Sync.refreshVerified(),false,'ainda não clicou no link');
  fb.verifyEmail('a@x.com');
  await assert.rejects(()=>Sync.save(mk('antes','Antes de renovar')),/Confirme seu e-mail/,'o token antigo ainda não tem a permissão');
  assert.strictEqual(await Sync.refreshVerified(),true,'depois de renovar o token, confirmado');
  assert(Sync.verified()&&Sync.canSync());
  Sync.logout();assert(!Sync.signedIn());
  await assert.rejects(()=>Sync.login('a@x.com','errada'),/E-mail ou senha incorretos/);
  await Sync.login('a@x.com','segredo1-longa');assert.strictEqual(Sync.uid(),uidA);
  assert(Sync.canSync(),'o login já consulta se o e-mail está confirmado');

  // ---- recuperação de senha ----
  await Sync.reset('a@x.com');
  await Sync.reset('ninguem@x.com');   // não revela se o e-mail existe: resolve sem erro

  // ---- salvar torneio (chaves com "." e "/" vão dentro do texto JSON) ----
  const S=mk('torn1','Open A',111);S.owner=uidA;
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
  await Sync.save(mk('torn2','Só nuvem',222),{pub:false});
  assert(!fb.tree().torneios.torn2,'sem link ao vivo não há cópia pública');
  assert.strictEqual((await Sync.list()).length,2);

  // ---- o link público é lido sem login ----
  const pub=await raw('GET','/torneios/torn1/at',null);assert.strictEqual(pub.status,200);assert.strictEqual(pub.json,111);
  assert.strictEqual((await raw('GET','/usuarios/'+uidA+'/indice',null)).status,401,'dados da conta não são públicos');

  // ---- isolamento entre usuários (B confirmou o e-mail: a recusa é por regra de dono, não por falta de confirmação) ----
  Sync.logout();
  await Sync.signUp('b@x.com','segredo2-longa');await confirm('b@x.com');
  const uidB=Sync.uid(),tokB=tokenNow();
  assert.notStrictEqual(uidB,uidA);
  assert.deepStrictEqual(await Sync.list(),[],'B não vê os torneios de A');
  assert.strictEqual(await Sync.get('torn1'),null);
  assert.strictEqual((await raw('GET','/usuarios/'+uidA+'/torneios/torn1',tokB)).status,401,'B não lê dados de A');
  assert.strictEqual((await raw('PUT','/usuarios/'+uidA+'/torneios/torn1',tokB,{x:1})).status,401,'B não escreve em A');
  assert.strictEqual((await raw('PATCH','/',tokB,{['torneios/torn1']:{owner:uidB,at:9,name:'roubado',data:'{}'}})).status,401,'B não sobrescreve link público de A');
  assert.strictEqual((await raw('PATCH','/',tokB,{['torneios/torn1']:null})).status,401,'B não apaga link público de A');
  assert.strictEqual((await raw('PATCH','/',tokB,{['torneios/novo']:{owner:uidA,at:9,name:'x',data:'{}'}})).status,401,'B não cria link em nome de A');
  assert.strictEqual((await raw('PUT','/usuarios/'+uidB+'/teste',tokB,{ok:1})).status,200,'B grava na própria área (confirmado)');
  await Sync.save(mk('tornB','Do B',5),{pub:true});
  assert.deepStrictEqual((await Sync.list()).map(x=>x.id).sort(),['tornB']);
  assert.strictEqual(fb.tree().torneios.torn1.owner,uidA,'link de A intacto');

  // ---- remover apaga tudo do dono ----
  Sync.logout();await Sync.login('a@x.com','segredo1-longa');
  await Sync.remove('torn1');
  assert(!fb.tree().usuarios[uidA].torneios.torn1&&!fb.tree().usuarios[uidA].indice.torn1&&!fb.tree().torneios.torn1);
  assert.deepStrictEqual((await Sync.list()).map(x=>x.id),['torn2']);

  // ---- alterar senha (exige a senha atual) e continua confirmado ----
  Sync.logout();await Sync.login('a@x.com','segredo1-longa');
  await assert.rejects(()=>Sync.changePassword('errada','novasenha1-longa'),/Senha atual incorreta/);
  await assert.rejects(()=>Sync.changePassword('segredo1-longa','123'),/Senha fraca/);
  await Sync.changePassword('segredo1-longa','novasenha1-longa');
  assert(Sync.signedIn()&&Sync.canSync(),'continua logado e confirmado com o novo token');assert(!JSON.stringify(store).includes('novasenha1-longa'),'senha nova não é guardada');
  Sync.logout();
  await assert.rejects(()=>Sync.login('a@x.com','segredo1-longa'),/incorretos/,'a senha antiga deixa de valer');
  await Sync.login('a@x.com','novasenha1-longa');

  // ---- excluir conta: apaga dados, links públicos e o usuário ----
  await Sync.save(mk('tornX','Para apagar',7),{pub:true});
  const uidAA=Sync.uid();assert(fb.tree().usuarios[uidAA]&&fb.tree().torneios.tornX);
  await assert.rejects(()=>Sync.deleteAccount('errada'),/Senha atual incorreta/);
  assert(fb.tree().usuarios[uidAA],'senha errada não apaga nada');
  await Sync.deleteAccount('novasenha1-longa');
  assert(!Sync.signedIn());assert(!fb.tree().usuarios||!fb.tree().usuarios[uidAA],'dados do usuário apagados');
  assert(!fb.tree().torneios||!fb.tree().torneios.tornX,'link público apagado');
  assert(!fb.users['a@x.com'],'usuário removido do Auth');
  await assert.rejects(()=>Sync.login('a@x.com','novasenha1-longa'),/incorretos/);
  // conta que nunca confirmou o e-mail também pode ser excluída (não tem dados na nuvem)
  Sync.logout();await Sync.signUp('naoconfirmou@x.com','segredo9-longa');assert(!Sync.canSync());
  await Sync.deleteAccount('segredo9-longa');assert(!Sync.signedIn());assert(!fb.users['naoconfirmou@x.com']);

  // ---- login com Google (o SDK é simulado; a janela do Google é do próprio Firebase) ----
  const g=fb.googleUser('g@gmail.com');let popups=0,erroPopup=null;
  const fakeAuth=()=>({setPersistence:async()=>{},signOut:async()=>{},signInWithPopup:async()=>{popups++;if(erroPopup)throw erroPopup;return{user:{email:g.email,uid:g.uid,getIdToken:async()=>g.idToken,refreshToken:g.refreshToken}};}});
  fakeAuth.GoogleAuthProvider=function(){};
  globalThis.firebase={apps:[],initializeApp:()=>({}),app:()=>({}),auth:fakeAuth};
  await assert.rejects(()=>Sync.googleLogin(),/authDomain/,'sem authDomain: erro claro');
  globalThis.FIREBASE.authDomain='x.firebaseapp.com';
  Sync.logout();
  erroPopup={code:'auth/popup-closed-by-user'};await assert.rejects(()=>Sync.googleLogin(),/fechou a janela do Google/);assert(!Sync.signedIn());
  erroPopup={code:'auth/popup-blocked'};await assert.rejects(()=>Sync.googleLogin(),/bloqueou a janela/);
  erroPopup={code:'auth/unauthorized-domain'};await assert.rejects(()=>Sync.googleLogin(),/não está autorizado/);
  erroPopup=null;
  await Sync.googleLogin();
  assert(Sync.signedIn()&&Sync.email()==='g@gmail.com'&&Sync.uid()===g.uid,'sessão adotada');
  assert(Sync.verified()&&Sync.canSync(),'conta Google já vem com e-mail confirmado');
  assert(!JSON.stringify(store).includes('password'),'nada de senha guardada');
  await Sync.save(mk('tornG','Do Google',3),{pub:true});
  assert.deepStrictEqual((await Sync.list()).map(x=>x.id),['tornG']);
  assert.strictEqual(fb.tree().torneios.tornG.owner,g.uid);
  Sync.logout();globalThis.firebase=undefined;

  // ---- sessão expirada é renovada sozinha ----
  const r0=fb.stats.refresh;
  await Sync.signUp('short1@x.com','segredo3-longa');   // o servidor falso devolve validade de 1 s: o token já nasce vencido
  assert(fb.stats.refresh>r0,'token vencido é renovado sozinho (o cadastro já precisa dele para enviar o e-mail)');
  const r1=fb.stats.refresh;await Sync.list();
  assert.strictEqual(fb.stats.refresh,r1,'token renovado ainda vale: não renova de novo');
  assert.deepStrictEqual(await Sync.list(),[]);
  console.log('CLOUD OK');
  fb.server.close();
})().catch(e=>{console.error(e);process.exit(1);});

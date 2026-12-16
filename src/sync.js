/* Conta e nuvem (Firebase Auth + Realtime Database via REST, sem build).
   - Cadastro, login (e-mail/senha ou Google), confirmação de e-mail e recuperação de senha. A senha nunca é guardada; só os tokens.
   - Só contas com e-mail CONFIRMADO gravam na nuvem (as regras do banco exigem auth.token.email_verified).
   - Cada usuário grava seus torneios em /usuarios/<uid>/ (só ele lê e escreve).
   - O link público (somente leitura) é uma cópia em /torneios/<id> com o campo "owner"; só o dono altera.
   Os dados vão como TEXTO JSON (o Firebase não aceita "." e "/" em chaves, ex.: "G0.0.0"). */
const Sync=(()=>{
  const AK='futevolei-auth';
  const configured=()=>!!(FIREBASE.apiKey&&FIREBASE.databaseURL);
  const dbBase=()=>FIREBASE.databaseURL.replace(/\/+$/,'');
  const authBase=()=>(FIREBASE.authURL||'https://identitytoolkit.googleapis.com').replace(/\/+$/,'');
  const tokenBase=()=>(FIREBASE.tokenURL||'https://securetoken.googleapis.com').replace(/\/+$/,'');
  const readAuth=()=>{try{return JSON.parse(localStorage.getItem(AK))||null;}catch(e){return null;}};
  let auth=readAuth();
  const store=a=>{auth=a;try{if(a)localStorage.setItem(AK,JSON.stringify(a));else localStorage.removeItem(AK);}catch(e){}};
  const MSG={
    EMAIL_NOT_FOUND:'E-mail ou senha incorretos',INVALID_PASSWORD:'E-mail ou senha incorretos',INVALID_LOGIN_CREDENTIALS:'E-mail ou senha incorretos',
    INVALID_EMAIL:'E-mail inválido',USER_DISABLED:'Conta desativada',TOO_MANY_ATTEMPTS_TRY_LATER:'Muitas tentativas, tente mais tarde',
    OPERATION_NOT_ALLOWED:'Ative o login por e-mail/senha no Firebase',EMAIL_EXISTS:'Já existe uma conta com este e-mail',
    WEAK_PASSWORD:'Senha fraca: use ao menos 10 caracteres',PASSWORD_DOES_NOT_MEET_REQUIREMENTS:'A senha precisa ter ao menos 10 caracteres',MISSING_PASSWORD:'Informe a senha',MISSING_EMAIL:'Informe o e-mail'
  };
  const errText=(j,extra)=>{const m=String((j&&j.error&&(j.error.message||j.error))||'');const t=Object.assign({},MSG,extra||{});const k=Object.keys(t).find(x=>m.startsWith(x));return k?t[k]:(m||'Erro desconhecido');};
  async function idCall(path,body,extra){
    if(!configured())throw new Error('Firebase não configurado (src/config.js)');
    const r=await fetch(authBase()+'/v1/accounts:'+path+'?key='+encodeURIComponent(FIREBASE.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(errText(j,extra));
    return j;
  }
  const setAuth=(j,verified)=>store({email:j.email,uid:j.localId,idToken:j.idToken,refresh:j.refreshToken,exp:Date.now()+(Math.max(60,+j.expiresIn||3600)-60)*1000,verified:!!verified});
  /* o e-mail foi confirmado? (o login não informa isso; precisa consultar a conta) */
  async function lookupVerified(){
    const r=await idCall('lookup',{idToken:await token()});
    const u=(r.users||[])[0];
    store({...auth,verified:!!(u&&u.emailVerified)});
    return auth.verified;
  }
  async function sendVerification(){
    if(!auth)throw new Error('Entre na sua conta');
    await idCall('sendOobCode',{requestType:'VERIFY_EMAIL',idToken:await token()});
  }
  /* depois de clicar no link do e-mail: renova o token (a permissão de gravar vem dentro dele) e consulta de novo */
  async function refreshVerified(){
    await token(true);
    return lookupVerified();
  }
  const login=async(email,password)=>{setAuth(await idCall('signInWithPassword',{email,password,returnSecureToken:true}),false);await lookupVerified();};
  /* devolve se o e-mail de confirmação foi enviado (a conta é criada de qualquer forma) */
  async function signUp(email,password){
    setAuth(await idCall('signUp',{email,password,returnSecureToken:true}),false);
    try{await sendVerification();return{emailSent:true};}catch(e){return{emailSent:false,error:e.message};}
  }
  const reset=(email)=>idCall('sendOobCode',{requestType:'PASSWORD_RESET',email},{EMAIL_NOT_FOUND:''}).catch(e=>{if(e&&e.message==='')return {};throw e;});
  async function token(force){
    if(!auth)throw new Error('Entre na sua conta');
    if(!force&&Date.now()<auth.exp)return auth.idToken;
    const r=await fetch(tokenBase()+'/v1/token?key='+encodeURIComponent(FIREBASE.apiKey),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(auth.refresh)});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){store(null);throw new Error('Sessão expirada: entre novamente');}
    store({...auth,idToken:j.id_token,refresh:j.refresh_token||auth.refresh,exp:Date.now()+(Math.max(60,+j.expires_in||3600)-60)*1000});
    return auth.idToken;
  }
  async function db(method,path,body){
    const t=await token();
    const r=await fetch(dbBase()+path+'.json?auth='+encodeURIComponent(t),{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    if(!r.ok){
      const j=await r.json().catch(()=>({}));
      const denied=r.status===401||r.status===403;
      throw new Error(denied?(auth&&!auth.verified?'Confirme seu e-mail para salvar na nuvem':'Sem permissão no banco de dados (confira as regras do Firebase)'):(errText(j)||('HTTP '+r.status)));
    }
    return r.json();
  }
  const me=()=>{if(!auth)throw new Error('Entre na sua conta');return auth.uid;};
  /* grava (atomicamente) o torneio, o índice da conta e, se pedido, a cópia pública */
  async function save(state,opts){
    const uid=me(),id=state.id,rec={at:state.at,name:state.cfg.name,data:JSON.stringify(state)},up={};
    up['usuarios/'+uid+'/torneios/'+id]=rec;
    up['usuarios/'+uid+'/indice/'+id]={name:rec.name,at:rec.at};
    if(opts&&opts.pub)up['torneios/'+id]={owner:uid,...rec};
    await db('PATCH','/',up);
  }
  async function remove(id){
    const uid=me(),up={};
    up['usuarios/'+uid+'/torneios/'+id]=null;up['usuarios/'+uid+'/indice/'+id]=null;up['torneios/'+id]=null;
    await db('PATCH','/',up);
  }
  async function list(){
    const o=await db('GET','/usuarios/'+me()+'/indice');
    return o?Object.entries(o).map(([id,v])=>({id,name:v.name,at:v.at})):[];
  }
  async function get(id){
    const r=await db('GET','/usuarios/'+me()+'/torneios/'+encodeURIComponent(id));
    return r&&r.data?JSON.parse(r.data):null;
  }
  /* confirma a senha atual (reautentica) antes de ações sensíveis; o Firebase exige login recente */
  const BAD_PW={INVALID_LOGIN_CREDENTIALS:'Senha atual incorreta',INVALID_PASSWORD:'Senha atual incorreta',EMAIL_NOT_FOUND:'Senha atual incorreta'};
  async function reauth(password){
    if(!auth)throw new Error('Entre na sua conta');
    const was=auth.verified;
    setAuth(await idCall('signInWithPassword',{email:auth.email,password,returnSecureToken:true},BAD_PW),was);
  }
  async function changePassword(current,next){
    await reauth(current);
    const was=auth.verified;
    setAuth(await idCall('update',{idToken:auth.idToken,password:next,returnSecureToken:true}),was);
  }
  /* apaga TODOS os dados da conta na nuvem (torneios, índice e links públicos) e depois a própria conta.
     Conta sem e-mail confirmado nunca gravou nada na nuvem, então só a conta é removida. */
  async function deleteAccount(password){
    await reauth(password);
    if(auth.verified){
      const uid=auth.uid,up={};
      (await list()).forEach(t=>{up['torneios/'+t.id]=null;});
      up['usuarios/'+uid]=null;
      await db('PATCH','/',up);
    }
    await idCall('delete',{idToken:auth.idToken});
    store(null);
  }

  /* ---- login com Google: usa o SDK oficial do Firebase só para abrir a janela do Google (carregado sob demanda) ---- */
  const SDK='https://www.gstatic.com/firebasejs/10.14.1/';
  /* SRI: o navegador só executa o arquivo se o hash bater (versão fixada, conteúdo imutável no CDN do Google) */
  const SRI={'firebase-app-compat.js':'sha384-ZaR6mWzmJtrRibZ1Vm7SoHFr8OXjyAuGAXalGDKqbxFT18oi/z+oZLIRFkpeNor1','firebase-auth-compat.js':'sha384-I1LYojsZ5RM1cOda44Z2h42Qa6YfsQ1XkXxREnhp4ueYBR/4d1pG1K+NZM537Vsj'};
  const loadScript=src=>new Promise((res,rej)=>{const s=document.createElement('script');s.src=src;s.integrity=SRI[src.split('/').pop()]||'';s.crossOrigin='anonymous';s.referrerPolicy='no-referrer';s.onload=res;s.onerror=()=>rej(new Error('Não foi possível carregar o login do Google (sem internet?)'));document.head.appendChild(s);});
  const GERR={
    'auth/popup-closed-by-user':'Você fechou a janela do Google antes de concluir',
    'auth/cancelled-popup-request':'Você fechou a janela do Google antes de concluir',
    'auth/popup-blocked':'O navegador bloqueou a janela do Google. Libere pop-ups para este site e tente de novo',
    'auth/unauthorized-domain':'Este endereço não está autorizado no Firebase (Authentication > Configurações > Domínios autorizados)',
    'auth/operation-not-allowed':'Ative o provedor Google no Firebase (Authentication > Método de login)',
    'auth/network-request-failed':'Sem conexão com o Google',
    'auth/operation-not-supported-in-this-environment':'Este navegador não permite o login com o Google; abra no Chrome ou no Safari'
  };
  async function googleLogin(){
    if(!configured())throw new Error('Firebase não configurado (src/config.js)');
    if(!FIREBASE.authDomain)throw new Error('Falta authDomain em src/config.js');
    if(!(globalThis.firebase&&globalThis.firebase.auth)){await loadScript(SDK+'firebase-app-compat.js');await loadScript(SDK+'firebase-auth-compat.js');}
    const fb=globalThis.firebase;
    const app=fb.apps.length?fb.app():fb.initializeApp({apiKey:FIREBASE.apiKey,authDomain:FIREBASE.authDomain});
    const a=fb.auth(app);
    try{await a.setPersistence('none');}catch(e){}        // a sessão fica só no nosso armazenamento
    let res;
    try{res=await a.signInWithPopup(new fb.auth.GoogleAuthProvider());}
    catch(e){throw new Error(GERR[e&&e.code]||('Não foi possível entrar com o Google'+(e&&e.code?' ('+e.code+')':'')));}
    const u=res.user;
    store({email:u.email,uid:u.uid,idToken:await u.getIdToken(),refresh:u.refreshToken,exp:Date.now()+3300*1000,verified:false});
    try{await a.signOut();}catch(e){}
    await lookupVerified();
  }
  return{configured,signedIn:()=>!!auth,email:()=>auth?auth.email:'',uid:()=>auth?auth.uid:'',
    verified:()=>!!(auth&&auth.verified),canSync:()=>!!(auth&&auth.verified),
    login,signUp,googleLogin,sendVerification,refreshVerified,reset,changePassword,deleteAccount,logout:()=>store(null),save,remove,list,get};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Sync;

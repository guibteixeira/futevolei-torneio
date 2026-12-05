/* Conta e nuvem (Firebase Auth + Realtime Database via REST, sem SDK e sem build).
   - Cadastro, login e recuperação de senha por e-mail/senha. A senha nunca é guardada; só os tokens da sessão.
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
    WEAK_PASSWORD:'Senha fraca: use ao menos 6 caracteres',MISSING_PASSWORD:'Informe a senha',MISSING_EMAIL:'Informe o e-mail'
  };
  const errText=(j,extra)=>{const m=String((j&&j.error&&(j.error.message||j.error))||'');const t=Object.assign({},MSG,extra||{});const k=Object.keys(t).find(x=>m.startsWith(x));return k?t[k]:(m||'Erro desconhecido');};
  async function idCall(path,body,extra){
    if(!configured())throw new Error('Firebase não configurado (src/config.js)');
    const r=await fetch(authBase()+'/v1/accounts:'+path+'?key='+encodeURIComponent(FIREBASE.apiKey),{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
    const j=await r.json().catch(()=>({}));
    if(!r.ok)throw new Error(errText(j,extra));
    return j;
  }
  const setAuth=j=>store({email:j.email,uid:j.localId,idToken:j.idToken,refresh:j.refreshToken,exp:Date.now()+(Math.max(60,+j.expiresIn||3600)-60)*1000});
  const login=async(email,password)=>setAuth(await idCall('signInWithPassword',{email,password,returnSecureToken:true}));
  const signUp=async(email,password)=>setAuth(await idCall('signUp',{email,password,returnSecureToken:true}));
  const reset=(email)=>idCall('sendOobCode',{requestType:'PASSWORD_RESET',email},{EMAIL_NOT_FOUND:'Não há conta com este e-mail'});
  async function token(){
    if(!auth)throw new Error('Entre na sua conta');
    if(Date.now()<auth.exp)return auth.idToken;
    const r=await fetch(tokenBase()+'/v1/token?key='+encodeURIComponent(FIREBASE.apiKey),{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:'grant_type=refresh_token&refresh_token='+encodeURIComponent(auth.refresh)});
    const j=await r.json().catch(()=>({}));
    if(!r.ok){store(null);throw new Error('Sessão expirada: entre novamente');}
    store({...auth,idToken:j.id_token,refresh:j.refresh_token||auth.refresh,exp:Date.now()+(Math.max(60,+j.expires_in||3600)-60)*1000});
    return auth.idToken;
  }
  async function db(method,path,body){
    const t=await token();
    const r=await fetch(dbBase()+path+'.json?auth='+encodeURIComponent(t),{method,headers:{'Content-Type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    if(!r.ok){const j=await r.json().catch(()=>({}));throw new Error(r.status===401||r.status===403?'Sem permissão no banco de dados (confira as regras do Firebase)':(errText(j)||('HTTP '+r.status)));}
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
    const j=await idCall('signInWithPassword',{email:auth.email,password,returnSecureToken:true},BAD_PW);
    setAuth(j);
  }
  async function changePassword(current,next){
    await reauth(current);
    setAuth(await idCall('update',{idToken:auth.idToken,password:next,returnSecureToken:true}));
  }
  /* apaga TODOS os dados da conta na nuvem (torneios, índice e links públicos) e depois a própria conta */
  async function deleteAccount(password){
    await reauth(password);
    const uid=auth.uid,up={};
    (await list()).forEach(t=>{up['torneios/'+t.id]=null;});
    up['usuarios/'+uid]=null;
    await db('PATCH','/',up);
    await idCall('delete',{idToken:auth.idToken});
    store(null);
  }
  return{configured,signedIn:()=>!!auth,email:()=>auth?auth.email:'',uid:()=>auth?auth.uid:'',login,signUp,reset,changePassword,deleteAccount,logout:()=>store(null),save,remove,list,get};
})();
if(typeof module!=='undefined'&&module.exports)module.exports=Sync;

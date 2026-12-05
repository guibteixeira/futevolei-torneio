/* Firebase FALSO (só para testes): Auth por e-mail/senha + Realtime Database REST, com as mesmas regras de acesso
   que o README manda publicar (cada usuário só mexe em /usuarios/<seu uid>; /torneios/<id> é leitura pública e
   escrita só do dono). Serve para testar sync.js de ponta a ponta sem conta real. */
const http=require('http');
function start(){
  const users={},tokens={};let nTok=0,nUid=0;let tree={};
  const get=(segs)=>{let n=tree;for(const s of segs){if(n==null||typeof n!=='object')return null;n=n[s];}return n===undefined?null:n;};
  const set=(segs,val)=>{
    if(!segs.length){tree=val&&typeof val==='object'?val:{};return;}
    let n=tree;const chain=[];
    for(let i=0;i<segs.length-1;i++){if(n[segs[i]]==null||typeof n[segs[i]]!=='object')n[segs[i]]={};chain.push([n,segs[i]]);n=n[segs[i]];}
    if(val===null)delete n[segs[segs.length-1]];else n[segs[segs.length-1]]=val;
    for(let i=chain.length-1;i>=0;i--){const[p,k]=chain[i];if(p[k]&&typeof p[k]==='object'&&!Object.keys(p[k]).length)delete p[k];}
  };
  const issue=(u,short)=>{const t='tok'+(++nTok)+'-'+u.uid;tokens[t]=u.uid;return{idToken:t,refreshToken:'ref-'+u.uid,localId:u.uid,email:u.email,expiresIn:short?'1':'3600'};};
  const err=(res,code,msg)=>{res.writeHead(code,{'Content-Type':'application/json'});res.end(JSON.stringify({error:{message:msg}}));};
  const ok=(res,obj)=>{res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(obj));};
  const allowed=(uid,segs,val)=>{
    if(segs[0]==='usuarios')return !!uid&&segs[1]===uid;
    if(segs[0]==='torneios'&&segs.length>=2){
      const cur=get(['torneios',segs[1]]);
      if(segs.length===2){
        if(val===null)return !cur||cur.owner===uid;
        return !!uid&&val&&val.owner===uid&&(!cur||cur.owner===uid);
      }
      return !!uid&&cur&&cur.owner===uid;
    }
    return false;
  };
  const handler=(req,res)=>{
    res.setHeader('Access-Control-Allow-Origin','*');res.setHeader('Access-Control-Allow-Headers','*');res.setHeader('Access-Control-Allow-Methods','GET,POST,PUT,PATCH,DELETE,OPTIONS');
    if(req.method==='OPTIONS'){res.writeHead(204);return res.end();}
    let body='';req.on('data',c=>body+=c);
    req.on('end',()=>{
      const u=new URL(req.url,'http://x'),path=decodeURIComponent(u.pathname);
      if(req.method==='POST'&&path.startsWith('/v1/accounts:')){
        const op=path.split(':')[1],j=JSON.parse(body||'{}');
        if(op==='signUp'){
          if(users[j.email])return err(res,400,'EMAIL_EXISTS');
          if(!j.password||j.password.length<6)return err(res,400,'WEAK_PASSWORD : Password should be at least 6 characters');
          users[j.email]={email:j.email,password:j.password,uid:'uid'+(++nUid)};return ok(res,issue(users[j.email],/^short/.test(j.email)));
        }
        if(op==='signInWithPassword'){const x=users[j.email];if(!x||x.password!==j.password)return err(res,400,'INVALID_LOGIN_CREDENTIALS');return ok(res,issue(x,/^short/.test(j.email)));}
        if(op==='sendOobCode'){if(!users[j.email])return err(res,400,'EMAIL_NOT_FOUND');return ok(res,{email:j.email});}
        if(op==='update'){
          const u=Object.values(users).find(x=>x.uid===tokens[j.idToken]);if(!u)return err(res,400,'INVALID_ID_TOKEN');
          if(j.password){if(j.password.length<6)return err(res,400,'WEAK_PASSWORD : Password should be at least 6 characters');u.password=j.password;}
          return ok(res,issue(u));
        }
        if(op==='delete'){
          const k=Object.keys(users).find(e=>users[e].uid===tokens[j.idToken]);if(!k)return err(res,400,'INVALID_ID_TOKEN');
          delete users[k];return ok(res,{});
        }
        return err(res,400,'OPERATION_NOT_ALLOWED');
      }
      if(req.method==='POST'&&path==='/v1/token'){
        const p=new URLSearchParams(body),uid=(p.get('refresh_token')||'').replace('ref-','');
        if(!Object.values(users).some(x=>x.uid===uid))return err(res,400,'INVALID_REFRESH_TOKEN');
        const t='tok'+(++nTok)+'-'+uid;tokens[t]=uid;return ok(res,{id_token:t,refresh_token:'ref-'+uid,expires_in:'3600'});
      }
      if(!path.endsWith('.json'))return err(res,404,'not found');
      const uid=tokens[u.searchParams.get('auth')]||null;
      const segs=path.slice(1,-5).split('/').filter(Boolean);
      const deny=()=>{res.writeHead(401,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'Permission denied'}));};
      if(req.method==='GET'){
        const pub=segs[0]==='torneios'&&segs.length>=2;
        if(!pub&&!(segs[0]==='usuarios'&&uid&&segs[1]===uid))return deny();
        res.writeHead(200,{'Content-Type':'application/json'});return res.end(JSON.stringify(get(segs)));
      }
      let updates;const j=body?JSON.parse(body):null;
      if(req.method==='PATCH'){updates=Object.entries(j||{}).map(([k,v])=>[[...segs,...k.split('/').filter(Boolean)],v]);}
      else if(req.method==='PUT')updates=[[segs,j]];
      else if(req.method==='DELETE')updates=[[segs,null]];
      else return err(res,405,'method');
      if(!updates.every(([s,v])=>allowed(uid,s,v)))return deny();
      updates.forEach(([s,v])=>set(s,v));
      res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(j));
    });
  };
  const server=http.createServer(handler);
  return new Promise(r=>server.listen(0,'127.0.0.1',()=>r({server,handler,url:'http://127.0.0.1:'+server.address().port,tree:()=>tree,users})));
}
module.exports={start};
if(require.main===module)start().then(f=>console.log('Firebase falso em',f.url));

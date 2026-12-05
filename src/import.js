/* Importação de duplas por planilha (.xlsx ou .csv). Lógica pura, sem DOM, sem bibliotecas:
   o .xlsx é lido com o próprio navegador (DecompressionStream). Funciona no Node 18+ para os testes. */
const _nz=s=>String(s==null?'':s).normalize('NFD').replace(/[̀-ͯ]/g,'').trim().toLowerCase();

/* ---------- CSV ---------- */
function decodeText(buf){
  const u=new Uint8Array(buf);
  try{return new TextDecoder('utf-8',{fatal:true}).decode(u).replace(/^﻿/,'');}
  catch(e){return new TextDecoder('windows-1252').decode(u);}   // CSV do Excel em português costuma ser Windows-1252
}
function parseCSV(text){
  text=String(text).replace(/^﻿/,'');
  const first=(text.split(/\r?\n/).find(l=>l.trim())||'');
  const cnt=c=>first.split(c).length-1;
  const d=cnt(';')>=1&&cnt(';')>=cnt(',')?';':(cnt('\t')>cnt(',')?'\t':',');
  const rows=[];let row=[],cell='',q=false;
  for(let i=0;i<text.length;i++){
    const ch=text[i];
    if(q){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else q=false;}else cell+=ch;}
    else if(ch==='"')q=true;
    else if(ch===d){row.push(cell);cell='';}
    else if(ch==='\n'||ch==='\r'){if(ch==='\r'&&text[i+1]==='\n')i++;row.push(cell);rows.push(row);row=[];cell='';}
    else cell+=ch;
  }
  if(cell!==''||row.length){row.push(cell);rows.push(row);}
  return rows;
}

/* ---------- XLSX (zip + xml mínimos) ---------- */
const _u16=(d,o)=>d[o]|d[o+1]<<8,_u32=(d,o)=>(d[o]|d[o+1]<<8|d[o+2]<<16|d[o+3]<<24)>>>0;
function isZip(buf){const d=new Uint8Array(buf);return d.length>3&&d[0]===0x50&&d[1]===0x4b&&d[2]===3&&d[3]===4;}
function unzipEntries(buf){
  const d=new Uint8Array(buf);let e=-1;
  for(let i=d.length-22;i>=Math.max(0,d.length-65557);i--){if(_u32(d,i)===0x06054b50){e=i;break;}}
  if(e<0)throw new Error('arquivo .xlsx inválido');
  const n=_u16(d,e+10);let p=_u32(d,e+16);const files={};
  for(let k=0;k<n&&_u32(d,p)===0x02014b50;k++){
    const method=_u16(d,p+10),csize=_u32(d,p+20),nl=_u16(d,p+28),xl=_u16(d,p+30),cl=_u16(d,p+32),lho=_u32(d,p+42);
    const name=new TextDecoder().decode(d.subarray(p+46,p+46+nl));
    const start=lho+30+_u16(d,lho+26)+_u16(d,lho+28);
    files[name]={method,raw:d.subarray(start,start+csize)};
    p+=46+nl+xl+cl;
  }
  return files;
}
async function entryText(f){
  let bytes=f.raw;
  if(f.method===8){
    const ds=new DecompressionStream('deflate-raw'),w=ds.writable.getWriter();
    w.write(f.raw);w.close();
    bytes=new Uint8Array(await new Response(ds.readable).arrayBuffer());
  }else if(f.method!==0)throw new Error('compactação não suportada');
  return new TextDecoder('utf-8').decode(bytes);
}
const _ent=s=>s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,(m,g)=>{
  g=g.toLowerCase();if(g==='amp')return'&';if(g==='lt')return'<';if(g==='gt')return'>';if(g==='quot')return'"';if(g==='apos')return"'";
  return String.fromCodePoint(g[1]==='x'?parseInt(g.slice(2),16):parseInt(g.slice(1),10));});
const _attr=(tag,name)=>{const m=new RegExp('\\b'+name+'="([^"]*)"').exec(tag);return m?_ent(m[1]):null;};
const _textOf=xml=>{let s='',m;const re=/<t\b[^>]*>([\s\S]*?)<\/t>/g;while((m=re.exec(xml)))s+=m[1];return _ent(s);};
const _col=ref=>{const m=/^([A-Z]+)/i.exec(ref||'');if(!m)return -1;let n=0;for(const ch of m[1].toUpperCase())n=n*26+ch.charCodeAt(0)-64;return n-1;};
async function parseXlsx(buf){
  const files=unzipEntries(buf),get=n=>files[n]?entryText(files[n]):Promise.resolve(null);
  if(!files['xl/workbook.xml'])throw new Error('não parece uma planilha .xlsx');
  const wb=await get('xl/workbook.xml'),rels=(await get('xl/_rels/workbook.xml.rels'))||'';
  let sheetPath='xl/worksheets/sheet1.xml';
  const sh=/<sheet\b[^>]*>/.exec(wb);
  if(sh){const rid=_attr(sh[0],'r:id');
    (rels.match(/<Relationship\b[^>]*>/g)||[]).forEach(t=>{if(_attr(t,'Id')===rid){let tg=_attr(t,'Target')||'';sheetPath=tg[0]==='/'?tg.slice(1):'xl/'+tg;}});}
  if(!files[sheetPath]){const any=Object.keys(files).find(k=>/^xl\/worksheets\/[^/]+\.xml$/.test(k));if(!any)throw new Error('planilha sem abas');sheetPath=any;}
  const sst=[],sx=await get('xl/sharedStrings.xml');
  if(sx){let m;const re=/<si\b[^>]*?(?:\/>|>([\s\S]*?)<\/si>)/g;while((m=re.exec(sx)))sst.push(_textOf(m[1]||''));}
  const xml=await get(sheetPath),rows=[];let rm;
  const rowRe=/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g;
  while((rm=rowRe.exec(xml))){
    const row=[];let cm;const cRe=/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    while((cm=cRe.exec(rm[1]||''))){
      const at=cm[1],body=cm[2]||'',t=_attr(at,'t'),ci=_col(_attr(at,'r'));
      let v='';const vm=/<v\b[^>]*>([\s\S]*?)<\/v>/.exec(body);
      if(t==='s')v=sst[+(vm&&vm[1])]||'';
      else if(t==='inlineStr')v=_textOf(body);
      else if(vm)v=_ent(vm[1]);
      row[ci>=0?ci:row.length]=v;
    }
    rows.push(Array.from(row,c=>c==null?'':c));
  }
  return rows;
}

/* ---------- linhas -> duplas ---------- */
function normTeamName(s){
  s=String(s).trim().replace(/\s+/g,' ');
  if(s.includes('/'))s=s.split('/').map(x=>x.trim()).filter(Boolean).join(' / ');
  return s;
}
/* Aceita, com ou sem cabeçalho: [Categoria] + (Dupla | Jogador 1 + Jogador 2).
   Sem cabeçalho: 1ª coluna = dupla ("João / Pedro") ou 1ª e 2ª colunas = os dois jogadores. */
function rowsToTeams(rows){
  rows=rows.map(r=>r.map(c=>String(c==null?'':c).trim())).filter(r=>r.some(c=>c));
  const cats=[],byKey={};let total=0,dups=0;
  const add=(cat,name)=>{
    name=normTeamName(name);if(!name)return;
    const k=_nz(cat);let g=byKey[k];if(!g){g=byKey[k]={name:cat,teams:[],seen:new Set()};cats.push(g);}
    const l=name.toLowerCase();if(g.seen.has(l)){dups++;return;}g.seen.add(l);g.teams.push(name);total++;
  };
  if(!rows.length)return{cats:[],total:0,dups:0};
  const h=rows[0].map(_nz),isHead=h.some(c=>/^(categoria|dupla|equipe|jogador|atleta|nome)/.test(c));
  let ci=-1,di=-1,pl=[];
  if(isHead){
    ci=h.findIndex(c=>/^categoria/.test(c));
    di=h.findIndex(c=>/^(dupla|equipe)/.test(c));
    h.forEach((c,i)=>{if(/^(jogador|atleta|nome)/.test(c)&&i!==di&&i!==ci)pl.push(i);});
  }
  const body=isHead?rows.slice(1):rows;
  body.forEach(r=>{
    const cat=ci>=0?r[ci]||'':'';
    let name='';
    if(di>=0&&r[di])name=r[di];
    else{
      let cols=pl.length>=2?pl.slice(0,2):pl.length===1?[pl[0]]:[];
      if(!cols.length)cols=r.map((_,i)=>i).filter(i=>i!==ci&&i!==di).slice(0,2);
      name=cols.map(i=>r[i]).filter(Boolean).join(' / ');
    }
    add(cat,name);
  });
  cats.forEach(g=>delete g.seen);
  return{cats,total,dups};
}
function csvTemplate(){return'﻿Categoria;Jogador 1;Jogador 2\r\nMisto;João Silva;Maria Souza\r\nMisto;Pedro Lima;Ana Costa\r\nMasculino;Carlos Rocha;Bruno Alves\r\n';}

if(typeof module!=='undefined'&&module.exports){module.exports={decodeText,parseCSV,isZip,parseXlsx,rowsToTeams,normTeamName,csvTemplate};}

const assert=require('assert');
const qrcode=require('../src/vendor/qrcode.js');
const {qrSvg,shareMessage,whatsappUrl}=require('../src/share.js');

const url='https://guibteixeira.github.io/futevolei-torneio/ver.html?t=abcd1234efgh5678ij';

// ---- o SVG corresponde exatamente à matriz do QR (cada módulo escuro está no caminho, e só eles) ----
const q=qrcode(0,'M');q.addData(url);q.make();
const n=q.getModuleCount(),margin=2,svg=qrSvg(url);
assert(svg.startsWith('<svg')&&svg.endsWith('</svg>'));
assert(svg.includes('viewBox="0 0 '+(n+margin*2)+' '+(n+margin*2)+'"'),'viewBox = módulos + zona de silêncio');
assert(svg.includes('fill="#fff"')&&svg.includes('fill="#000"'),'preto sobre branco, independente do tema');
const d=/<path d="([^"]*)"/.exec(svg)[1];
const dark=new Set();let m;const re=/M(\d+) (\d+)h(\d+)v1h-(\d+)z/g;
while((m=re.exec(d))){assert.strictEqual(m[3],m[4]);for(let i=0;i<+m[3];i++)dark.add((+m[2]-margin)+','+(+m[1]-margin+i));}
let esperados=0;
for(let r=0;r<n;r++)for(let c=0;c<n;c++){const e=q.isDark(r,c);if(e)esperados++;assert.strictEqual(dark.has(r+','+c),e,'módulo '+r+','+c);}
assert.strictEqual(dark.size,esperados);
// padrões de localização nos 3 cantos (7x7: borda e miolo 3x3 escuros, anel interno claro)
const finder=(r0,c0)=>{for(let r=0;r<7;r++)for(let c=0;c<7;c++){const borda=r===0||r===6||c===0||c===6,miolo=r>=2&&r<=4&&c>=2&&c<=4;assert.strictEqual(q.isDark(r0+r,c0+c),borda||miolo,'localizador '+r0+','+c0);}};
finder(0,0);finder(0,n-7);finder(n-7,0);

// ---- é determinístico e cabe numa versão pequena (leitura fácil pela câmera) ----
assert.strictEqual(qrSvg(url),svg);
assert((n-17)/4<=6,'versão do QR pequena (módulos grandes na tela)');
assert.notStrictEqual(qrSvg(url+'x'),svg,'links diferentes geram QRs diferentes');

// ---- mensagem e WhatsApp ----
const msg=shareMessage('Open de Verão',url);
assert(msg.includes('Open de Verão')&&msg.endsWith(url));
const wa=whatsappUrl('Open de Verão',url);
assert(wa.startsWith('https://wa.me/?text='));
assert.strictEqual(decodeURIComponent(wa.slice('https://wa.me/?text='.length)),msg,'mensagem íntegra, com acentos e o link completo');
assert(!/\s/.test(wa),'sem espaços na URL');
console.log('SHARE OK (QR versão '+((n-17)/4)+', '+esperados+' módulos escuros)');

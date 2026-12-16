/* Compartilhamento do link dos atletas: QR code (SVG), mensagem e link do WhatsApp. Lógica pura, testável no Node.
   O QR usa a biblioteca qrcode-generator (MIT) em src/vendor/qrcode.js, que fica dentro do projeto (funciona sem internet). */
const _qrc=(typeof qrcode!=='undefined')?qrcode:((typeof require!=='undefined')?require('./vendor/qrcode.js'):null);

/* QR em SVG: módulos pretos sobre fundo branco (assim o leitor reconhece em qualquer tema), com "zona de silêncio". */
function qrSvg(text,margin){
  margin=margin==null?2:margin;
  const q=_qrc(0,'M');q.addData(String(text));q.make();
  const n=q.getModuleCount();let d='';
  for(let r=0;r<n;r++){
    let c=0;
    while(c<n){
      if(q.isDark(r,c)){const s=c;while(c<n&&q.isDark(r,c))c++;d+='M'+(s+margin)+' '+(r+margin)+'h'+(c-s)+'v1h-'+(c-s)+'z';}
      else c++;
    }
  }
  const w=n+margin*2;
  return'<svg viewBox="0 0 '+w+' '+w+'" role="img" aria-label="QR code do link de acompanhamento" shape-rendering="crispEdges"><rect width="'+w+'" height="'+w+'" fill="#fff"/><path d="'+d+'" fill="#000"/></svg>';
}
function shareMessage(name,url){return'Acompanhe ao vivo o '+name+': jogos, horários, grupos e mata-mata. '+url;}
function whatsappUrl(name,url){return'https://wa.me/?text='+encodeURIComponent(shareMessage(name,url));}

if(typeof module!=='undefined'&&module.exports){module.exports={qrSvg,shareMessage,whatsappUrl};}

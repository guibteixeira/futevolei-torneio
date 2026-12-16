/* Anti-clickjacking. O GitHub Pages não deixa configurar cabeçalhos HTTP (X-Frame-Options / frame-ancestors), então a própria
   página se recusa a ficar dentro de outro site: tenta tirar a janela de dentro do quadro e, se não conseguir, se esconde.
   Só vale no endereço publicado (github.io); em localhost/pré-visualização não interfere. */
(function(){
  try{
    if(window.top!==window.self&&/\.github\.io$/.test(location.hostname)){
      document.documentElement.style.display='none';
      window.top.location=window.self.location.href;
    }
  }catch(e){
    if(window.top!==window.self)document.documentElement.style.display='none';
  }
})();

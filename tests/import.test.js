const assert=require('assert'),zlib=require('zlib');
const I=require('../src/import.js');

/* ---- gerador mínimo de .xlsx (zip) para testar o leitor ---- */
function zip(files,compress){
  const parts=[],cd=[];let off=0;
  for(const[name,content]of Object.entries(files)){
    const nb=Buffer.from(name),raw=Buffer.from(content),data=compress?zlib.deflateRawSync(raw):raw,m=compress?8:0;
    const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(20,4);lh.writeUInt16LE(m,8);lh.writeUInt32LE(data.length,18);lh.writeUInt32LE(raw.length,22);lh.writeUInt16LE(nb.length,26);
    parts.push(lh,nb,data);
    const ch=Buffer.alloc(46);ch.writeUInt32LE(0x02014b50,0);ch.writeUInt16LE(20,4);ch.writeUInt16LE(20,6);ch.writeUInt16LE(m,10);ch.writeUInt32LE(data.length,20);ch.writeUInt32LE(raw.length,24);ch.writeUInt16LE(nb.length,28);ch.writeUInt32LE(off,42);
    cd.push(ch,nb);off+=30+nb.length+data.length;
  }
  const cdb=Buffer.concat(cd),end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50,0);end.writeUInt16LE(cd.length/2,8);end.writeUInt16LE(cd.length/2,10);end.writeUInt32LE(cdb.length,12);end.writeUInt32LE(off,16);
  const b=Buffer.concat([...parts,cdb,end]);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
}
const xlsx=compress=>zip({
  'xl/workbook.xml':'<workbook xmlns:r="x"><sheets><sheet name="Duplas" sheetId="1" r:id="rId7"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId7" Type="t" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml':'<sst><si><t>Categoria</t></si><si><t>Jogador 1</t></si><si><t>Jogador 2</t></si><si><t>Misto</t></si><si><t>João &amp; Cia</t></si><si><r><t>Maria </t></r><r><t>Souza</t></r></si><si><t>Pedro</t></si><si><t>Ana</t></si></sst>',
  'xl/worksheets/sheet1.xml':'<worksheet><sheetData>'+
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>'+
    '<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2" t="s"><v>4</v></c><c r="C2" t="s"><v>5</v></c></row>'+
    '<row r="3"><c r="A3" t="s"><v>3</v></c><c r="B3" t="s"><v>6</v></c><c r="C3" t="s"><v>7</v></c></row>'+
    '<row r="4"><c r="A4" t="inlineStr"><is><t>Masculino</t></is></c><c r="C4" t="inlineStr"><is><t>Sozinho</t></is></c></row>'+
    '<row r="5"/>'+
  '</sheetData></worksheet>'
},compress);

(async()=>{
  // xlsx com e sem compactação
  for(const comp of[true,false]){
    const rows=await I.parseXlsx(xlsx(comp));
    assert.deepStrictEqual(rows[0],['Categoria','Jogador 1','Jogador 2']);
    assert.deepStrictEqual(rows[1],['Misto','João & Cia','Maria Souza']);   // entidade e texto formatado
    assert.deepStrictEqual(rows[3],['Masculino','','Sozinho']);               // célula vazia no meio preserva a coluna
    const p=I.rowsToTeams(rows);
    assert.deepStrictEqual(p.cats.map(c=>c.name),['Misto','Masculino']);
    assert.deepStrictEqual(p.cats[0].teams,['João & Cia / Maria Souza','Pedro / Ana']);
    assert.deepStrictEqual(p.cats[1].teams,['Sozinho']);
  }
  assert(I.isZip(xlsx(true)));assert(!I.isZip(new TextEncoder().encode('a;b').buffer));
  await assert.rejects(()=>I.parseXlsx(new Uint8Array(40).buffer),/inválido/);

  // CSV: ';' do Excel BR, aspas, BOM, vírgula e tab
  let r=I.parseCSV('﻿Categoria;Jogador 1;Jogador 2\r\nMisto;"Silva, João";Maria\r\nMisto;"Ele ""Zé""";Ana\r\n');
  assert.deepStrictEqual(r[1],['Misto','Silva, João','Maria']);assert.deepStrictEqual(r[2],['Misto','Ele "Zé"','Ana']);
  assert.deepStrictEqual(I.parseCSV('a,b\n1,2')[1],['1','2']);assert.deepStrictEqual(I.parseCSV('a\tb\n1\t2')[1],['1','2']);
  // acentos em Windows-1252 (CSV salvo pelo Excel)
  assert.strictEqual(I.decodeText(new Uint8Array([0x4a,0x6f,0xe3,0x6f]).buffer),'João');
  assert.strictEqual(I.decodeText(new TextEncoder().encode('João').buffer),'João');

  // layouts
  const t=rows=>I.rowsToTeams(rows);
  let x=t([['Dupla'],['João / Pedro'],['  Ana   /Bia ']]);assert.deepStrictEqual(x.cats[0].teams,['João / Pedro','Ana / Bia']);assert.strictEqual(x.cats[0].name,'');
  x=t([['João','Pedro'],['Ana','Bia']]);assert.deepStrictEqual(x.cats[0].teams,['João / Pedro','Ana / Bia']);       // sem cabeçalho
  x=t([['Atleta 1','Atleta 2'],['João','Pedro']]);assert.deepStrictEqual(x.cats[0].teams,['João / Pedro']);
  x=t([['Categoria','Dupla'],['Misto','A / B'],['misto','A / B'],['Masc','C / D'],['','']]);
  assert.strictEqual(x.total,2);assert.strictEqual(x.dups,1);assert.deepStrictEqual(x.cats.map(c=>c.name),['Misto','Masc']); // "misto" = mesma categoria, então a 2ª "A / B" é duplicata
  x=t([['Dupla'],['A / B'],['a/b'],['C / D']]);assert.strictEqual(x.total,2);assert.strictEqual(x.dups,1);                 // duplicata na própria planilha
  assert.strictEqual(t([]).total,0);assert.strictEqual(t([['Dupla']]).total,0);
  assert(I.csvTemplate().includes('Jogador 1'));
  console.log('IMPORT OK');
})().catch(e=>{console.error(e);process.exit(1);});

// ---- segurança: bomba zip e excesso de linhas ----
(async()=>{
  const zlib=require('zlib'),A2=require('../src/import.js');
  const raw=zlib.deflateRawSync(Buffer.alloc(40*1024*1024,0x61));          // 40 MB descompactados, poucos KB no arquivo
  const name=Buffer.from('xl/workbook.xml');
  const lh=Buffer.alloc(30);lh.writeUInt32LE(0x04034b50,0);lh.writeUInt16LE(26,26);lh.writeUInt16LE(name.length,26);
  const cd=Buffer.alloc(46);cd.writeUInt32LE(0x02014b50,0);cd.writeUInt16LE(8,10);cd.writeUInt32LE(raw.length,20);cd.writeUInt16LE(name.length,28);cd.writeUInt32LE(0,42);
  const eo=Buffer.alloc(22);eo.writeUInt32LE(0x06054b50,0);eo.writeUInt16LE(1,10);
  const body=Buffer.concat([lh,name,raw]);cd.writeUInt32LE(0,42);
  eo.writeUInt32LE(body.length+cd.length+name.length>0?body.length:0,16);
  const zip=Buffer.concat([body,cd,name,eo]);
  await require('assert').rejects(()=>A2.parseXlsx(zip.buffer.slice(zip.byteOffset,zip.byteOffset+zip.length)),/grande demais/);
  require('assert').throws(()=>A2.rowsToTeams(Array.from({length:6000},(_,i)=>['Cat','Nome'+i,'X'])),/linhas demais/);
  console.log('IMPORT segurança ok (bomba zip e linhas)');
})();

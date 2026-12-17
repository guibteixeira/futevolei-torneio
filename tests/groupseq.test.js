/* Grupos que dividem a mesma quadra jogam em sequência: o 3º grupo só começa depois que o 1º termina na quadra. */
const assert=require('assert'),A=require('../src/core.js');
const S=A.newState();S.cfg={name:'t',courts:2,start:'20:00',gap:0,rest:0};
const C=S.cats[0];for(let i=1;i<=12;i++)C.teams.push({id:'t'+i,name:'D'+i});C.nextId=13;C.groupSize=4;C.qualMode='best';C.target=8;
let seed=7;A.drawGroups(C,()=>{seed=(seed*16807)%2147483647;return seed/2147483647;});
C.groupCourts={0:[1],1:[2],2:[1]};
const L=A.derive(S).sched.list.filter(m=>m.gid.includes('/G'));
const gOf=m=>+m.gid.split('/G')[1].split('.')[0];
const q1=L.filter(m=>m.court===1);
const lastA=Math.max(...q1.filter(m=>gOf(m)===0).map(m=>m.end)),firstC=Math.min(...q1.filter(m=>gOf(m)===2).map(m=>m.start));
assert(firstC>=lastA,'grupo 3 começou ('+A.fmt(firstC)+') antes de o grupo 1 terminar ('+A.fmt(lastA)+')');
assert.strictEqual(L.filter(m=>m.court===2).every(m=>gOf(m)===1),true);
assert.strictEqual(A.conflicts(A.derive(S)).length,0);
console.log('GRUPOS EM SEQUÊNCIA OK');

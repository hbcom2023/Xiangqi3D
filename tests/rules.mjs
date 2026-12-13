import assert from 'node:assert/strict';
import {start,play,unplay,moves,outcome,fen,checked,iccs,notation} from '../web/rules.mjs';
import {search} from '../web/engine.mjs';
const b=start();
function count(s,d){
  if(!d)return 1;
  let n=0;
  for(const m of moves(b,s)){
    play(b,m);n+=count(-s,d-1);unplay(b,m);
  }
  return n;
}
assert.deepEqual([1,2,3,4].map(d=>count(1,d)),[44,1920,79666,3290240]);assert.deepEqual(b,start());
const find=(b,s,c)=>moves(b,s).find(m=>iccs(m)===c);
assert.equal(notation(b,find(b,1,'b2e2')),'炮八平五');
assert.ok(find(b,1,'b2b9').take);assert.equal(find(b,1,'b2b7'),undefined);
b[73]=7;assert.equal(find(b,1,'b0c2'),undefined);
b[75]=7;assert.equal(find(b,1,'c0e2'),undefined);
let end=new Int8Array(90);end[4]=-5;end[85]=5;
assert.ok(checked(end,1)&&checked(end,-1));end[40]=1;
assert.ok(!checked(end,1)&&!find(end,1,'e5f5'));
end[40]=7;end[67]=4;assert.ok(find(end,1,'e5f5'));assert.ok(!find(end,1,'e5e4'));
end[40]=0;end[49]=7;assert.ok(!find(end,1,'e4f4'));
end[67]=0;end[3+9*3]=1;end[5+9*3]=1;end[9]=1;
assert.equal(outcome(end,-1,[]).why,'困毙');
end[22]=1;assert.equal(outcome(end,-1,[]).why,'将死');
const board=start(),h=[];
for(const turn of ['b0c2','b9c7','c2b0','c7b9','b0c2','b9c7','c2b0','c7b9']){
  const s=h.length%2?-1:1,m=find(board,s,turn);
  play(board,m);h.push({...m,after:fen(board,-s),check:checked(board,-s)});
}
assert.equal(outcome(board,1,h).win,0);
assert.equal(outcome(board,1,h.map(m=>({...m,check:m.p>0}))).win,-1);
assert.equal(outcome(board,1,Array.from({length:120},()=>({take:0}))).why,'连续 60 回合未吃子');
let side=1,prev=[];
for(let ply=0;ply<20;ply++){
  const before=board.slice(),choice=search(board,side,0,prev);
  assert.deepEqual(board,before);
  assert.ok(find(board,side,iccs(choice)));play(board,choice);side=-side;
  prev.push(fen(board,side));if(!moves(board,side).length)break;
}
console.log('Rule, perft, notation, adjudication and local engine tests passed.');

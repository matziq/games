import {test} from "node:test";
import assert from "node:assert/strict";
import {newMazeGame,restoreMaze,advanceMaze,turn} from "./maze-engine.mjs";
test("generated levels have reachable pellets and power charges",()=>{
  const s=newMazeGame();
  for(let level=1;level<=20;level++){
    const seen=new Set(["1,1"]),queue=[[1,1]];
    for(let i=0;i<queue.length;i++){const [x,y]=queue[i];for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){const nx=x+dx,ny=y+dy,k=`${nx},${ny}`;if(s.grid[ny]?.[nx]===" "&&!seen.has(k)){seen.add(k);queue.push([nx,ny]);}}}
    for(const p of [...s.pellets,...s.power])assert.ok(seen.has(p),`level ${level}: ${p}`);
    s.pellets=[];s.power=[];s.phase="running";s.invulnerable=12;advanceMaze(s,()=>0);assert.equal(s.level,level+1);
  }
});
test("movement, collection, charge and level completion",()=>{
  const s=newMazeGame();s.phase="running";s.invulnerable=100;
  const d=s.grid[1][2]===" "?"right":"down";turn(s,d);const events=advanceMaze(s,()=>0);assert.ok(events.includes("pellet"));assert.equal(s.score,10);
  const [dx,dy]=s.grid[s.player.y][s.player.x+1]===" "?[1,0]:s.grid[s.player.y+1]?.[s.player.x]===" "?[0,1]:[-1,0];
  const next=dx===1?"right":dy===1?"down":"left";turn(s,next);s.power=[`${s.player.x+dx},${s.player.y+dy}`];assert.ok(advanceMaze(s,()=>0).includes("power"));assert.ok(s.scared>0);
  s.pellets=[];s.power=[];assert.ok(advanceMaze(s,()=>0).includes("level"));assert.equal(s.level,2);assert.equal(s.phase,"ready");
});
test("contact loses a life or catches a charged sentry",()=>{
  let s=newMazeGame();s.phase="running";s.invulnerable=0;s.ghosts[0]={x:1,y:1,dir:"right"};s.player.next=s.player.dir="left";
  assert.ok(advanceMaze(s,()=>0).includes("life"));assert.equal(s.lives,2);assert.equal(s.phase,"ready");
  s=newMazeGame();s.phase="running";s.invulnerable=0;s.scared=20;s.ghosts[0]={x:1,y:1,dir:"right"};s.player.next=s.player.dir="left";
  assert.ok(advanceMaze(s,()=>0).includes("ghost"));assert.equal(s.score,100);assert.equal(s.lives,3);
});
test("saved running games resume paused with their maze and progress",()=>{
  const s=newMazeGame();s.phase="running";s.score=150;s.lives=2;const r=restoreMaze(JSON.parse(JSON.stringify(s)));
  assert.equal(r.phase,"paused");assert.equal(r.score,150);assert.equal(r.lives,2);assert.deepEqual(r.grid,s.grid);assert.throws(()=>restoreMaze({...s,grid:[]}));
});

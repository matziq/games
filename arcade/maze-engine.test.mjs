import {test} from "node:test";
import assert from "node:assert/strict";
import {COLS,STEP,newMazeGame,restoreMaze,advanceMaze,actorPosition,turn} from "./maze-engine.mjs";
function run(s,seconds){const events=[];for(let i=0;i<seconds/STEP;i++)events.push(...advanceMaze(s,STEP,()=>0));return events;}
function quiet(s){s.phase="running";s.invulnerable=100;for(const g of s.ghosts)g.release=100;}
test("both fixed mazes have connected dots, power dots, tunnels and ghost house",()=>{
  const s=newMazeGame();
  for(let level=1;level<=2;level++){
    const seen=new Set(["10,21"]),queue=[[10,21]];
    for(let i=0;i<queue.length;i++){const [x,y]=queue[i];for(const [dx,dy] of [[1,0],[-1,0],[0,1],[0,-1]]){let nx=x+dx,ny=y+dy;if(y===11)nx=(nx+COLS)%COLS;const k=`${nx},${ny}`;if([".","o"].includes(s.grid[ny]?.[nx])&&!seen.has(k)){seen.add(k);queue.push([nx,ny]);}}}
    for(const p of [...s.pellets,...s.power])assert.ok(seen.has(p),`level ${level}: ${p}`);
    assert.ok(seen.has("0,11")&&seen.has("20,11"));assert.equal(s.grid[9][10],"=");assert.equal(s.grid[10][10],"H");
    s.pellets=[];s.power=[];s.phase="running";advanceMaze(s);assert.equal(s.level,level+1);
  }
});
test("movement is smooth and tunnel wrapping works",()=>{
  const s=newMazeGame();quiet(s);const before=actorPosition(s.player);advanceMaze(s);const after=actorPosition(s.player);assert.ok(after.x<before.x&&after.x>before.x-1);
  s.player={x:0,y:11,dir:"left",next:"left",progress:0};run(s,.2);assert.equal(s.player.x,20);
  s.player={x:9,y:21,dir:"left",next:"left",progress:.4};const a=actorPosition(s.player);turn(s,"right");const b=actorPosition(s.player);assert.ok(Math.abs(a.x-b.x)<1e-8);
});
test("four sentries leave the house and player can collect power and fruit",()=>{
  const s=newMazeGame();s.phase="running";s.invulnerable=100;run(s,10);assert.ok(s.ghosts.every(g=>g.mode==="active"));assert.equal(s.ghosts.length,4);
  quiet(s);s.player={x:1,y:2,dir:"down",next:"down",progress:0};const power=run(s,.2);assert.ok(power.includes("power"));assert.ok(s.fear>6);
  s.player={x:9,y:13,dir:"right",next:"right",progress:0};s.fruit=10;const score=s.score;assert.ok(run(s,.2).includes("fruit"));assert.ok(s.score>=score+100);
});
test("sentries can be caught while powered, otherwise cost a life",()=>{
  const s=newMazeGame();s.phase="running";s.invulnerable=0;s.player={x:10,y:21,dir:"left",next:"left",progress:0};s.ghosts[0]={x:10,y:21,dir:"left",progress:0,mode:"active",release:0};s.fear=7;
  assert.ok(advanceMaze(s,0).includes("ghost"));assert.equal(s.score,200);assert.equal(s.ghosts[0].mode,"house");
  s.fear=0;s.ghosts[0]={x:10,y:21,dir:"left",progress:0,mode:"active",release:0};assert.ok(advanceMaze(s,0).includes("life"));assert.equal(s.lives,2);assert.equal(s.phase,"ready");
});
test("new saves resume paused and old saves keep score, lives and level",()=>{
  const s=newMazeGame();quiet(s);run(s,.12);s.score=150;s.lives=2;
  const r=restoreMaze(JSON.parse(JSON.stringify(s)));assert.equal(r.phase,"paused");assert.equal(r.score,150);assert.deepEqual(r.player,s.player);assert.deepEqual(r.pellets,s.pellets);
  const migrated=restoreMaze({version:1,score:400,lives:2,level:3,phase:"running"});assert.equal(migrated.phase,"paused");assert.equal(migrated.score,400);assert.equal(migrated.lives,2);assert.equal(migrated.level,3);assert.equal(migrated.migrated,true);assert.throws(()=>restoreMaze({...s,grid:[]}));
});

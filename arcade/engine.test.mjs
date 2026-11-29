import {test} from "node:test";
import assert from "node:assert/strict";
import {W,newGame,restoreGame,advance,move,aim,fire,validGame} from "./engine.mjs";
test("brick hit produces debris event, score and next level",()=>{
  const s=newGame("breakout");s.phase="running";const brick=s.bricks[0];
  s.bricks=[brick];s.ball={x:brick.x+10,y:brick.y+brick.h+8,vx:0,vy:-240};
  const events=advance(s);assert.ok(events.some(e=>e.type==="destroy"));assert.equal(s.score,10);
  assert.equal(s.level,2);assert.equal(s.phase,"ready");assert.deepEqual(s.bricks.filter(b=>b.y===65).map(b=>b.x),[197,240]);
});
test("paddle bounces ball and missing it loses lives",()=>{
  const s=newGame("breakout");s.phase="running";s.ball={x:s.paddle,y:547,vx:0,vy:240};advance(s);assert.ok(s.ball.vy<0);
  s.ball.y=620;s.ball.vy=240;advance(s);assert.equal(s.lives,2);assert.equal(s.phase,"ready");
  s.lives=1;s.phase="running";s.ball.y=620;advance(s);assert.equal(s.phase,"lost");
});
test("invader hits, waves and enemy collision progress correctly",()=>{
  const s=newGame("invaders");s.phase="running";s.aliens=[s.aliens[0]];
  const a=s.aliens[0];s.bullets=[{x:a.x+5,y:a.y+10,w:4,h:12,vy:-410}];
  const events=advance(s);assert.ok(events.some(e=>e.type==="destroy"));assert.equal(s.score,20);assert.equal(s.level,2);assert.equal(s.aliens.length,40);
  s.phase="running";s.bullets=[{x:s.ship,y:542,w:4,h:11,vy:130}];advance(s);assert.equal(s.lives,2);assert.equal(s.phase,"ready");
  s.phase="running";s.aliens[0].y=520;advance(s);assert.equal(s.phase,"lost");
});
test("fire cooldown, movement bounds and saved running states",()=>{
  for(const kind of ["breakout","invaders"]){
    const s=newGame(kind);s.phase="running";aim(s,-100);move(s,-1);
    assert.ok((s.paddle??s.ship)>=34);aim(s,W+100);assert.ok((s.paddle??s.ship)<=W-34);
    if(kind==="invaders"){assert.equal(fire(s),true);assert.equal(fire(s),false);}
    const resumed=restoreGame(JSON.parse(JSON.stringify(s)),kind);
    assert.equal(resumed.phase,"paused");assert.equal(resumed.score,s.score);
    assert.equal(validGame(resumed,kind),true);assert.throws(()=>restoreGame({...s,lives:999},kind));
  }
});
test("higher bricks accelerate the ball and paddle preserves its speed",()=>{
  const speedAfter=row=>{const s=newGame("breakout");s.phase="running";const b=s.bricks.find(brick=>brick.y===65+row*23);s.ball={x:b.x+10,y:b.y+b.h+8,vx:0,vy:-240};advance(s);return s;};
  const low=speedAfter(4),high=speedAfter(0);
  assert.ok(Math.hypot(high.ball.vx,high.ball.vy)>Math.hypot(low.ball.vx,low.ball.vy));
  const before=Math.hypot(high.ball.vx,high.ball.vy);high.ball.x=high.paddle;high.ball.y=547;high.ball.vy=Math.abs(high.ball.vy);advance(high);assert.ok(Math.abs(Math.hypot(high.ball.vx,high.ball.vy)-before)<.01);
});
test("dropped powerup is caught and lasers destroy bricks",()=>{
  const original=Math.random;Math.random=()=>0;
  try{
    const s=newGame("breakout");s.phase="running";const b=s.bricks[0];s.ball={x:b.x+10,y:b.y+b.h+8,vx:0,vy:-240};advance(s);
    assert.equal(s.powerups.length,1);s.powerups[0].x=s.paddle;s.powerups[0].y=545;assert.ok(advance(s).some(e=>e.type==="powerup"));assert.ok(s.laserTime>14);assert.ok(fire(s));
    const target=s.bricks[1];s.ball.vx=0;s.ball.vy=-240;s.lasers=[{x:target.x+5,y:target.y+target.h+2}];const score=s.score;assert.ok(advance(s).some(e=>e.type==="destroy"));assert.equal(s.score,score+10);assert.ok(Math.hypot(s.ball.vx,s.ball.vy)>=439);
    const restored=restoreGame(s,"breakout");assert.equal(restored.laserTime,s.laserTime);assert.deepEqual(restored.lasers,s.lasers);
    s.lives=2;s.powerups=[{x:s.paddle,y:545,type:"life"}];advance(s);assert.equal(s.lives,3);
  }finally{Math.random=original;}
});
test("UFO crosses the sky, pays bonus, and last alien cruises faster",()=>{
  const s=newGame("invaders");s.phase="running";s.ufoDelay=0;advance(s);assert.ok(s.ufo);const prior=s.ufo.x;advance(s);assert.notEqual(s.ufo.x,prior);
  s.ufo={x:200,y:20,vx:110};s.bullets=[{x:205,y:25,w:4,h:12,vy:-410}];assert.ok(advance(s).some(e=>e.type==="destroy"));assert.equal(s.score,200);assert.equal(s.ufo,null);
  const full=newGame("invaders"),last=newGame("invaders");full.phase=last.phase="running";last.aliens=[last.aliens[0]];
  const f=full.aliens[0].x,l=last.aliens[0].x;advance(full);advance(last);assert.ok(last.aliens[0].x-l>(full.aliens[0].x-f)*5);
});
test("old arcade saves migrate without losing progress",()=>{
  const b=newGame("breakout");b.score=300;b.level=5;b.bricks=[{x:25,y:65,w:39,h:17,color:0},{x:412,y:157,w:39,h:17,color:4}];delete b.powerups;delete b.laserTime;delete b.laserDelay;delete b.lasers;
  const restored=restoreGame(b,"breakout");assert.equal(restored.score,300);assert.deepEqual(restored.bricks,b.bricks);assert.equal(restored.level,5);assert.deepEqual(restored.powerups,[]);assert.equal(restored.laserTime,0);
  const i=newGame("invaders");i.score=200;delete i.ufo;delete i.ufoDelay;const r=restoreGame(i,"invaders");assert.equal(r.score,200);assert.equal(r.ufo,null);assert.equal(r.ufoDelay,12);
});
test("formations change for 20,000 levels and remain within the playfield",()=>{
  const s=newGame("breakout"),seen=new Set();
  for(let level=1;level<=20000;level++){
    if(level>1){
      s.phase="running";s.level=level-1;s.bricks=[{x:25,y:65,w:39,h:17,color:0}];s.ball={x:35,y:90,vx:0,vy:-240};
      advance(s);assert.equal(s.level,level);assert.equal(s.phase,"ready");
    }
    const signature=s.bricks.map(b=>`${b.x},${b.y}`).join(";");
    assert.ok(!seen.has(signature),`repeated formation at level ${level}`);seen.add(signature);
    assert.ok(s.bricks.length>=10&&s.bricks.length<=50);
    assert.ok(s.bricks.every(b=>b.x>=0&&b.x+b.w<=W&&b.y>=65&&b.y+b.h<=174));
    assert.equal(new Set(s.bricks.map(b=>b.y)).size,5);
  }
  assert.ok(validGame(s,"breakout"));
});

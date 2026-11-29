import {test} from "node:test";
import assert from "node:assert/strict";
import {W,newGame,restoreGame,advance,move,aim,fire,validGame,alienPosition} from "./engine.mjs";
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
  const i=newGame("invaders");i.score=200;delete i.ufo;delete i.ufoDelay;delete i.shields;delete i.diveDelay;const r=restoreGame(i,"invaders");assert.equal(r.score,200);assert.equal(r.ufo,null);assert.equal(r.ufoDelay,12);assert.equal(r.shields.length,66);assert.equal(r.diveDelay,5);
});
test("both sides chip shields at impact, then shots pass through the gap",()=>{
  const s=newGame("invaders");s.phase="running";s.enemyDelay=1000;s.shields=[{x:200,y:440,hp:2}];
  s.bullets=[{x:202,y:430,w:4,h:11,vy:130}];
  assert.ok(advance(s).some(e=>e.type==="shield"));assert.equal(s.shields[0].hp,1);assert.equal(s.bullets.length,0);
  s.bullets=[{x:202,y:449,w:4,h:12,vy:-410}];
  assert.ok(advance(s).some(e=>e.type==="shield"));assert.equal(s.shields.length,0);assert.equal(s.bullets.length,0);
  s.bullets=[{x:202,y:430,w:4,h:11,vy:130}];assert.ok(!advance(s).some(e=>e.type==="shield"));assert.equal(s.bullets.length,1);
});
test("repeated shots open a complete channel through an intact shield",()=>{
  const s=newGame("invaders");s.phase="running";s.enemyDelay=1000;s.ufoDelay=1000;
  for(let shot=0;shot<8;shot++){
    s.bullets=[{x:225,y:480,w:4,h:12,vy:-410}];
    let impact=false;for(let i=0;i<30&&s.bullets.length;i++)impact=advance(s).some(e=>e.type==="shield")||impact;
    assert.ok(impact);
  }
  assert.ok(!s.shields.some(c=>c.x===220));
  s.bullets=[{x:225,y:480,w:4,h:12,vy:-410}];
  for(let i=0;i<16;i++)assert.ok(!advance(s).some(e=>e.type==="shield"));
  assert.ok(s.bullets[0].y<440);
});
test("divers start only at wave three, fire near the ship, and rejoin their moving slot",()=>{
  const s=newGame("invaders");s.phase="running";s.level=2;s.diveDelay=0;s.enemyDelay=1000;s.ufoDelay=1000;s.shields=[];
  for(let i=0;i<360;i++)advance(s);assert.ok(s.aliens.every(a=>!a.dive));
  const random=Math.random;Math.random=()=>0;
  try{
    s.level=3;s.diveDelay=0;assert.ok(advance(s).some(e=>e.type==="dive"));const diver=s.aliens.find(a=>a.dive);assert.ok(diver);
    const saved=restoreGame(JSON.parse(JSON.stringify(s)),"invaders");assert.equal(saved.phase,"paused");assert.deepEqual(saved.aliens.find(a=>a.dive).dive,diver.dive);
    let fired=false,deepest=0,returned=false;
    for(let i=0;i<500;i++){s.bullets=[];const events=advance(s);if(diver.dive)deepest=Math.max(deepest,alienPosition(diver).y);if(events.some(e=>e.type==="dive-fire")){fired=true;assert.ok(s.bullets.some(b=>b.vy>0));}if(events.some(e=>e.type==="return")){returned=true;break;}}
    assert.ok(fired&&returned);assert.ok(deepest>450);assert.equal(diver.dive,undefined);assert.ok(Math.abs((s.aliens[1].x-diver.x)-47)<.001);
  }finally{Math.random=random;}
});
test("a diving alien can be hit and is not restored to formation",()=>{
  const s=newGame("invaders");s.phase="running";s.level=3;s.enemyDelay=1000;s.diveDelay=1000;s.shields=[];
  const diver=s.aliens[0];diver.dive={elapsed:1.5,targetX:240,fired:false};const pos=alienPosition(diver);
  s.bullets=[{x:pos.x+5,y:pos.y+10,w:4,h:12,vy:-410}];assert.ok(advance(s).some(e=>e.type==="destroy"));assert.equal(s.score,20);assert.equal(s.aliens.length,39);assert.ok(!s.aliens.includes(diver));
  for(let i=0;i<500;i++)assert.ok(!advance(s).some(e=>e.type==="return"));assert.equal(s.aliens.length,39);
});
test("damaged shields and a dive survive save and resume",()=>{
  const s=newGame("invaders");s.phase="running";s.level=3;s.shields[0].hp=1;s.shields.splice(1,1);s.aliens[0].dive={elapsed:1.4,targetX:200,fired:true};s.bullets=[{x:150,y:390,w:4,h:11,vx:50,vy:190}];
  const resumed=restoreGame(JSON.parse(JSON.stringify(s)),"invaders");assert.equal(resumed.phase,"paused");assert.deepEqual(resumed.shields,s.shields);assert.deepEqual(resumed.aliens[0].dive,s.aliens[0].dive);assert.deepEqual(resumed.bullets,s.bullets);
});
test("sticky pickup catches the ball until a fresh fire and follows the paddle",()=>{
  const s=newGame("breakout");s.phase="running";s.powerups=[{x:s.paddle,y:545,type:"sticky"}];advance(s);assert.ok(s.stickyTime>0);
  s.ball={x:s.paddle+10,y:547,vx:0,vy:240};assert.ok(advance(s).some(e=>e.type==="catch"));assert.ok(s.ball.stuck);
  aim(s,300);advance(s);assert.equal(s.ball.x,310);assert.equal(fire(s,false),false);assert.ok(s.ball.stuck);
  const saved=restoreGame(JSON.parse(JSON.stringify(s)),"breakout");assert.equal(saved.phase,"paused");assert.ok(saved.ball.stuck);assert.equal(saved.stickyTime,s.stickyTime);
  saved.phase="running";assert.ok(fire(saved,true));assert.equal(saved.ball.stuck,false);assert.ok(saved.ball.vy<0);
});
test("multiball creates three trajectories and only the final lost ball costs a life",()=>{
  const s=newGame("breakout");s.phase="running";s.powerups=[{x:s.paddle,y:545,type:"multi"}];advance(s);
  assert.equal(s.extraBalls.length,2);assert.notEqual(s.extraBalls[0].vx,s.extraBalls[1].vx);
  s.ball.y=620;advance(s);assert.equal(s.lives,3);assert.equal(s.extraBalls.length,1);assert.equal(s.phase,"running");
  s.ball.y=620;advance(s);assert.equal(s.lives,3);assert.equal(s.extraBalls.length,0);
  const resumed=restoreGame(JSON.parse(JSON.stringify(s)),"breakout");resumed.phase="running";resumed.ball.y=620;advance(resumed);assert.equal(resumed.lives,2);assert.equal(resumed.phase,"ready");
});
test("flames burn every intersecting brick once without hitting neighboring columns",()=>{
  const s=newGame("breakout");s.phase="running";s.ball={x:400,y:400,vx:0,vy:-240};
  s.bricks=[{x:230,y:65,w:39,h:17,color:0},{x:230,y:111,w:39,h:17,color:1},{x:280,y:65,w:39,h:17,color:2}];
  s.powerups=[{x:240,y:545,type:"flame"}];advance(s);assert.ok(s.flameTime>0);assert.ok(fire(s,true));
  const events=advance(s);assert.equal(events.filter(e=>e.type==="destroy").length,2);assert.equal(s.score,20);assert.equal(s.bricks.length,1);assert.equal(s.bricks[0].x,280);
  advance(s);assert.equal(s.score,20);const saved=restoreGame(JSON.parse(JSON.stringify(s)),"breakout");assert.deepEqual(saved.flames,s.flames);assert.equal(saved.flameTime,s.flameTime);
  saved.phase="running";saved.paddle=295;saved.flameDelay=0;fire(saved,true);assert.ok(advance(saved).some(e=>e.type==="level"));assert.equal(saved.level,2);
});
test("powerups and multiball migrate old progress and retain new saved state",()=>{
  const s=newGame("breakout");s.phase="running";s.powerups=[{x:240,y:545,type:"multi"}];advance(s);
  s.flameTime=10;s.stickyTime=8;s.extraBalls[0].stuck=true;s.extraBalls[0].offset=12;
  const resumed=restoreGame(JSON.parse(JSON.stringify(s)),"breakout");assert.deepEqual(resumed.extraBalls,s.extraBalls);assert.equal(resumed.flameTime,10);assert.equal(resumed.stickyTime,8);
  delete s.extraBalls;delete s.flameTime;delete s.flameDelay;delete s.flames;delete s.stickyTime;
  const old=restoreGame(s,"breakout");assert.deepEqual(old.extraBalls,[]);assert.equal(old.flameTime,0);assert.equal(old.stickyTime,0);
});
test("all five powerups can drop from a broken brick",()=>{
  const original=Math.random;
  try{
    for(const [index,type] of ["laser","life","sticky","multi","flame"].entries()){
      const s=newGame("breakout");s.phase="running";const b=s.bricks[0];s.ball={x:b.x+10,y:b.y+b.h+8,vx:0,vy:-240};
      let n=0;Math.random=()=>n++%2===0?0:(index+.5)/5;
      advance(s);assert.equal(s.powerups[0].type,type);
    }
  }finally{Math.random=original;}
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

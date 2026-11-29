import {test} from "node:test";
import assert from "node:assert/strict";
import {W,newGame,restoreGame,advance,move,aim,fire,validGame} from "./engine.mjs";
test("brick hit produces debris event, score and next level",()=>{
  const s=newGame("breakout");s.phase="running";const brick=s.bricks[0];
  s.bricks=[brick];s.ball={x:brick.x+10,y:brick.y+brick.h+8,vx:0,vy:-240};
  const events=advance(s);assert.ok(events.some(e=>e.type==="destroy"));assert.equal(s.score,10);
  assert.equal(s.level,2);assert.equal(s.phase,"ready");assert.equal(s.bricks.length,50);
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

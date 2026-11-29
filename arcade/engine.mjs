export const W=480,H=600,STEP=1/120;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
function bricks(level){return Array.from({length:50},(_,i)=>({x:25+(i%10)*43,y:65+Math.floor(i/10)*23,w:39,h:17,color:(Math.floor(i/10)+level)%5}));}
function aliens(){return Array.from({length:40},(_,i)=>({x:52+(i%8)*47,y:55+Math.floor(i/8)*35,w:30,h:22,color:Math.floor(i/8)%5}));}
export function newGame(kind){
  if(kind==="breakout")return {version:1,kind,phase:"ready",score:0,lives:3,level:1,paddle:240,ball:{x:240,y:517,vx:150,vy:-240},bricks:bricks(1)};
  if(kind==="invaders")return {version:1,kind,phase:"ready",score:0,lives:3,level:1,ship:240,aliens:aliens(),bullets:[],direction:1,fireDelay:0,enemyDelay:1};
  throw new Error("Unknown game");
}
export function validGame(s,kind){
  if(!s||s.version!==1||s.kind!==kind||!["ready","running","paused","lost"].includes(s.phase)||
    !Number.isSafeInteger(s.score)||s.score<0||!Number.isInteger(s.lives)||s.lives<0||s.lives>3||!Number.isInteger(s.level)||s.level<1||s.level>10000)return false;
  const num=n=>Number.isFinite(n)&&Math.abs(n)<10000;
  const rect=o=>o&&[o.x,o.y,o.w,o.h,o.color].every(num)&&o.w>0&&o.h>0;
  if(kind==="breakout")return num(s.paddle)&&s.ball&&[s.ball.x,s.ball.y,s.ball.vx,s.ball.vy].every(num)&&Array.isArray(s.bricks)&&s.bricks.length<=50&&s.bricks.every(rect);
  return num(s.ship)&&[-1,1].includes(s.direction)&&num(s.fireDelay)&&num(s.enemyDelay)&&Array.isArray(s.aliens)&&s.aliens.length<=40&&s.aliens.every(rect)&&
    Array.isArray(s.bullets)&&s.bullets.length<=100&&s.bullets.every(b=>b&&[b.x,b.y,b.w,b.h,b.vy].every(num));
}
export function restoreGame(s,kind){if(!validGame(s,kind))throw new Error("Invalid saved game");const result=structuredClone(s);if(result.phase==="running")result.phase="paused";return result;}
export function move(s,direction){if(s.phase!=="running")return;const field=s.kind==="breakout"?"paddle":"ship";s[field]=clamp(s[field]+direction*310*STEP,34,W-34);}
export function aim(s,x){if(s.phase!=="running")return;const field=s.kind==="breakout"?"paddle":"ship";s[field]=clamp(x,34,W-34);}
export function fire(s){
  if(s.kind!=="invaders"||s.phase!=="running"||s.fireDelay>0)return false;
  s.bullets.push({x:s.ship-2,y:530,w:4,h:12,vy:-410});s.fireDelay=.22;return true;
}
function lostLife(s,events){
  s.lives--;events.push({type:"life"});
  if(s.lives<=0){s.phase="lost";return;}
  s.phase="ready";
  if(s.kind==="breakout")s.ball={x:s.paddle,y:517,vx:150,vy:-240};else{s.bullets=[];s.enemyDelay=1;}
}
export function advance(s){
  const events=[];
  if(s.phase!=="running")return events;
  if(s.kind==="breakout"){
    const b=s.ball,oldY=b.y;b.x+=b.vx*STEP;b.y+=b.vy*STEP;
    if(b.x<7||b.x>W-7){b.x=clamp(b.x,7,W-7);b.vx=-b.vx;events.push({type:"bounce"});}
    if(b.y<7){b.y=7;b.vy=Math.abs(b.vy);events.push({type:"bounce"});}
    if(b.vy>0&&oldY+7<=555&&b.y+7>=555&&Math.abs(b.x-s.paddle)<=43){
      b.y=548;b.vx=clamp((b.x-s.paddle)*5,-205,205);b.vy=-Math.sqrt(300**2-b.vx**2);events.push({type:"bounce"});
    }
    const rect={x:b.x-7,y:b.y-7,w:14,h:14};
    const index=s.bricks.findIndex(brick=>overlap(rect,brick));
    if(index>=0){
      const brick=s.bricks.splice(index,1)[0];s.score+=10;
      if(oldY+7<=brick.y||oldY-7>=brick.y+brick.h)b.vy=-b.vy;else b.vx=-b.vx;
      events.push({type:"destroy",x:brick.x+brick.w/2,y:brick.y+brick.h/2,color:brick.color});
      if(!s.bricks.length){s.level++;s.bricks=bricks(s.level);s.phase="ready";s.ball={x:s.paddle,y:517,vx:150,vy:-240};events.push({type:"level"});}
    }
    if(b.y>H+10)lostLife(s,events);
  }else{
    s.fireDelay=Math.max(0,s.fireDelay-STEP);s.enemyDelay-=STEP;
    const speed=Math.min(90,22+s.level*4+(40-s.aliens.length)*.8);
    if(s.aliens.some(a=>a.x+(s.direction*speed*STEP)<12||a.x+a.w+(s.direction*speed*STEP)>W-12)){
      s.direction*=-1;for(const a of s.aliens)a.y+=12;events.push({type:"step"});
    }
    for(const a of s.aliens)a.x+=s.direction*speed*STEP;
    if(s.aliens.some(a=>a.y+a.h>=530)){s.lives=0;s.phase="lost";events.push({type:"life"});return events;}
    if(s.enemyDelay<=0&&s.aliens.length){
      const a=s.aliens[Math.floor(Math.random()*s.aliens.length)];
      s.bullets.push({x:a.x+a.w/2-2,y:a.y+a.h,w:4,h:11,vy:130+Math.min(80,s.level*5)});
      s.enemyDelay=Math.max(.35,1.1-s.level*.04);
    }
    for(const b of s.bullets)b.y+=b.vy*STEP;
    for(const b of s.bullets){
      if(b.vy<0){
        const index=s.aliens.findIndex(a=>overlap(a,b));
        if(index>=0){const a=s.aliens.splice(index,1)[0];b.y=-100;s.score+=20;events.push({type:"destroy",x:a.x+a.w/2,y:a.y+a.h/2,color:a.color});}
      }else if(overlap(b,{x:s.ship-24,y:540,w:48,h:18})){b.y=H+100;lostLife(s,events);break;}
    }
    s.bullets=s.bullets.filter(b=>b.y>-20&&b.y<H+20);
    if(!s.aliens.length){s.level++;s.aliens=aliens();s.bullets=[];s.direction=1;s.phase="ready";s.enemyDelay=1;events.push({type:"level"});}
  }
  return events;
}

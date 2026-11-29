export const W=480,H=600,STEP=1/120;
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const overlap=(a,b)=>a.x<b.x+b.w&&a.x+a.w>b.x&&a.y<b.y+b.h&&a.y+a.h>b.y;
const FORMATIONS=[
  ["..##..##..",".########.",".########.","..######..","....##...."],
  ["....##....","...####...","..######..","...####...","....##...."],
  [".##....##.",".###..###.","..######..",".###..###.",".##....##."],
  ["....##....","...####...","...####...","..######..","...#..#..."],
  [".#......#.",".##....##.",".########.",".##.##.##.","..######.."],
  ["....##....",".########.","..######..",".###..###.",".##....##."],
  ["....##....","...####...","..######..",".########.","....##...."],
  ["....##....","...####...","..######..","....##....","....##...."],
  [".##....##.","..##..##..","...####...","..##..##..",".##....##."],
  [".########.","..######..","...####...","..######..",".########."],
  [".#..##..#.",".##.##.##.",".########.","..######..",".########."],
  ["...####...","..######..",".########.","..#....#..",".##....##."]
];
function bricks(level){
  let rows=FORMATIONS[level-1];
  if(!rows){
    // Mirrored bits encode the level, so generated formations do not repeat for over a million levels.
    const anchors=new Set([0,6,12,18,22]);
    const code=(Math.imul(level-FORMATIONS.length-1,638057)+50749)&0xfffff;
    let bit=0;
    const half=Array.from({length:25},(_,i)=>anchors.has(i)||Boolean(code&(1<<bit++)));
    rows=Array.from({length:5},(_,y)=>{
      const left=half.slice(y*5,y*5+5).map(occupied=>occupied?"#":".").join("");
      return left+[...left].reverse().join("");
    });
  }
  const result=[];
  for(let y=0;y<5;y++)for(let x=0;x<10;x++)if(rows[y][x]==="#")result.push({x:25+x*43,y:65+y*23,w:39,h:17,color:(y+level)%5});
  return result;
}
function aliens(){return Array.from({length:40},(_,i)=>({x:52+(i%8)*47,y:55+Math.floor(i/8)*35,w:30,h:22,color:Math.floor(i/8)%5}));}
function shields(){
  const cells=[];
  for(const left of [65,210,355])for(let row=0;row<4;row++)for(let col=0;col<6;col++){
    if(row===3&&(col===2||col===3))continue;
    cells.push({x:left+col*10,y:440+row*8,hp:2});
  }
  return cells;
}
export function alienPosition(a){
  if(!a.dive)return {x:a.x,y:a.y};
  const t=clamp(a.dive.elapsed/4,0,1),arc=Math.sin(Math.PI*t);
  return {x:clamp(a.x+(a.dive.targetX-a.x-a.w/2)*arc+80*Math.sin(2*Math.PI*t),0,W-a.w),y:a.y+Math.max(0,490-a.y)*arc};
}
export function newGame(kind){
  if(kind==="breakout")return {version:1,kind,phase:"ready",score:0,lives:3,level:1,paddle:240,ball:{x:240,y:517,vx:150,vy:-240},extraBalls:[],bricks:bricks(1),powerups:[],laserTime:0,laserDelay:0,lasers:[],stickyTime:0,flameTime:0,flameDelay:0,flames:[]};
  if(kind==="invaders")return {version:1,kind,phase:"ready",score:0,lives:3,level:1,ship:240,aliens:aliens(),bullets:[],direction:1,fireDelay:0,enemyDelay:1,ufo:null,ufoDelay:12,shields:shields(),diveDelay:5};
  throw new Error("Unknown game");
}
export function validGame(s,kind){
  if(!s||s.version!==1||s.kind!==kind||!["ready","running","paused","lost"].includes(s.phase)||
    !Number.isSafeInteger(s.score)||s.score<0||!Number.isInteger(s.lives)||s.lives<0||s.lives>3||!Number.isSafeInteger(s.level)||s.level<1)return false;
  const num=n=>Number.isFinite(n)&&Math.abs(n)<10000;
  const rect=o=>o&&[o.x,o.y,o.w,o.h,o.color].every(num)&&o.w>0&&o.h>0;
  const ball=b=>b&&[b.x,b.y,b.vx,b.vy].every(num)&&(b.stuck===undefined||typeof b.stuck==="boolean")&&(b.offset===undefined||num(b.offset));
  if(kind==="breakout")return num(s.paddle)&&ball(s.ball)&&Array.isArray(s.extraBalls)&&s.extraBalls.length<=2&&s.extraBalls.every(ball)&&Array.isArray(s.bricks)&&s.bricks.length<=50&&s.bricks.every(rect)&&
    Array.isArray(s.powerups)&&s.powerups.length<=50&&s.powerups.every(p=>p&&[p.x,p.y].every(num)&&["laser","life","sticky","multi","flame"].includes(p.type))&&num(s.laserTime)&&s.laserTime>=0&&num(s.laserDelay)&&Array.isArray(s.lasers)&&s.lasers.length<=100&&s.lasers.every(b=>b&&[b.x,b.y].every(num))&&num(s.stickyTime)&&s.stickyTime>=0&&num(s.flameTime)&&s.flameTime>=0&&num(s.flameDelay)&&Array.isArray(s.flames)&&s.flames.length<=4&&s.flames.every(f=>f&&num(f.x)&&num(f.remaining)&&f.remaining>=0);
  return num(s.ship)&&[-1,1].includes(s.direction)&&num(s.fireDelay)&&num(s.enemyDelay)&&Array.isArray(s.aliens)&&s.aliens.length<=40&&s.aliens.every(a=>rect(a)&&(!a.dive||(num(a.dive.elapsed)&&a.dive.elapsed>=0&&a.dive.elapsed<=4&&num(a.dive.targetX)&&typeof a.dive.fired==="boolean")))&&
    Array.isArray(s.bullets)&&s.bullets.length<=100&&s.bullets.every(b=>b&&[b.x,b.y,b.w,b.h,b.vy].every(num)&&(b.vx===undefined||num(b.vx)))&&num(s.ufoDelay)&&(s.ufo===null||(s.ufo&&[s.ufo.x,s.ufo.y,s.ufo.vx].every(num)))&&
    Array.isArray(s.shields)&&s.shields.length<=66&&s.shields.every(c=>c&&[c.x,c.y].every(num)&&Number.isInteger(c.hp)&&c.hp>=1&&c.hp<=2)&&num(s.diveDelay);
}
export function restoreGame(s,kind){
  if(!s||typeof s!=="object")throw new Error("Invalid saved game");
  const result=structuredClone(s);
  if(kind==="breakout"){result.powerups??=[];result.laserTime??=0;result.laserDelay??=0;result.lasers??=[];result.extraBalls??=[];result.stickyTime??=0;result.flameTime??=0;result.flameDelay??=0;result.flames??=[];}
  else{result.ufo??=null;result.ufoDelay??=12;result.shields??=shields();result.diveDelay??=5;}
  if(!validGame(result,kind))throw new Error("Invalid saved game");
  if(result.phase==="running")result.phase="paused";return result;
}
export function move(s,direction){if(s.phase!=="running")return;const field=s.kind==="breakout"?"paddle":"ship";s[field]=clamp(s[field]+direction*310*STEP,34,W-34);}
export function aim(s,x){if(s.phase!=="running")return;const field=s.kind==="breakout"?"paddle":"ship";s[field]=clamp(x,34,W-34);}
export function fire(s,fresh=true){
  if(s.phase!=="running")return false;
  if(s.kind==="breakout"){
    if(fresh){
      let released=false;
      for(const b of [s.ball,...s.extraBalls])if(b.stuck){b.stuck=false;b.vy=-Math.abs(b.vy||300);released=true;}
      if(released)return true;
    }
    if(s.flameTime>0&&s.flameDelay<=0){s.flames.push({x:s.paddle,remaining:.4});s.flameDelay=.6;return true;}
    if(s.laserTime<=0||s.laserDelay>0)return false;
    s.lasers.push({x:s.paddle-34,y:548},{x:s.paddle+34,y:548});s.laserDelay=.3;return true;
  }
  if(s.fireDelay>0)return false;
  s.bullets.push({x:s.ship-2,y:530,w:4,h:12,vy:-410});s.fireDelay=.22;return true;
}
function lostLife(s,events){
  s.lives--;events.push({type:"life"});
  if(s.lives<=0){s.phase="lost";return;}
  s.phase="ready";
  if(s.kind==="breakout"){s.ball={x:s.paddle,y:517,vx:150,vy:-240};s.extraBalls=[];s.lasers=[];s.powerups=[];s.laserTime=0;s.stickyTime=0;s.flameTime=0;s.flames=[];}else{s.bullets=[];s.enemyDelay=1;}
}
function destroyBrick(s,index,events){
  const brick=s.bricks.splice(index,1)[0];s.score+=10;
  events.push({type:"destroy",x:brick.x+brick.w/2,y:brick.y+brick.h/2,color:brick.color});
  if(Math.random()<.2){const types=["laser","life","sticky","multi","flame"];s.powerups.push({x:brick.x+brick.w/2,y:brick.y+brick.h,type:types[Math.floor(Math.random()*types.length)]});}
  const row=clamp(Math.round((brick.y-65)/23),0,4);
  for(const ball of [s.ball,...s.extraBalls]){
    const current=Math.hypot(ball.vx,ball.vy),speed=Math.max(current,300+(4-row)*35);
    if(current>0){ball.vx*=speed/current;ball.vy*=speed/current;}
  }
}
function multiball(s){
  const source=s.ball,speed=Math.max(300,Math.hypot(source.vx,source.vy));
  const angle=Math.atan2(source.vy||-speed,source.vx||0);
  while(s.extraBalls.length<2){
    const spread=s.extraBalls.length===0?-.5:.5,theta=angle+spread;
    s.extraBalls.push({x:source.x,y:source.y,vx:Math.cos(theta)*speed,vy:Math.sin(theta)*speed});
  }
}
export function advance(s){
  const events=[];
  if(s.phase!=="running")return events;
  if(s.kind==="breakout"){
    let active=[];
    for(const b of [s.ball,...s.extraBalls]){
    if(b.stuck){b.x=clamp(s.paddle+(b.offset||0),7,W-7);b.y=548;active.push(b);continue;}
    const oldY=b.y;b.x+=b.vx*STEP;b.y+=b.vy*STEP;
    if(b.x<7||b.x>W-7){b.x=clamp(b.x,7,W-7);b.vx=-b.vx;events.push({type:"bounce"});}
    if(b.y<7){b.y=7;b.vy=Math.abs(b.vy);events.push({type:"bounce"});}
    if(b.vy>0&&oldY+7<=555&&b.y+7>=555&&Math.abs(b.x-s.paddle)<=43){
      const speed=Math.max(300,Math.hypot(b.vx,b.vy));b.y=548;b.vx=clamp((b.x-s.paddle)*5,-205,205);b.vy=-Math.sqrt(speed**2-b.vx**2);
      if(s.stickyTime>0){b.stuck=true;b.offset=b.x-s.paddle;events.push({type:"catch"});}else events.push({type:"bounce"});
    }
    const rect={x:b.x-7,y:b.y-7,w:14,h:14};
    const index=s.bricks.findIndex(brick=>overlap(rect,brick));
    if(index>=0){
      const brick=s.bricks[index];
      if(oldY+7<=brick.y||oldY-7>=brick.y+brick.h)b.vy=-b.vy;else b.vx=-b.vx;
      destroyBrick(s,index,events);
    }
    if(b.y<=H+10)active.push(b);
    }
    if(active.length){s.ball=active[0];s.extraBalls=active.slice(1);}
    s.laserTime=Math.max(0,s.laserTime-STEP);s.laserDelay=Math.max(0,s.laserDelay-STEP);
    s.stickyTime=Math.max(0,s.stickyTime-STEP);s.flameTime=Math.max(0,s.flameTime-STEP);s.flameDelay=Math.max(0,s.flameDelay-STEP);
    for(const p of s.powerups)p.y+=105*STEP;
    s.powerups=s.powerups.filter(p=>{
      if(p.y>=545&&p.y<=570&&Math.abs(p.x-s.paddle)<=50){
        if(p.type==="laser"){s.laserTime=15;s.flameTime=0;}
        else if(p.type==="flame"){s.flameTime=15;s.laserTime=0;}
        else if(p.type==="sticky")s.stickyTime=15;
        else if(p.type==="multi"&&active.length)multiball(s);
        else if(p.type==="life"){if(s.lives<3)s.lives++;else s.score+=50;}
        events.push({type:"powerup",power:p.type});return false;
      }
      return p.y<H+15;
    });
    for(const laser of s.lasers){
      laser.y-=500*STEP;
      const hit=s.bricks.findIndex(brick=>overlap({x:laser.x-2,y:laser.y,w:4,h:12},brick));
      if(hit>=0){destroyBrick(s,hit,events);laser.y=-30;}
    }
    s.lasers=s.lasers.filter(laser=>laser.y>-20);
    for(const flame of s.flames){
      flame.x=s.paddle;
      for(let i=s.bricks.length-1;i>=0;i--)if(overlap(s.bricks[i],{x:flame.x-7,y:0,w:14,h:555}))destroyBrick(s,i,events);
      flame.remaining-=STEP;
    }
    s.flames=s.flames.filter(flame=>flame.remaining>0);
    if(!s.bricks.length){s.level++;s.bricks=bricks(s.level);s.phase="ready";s.ball={x:s.paddle,y:517,vx:150,vy:-240};s.extraBalls=[];s.lasers=[];s.flames=[];s.powerups=[];events.push({type:"level"});}
    else if(!active.length)lostLife(s,events);
  }else{
    s.fireDelay=Math.max(0,s.fireDelay-STEP);s.enemyDelay-=STEP;
    const speed=Math.min(240,22+s.level*4+(40-s.aliens.length)*4.3);
    if(s.aliens.some(a=>a.x+(s.direction*speed*STEP)<12||a.x+a.w+(s.direction*speed*STEP)>W-12)){
      s.direction*=-1;for(const a of s.aliens)a.y+=12;events.push({type:"step"});
    }
    for(const a of s.aliens)a.x+=s.direction*speed*STEP;
    if(s.level>=3){
      s.diveDelay-=STEP;
      if(s.diveDelay<=0&&s.aliens.length&&!s.aliens.some(a=>a.dive)){
        const a=s.aliens[Math.floor(Math.random()*s.aliens.length)];a.dive={elapsed:0,targetX:s.ship,fired:false};s.diveDelay=7+Math.random()*5;events.push({type:"dive"});
      }
    }
    for(const a of s.aliens)if(a.dive){
      a.dive.elapsed=Math.min(4,a.dive.elapsed+STEP);
      const position=alienPosition(a);
      if(!a.dive.fired&&a.dive.elapsed>=1.75&&position.y>=420){
        a.dive.fired=true;s.bullets.push({x:position.x+a.w/2-2,y:position.y+a.h,w:4,h:11,vx:clamp((s.ship-position.x-a.w/2)*3,-150,150),vy:190});events.push({type:"dive-fire"});
      }
      if(a.dive.elapsed>=4){delete a.dive;events.push({type:"return"});}
    }
    s.ufoDelay-=STEP;
    if(!s.ufo&&s.ufoDelay<=0){const fromLeft=Math.random()<.5;s.ufo={x:fromLeft?-45:W+5,y:20,vx:fromLeft?110:-110};}
    if(s.ufo){s.ufo.x+=s.ufo.vx*STEP;if(s.ufo.x>W+50||s.ufo.x< -60){s.ufo=null;s.ufoDelay=15+Math.random()*10;}}
    if(s.aliens.some(a=>a.y+a.h>=530)){s.lives=0;s.phase="lost";events.push({type:"life"});return events;}
    if(s.enemyDelay<=0&&s.aliens.length){
      const a=s.aliens[Math.floor(Math.random()*s.aliens.length)];
      const position=alienPosition(a);s.bullets.push({x:position.x+a.w/2-2,y:position.y+a.h,w:4,h:11,vy:130+Math.min(80,s.level*5)});
      s.enemyDelay=Math.max(.35,1.1-s.level*.04);
    }
    for(const b of s.bullets){b.x+=(b.vx||0)*STEP;b.y+=b.vy*STEP;}
    for(const b of s.bullets){
      const shield=s.shields.findIndex(c=>overlap(b,{x:c.x,y:c.y,w:10,h:8}));
      if(shield>=0){const cell=s.shields[shield];cell.hp--;if(!cell.hp)s.shields.splice(shield,1);b.y=b.vy<0?-100:H+100;events.push({type:"shield"});continue;}
      if(b.vy<0){
        if(s.ufo&&overlap(b,{x:s.ufo.x,y:s.ufo.y,w:42,h:18})){events.push({type:"destroy",x:s.ufo.x+21,y:s.ufo.y+9,color:1});s.ufo=null;s.ufoDelay=15+Math.random()*10;s.score+=200;b.y=-100;continue;}
        const index=s.aliens.findIndex(a=>overlap({...a,...alienPosition(a)},b));
        if(index>=0){const a=s.aliens[index],position=alienPosition(a);s.aliens.splice(index,1);b.y=-100;s.score+=20;events.push({type:"destroy",x:position.x+a.w/2,y:position.y+a.h/2,color:a.color});}
      }else if(overlap(b,{x:s.ship-24,y:540,w:48,h:18})){b.y=H+100;lostLife(s,events);break;}
    }
    s.bullets=s.bullets.filter(b=>b.y>-20&&b.y<H+20);
    if(!s.aliens.length){s.level++;s.aliens=aliens();s.bullets=[];s.direction=1;s.phase="ready";s.enemyDelay=1;s.ufo=null;s.ufoDelay=12;s.shields=shields();s.diveDelay=5;events.push({type:"level"});}
  }
  return events;
}

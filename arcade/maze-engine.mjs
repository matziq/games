export const COLS=21,ROWS=23,STEP=1/120;
const BASE=[
  "#####################",
  "#.........#.........#",
  "#.###.###.#.###.###.#",
  "#o#.....#...#.....#o#",
  "#.#.###.#####.###.#.#",
  "#...#...#...#...#...#",
  "###.#.#.#.#.#.#.#.###",
  "#...#.#...#...#.#...#",
  "#.###.###...###.###.#",
  "#.....#...=...#.....#",
  "#####.#.#HHH#.#.#####",
  "......#.#HHH#.#......",
  "#####.#.#####.#.#####",
  "#.....#.......#.....#",
  "#.###.#.#####.#.###.#",
  "#o..#...#...#...#..o#",
  "###.###.#.#.#.###.###",
  "#...#...#.#.#...#...#",
  "#.###.###.#.###.###.#",
  "#.........#.........#",
  "#.#######...#######.#",
  "#...................#",
  "#####################"
];
const dirs={up:[0,-1],left:[-1,0],down:[0,1],right:[1,0]};
const opposite={up:"down",down:"up",left:"right",right:"left"};
const starts=[[9,10],[10,10],[11,10],[10,11]],corners=[[19,1],[1,1],[19,21],[1,21]];
const key=(x,y)=>`${x},${y}`;
export function mazeLayout(level){
  const rows=BASE.map(row=>row.split(""));
  if(level%2===0)for(const [x,y] of [[4,3],[16,3],[4,15],[16,15]])rows[y][x]=".";
  return rows.map(row=>row.join(""));
}
function positions(s){
  s.player={x:10,y:21,dir:"left",next:"left",progress:0};
  s.ghosts=starts.map(([x,y],i)=>({x,y,dir:"up",progress:0,mode:"house",release:i*2}));
  s.invulnerable=2;s.fear=0;s.combo=0;
}
function freshLevel(s){
  s.grid=mazeLayout(s.level);s.pellets=[];s.power=[];
  for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++){
    const tile=s.grid[y][x];if(tile==="."&&(x!==10||y!==21))s.pellets.push(key(x,y));if(tile==="o")s.power.push(key(x,y));
  }
  s.total=s.pellets.length+s.power.length;s.eaten=0;s.fruit=0;s.fruitSpawned=false;s.clock=0;positions(s);
}
export function newMazeGame(){const s={version:2,phase:"ready",score:0,lives:3,level:1};freshLevel(s);return s;}
function tile(s,x,y){return s.grid[y]?.[x]??"#";}
function destination(x,y,dir){
  const [dx,dy]=dirs[dir];let nx=x+dx,ny=y+dy;
  if(y===11&&nx<0)nx=COLS-1;if(y===11&&nx>=COLS)nx=0;
  return [nx,ny];
}
function canMove(s,actor,dir){
  const [nx,ny]=destination(actor.x,actor.y,dir),t=tile(s,nx,ny);
  return t==="."||t==="o"||(actor.mode==="house"&&(t==="H"||t==="="));
}
export function turn(s,dir){
  if(s.phase!=="running"||!dirs[dir])return;
  const p=s.player;
  if(p.progress>0&&dir===opposite[p.dir]){
    [p.x,p.y]=destination(p.x,p.y,p.dir);p.progress=1-p.progress;p.dir=dir;
  }
  p.next=dir;
}
function validActor(s,a,player){
  return a&&Number.isInteger(a.x)&&Number.isInteger(a.y)&&a.x>=0&&a.x<COLS&&a.y>=0&&a.y<ROWS&&dirs[a.dir]&&Number.isFinite(a.progress)&&a.progress>=0&&a.progress<1&&tile(s,a.x,a.y)!=="#"&&(!player||dirs[a.next]);
}
export function restoreMaze(raw){
  if(!raw||typeof raw!=="object")throw new Error("Invalid maze save");
  if(raw.version===1){
    if(!Number.isSafeInteger(raw.score)||raw.score<0||!Number.isInteger(raw.lives)||raw.lives<0||raw.lives>3||!Number.isInteger(raw.level)||raw.level<1||raw.level>10000||!["ready","running","paused","lost"].includes(raw.phase))throw new Error("Invalid maze save");
    const s=newMazeGame();s.score=raw.score;s.lives=raw.lives;s.level=raw.level;freshLevel(s);s.phase=raw.phase==="lost"?"lost":raw.phase==="ready"?"ready":"paused";s.migrated=true;return s;
  }
  const s=structuredClone(raw);
  const positionsValid=Array.isArray(s.grid)&&s.grid.length===ROWS&&s.grid.every((r,i)=>r===mazeLayout(s.level)[i]);
  const listValid=list=>Array.isArray(list)&&list.length<=COLS*ROWS&&list.every(p=>typeof p==="string"&&/^\d{1,2},\d{1,2}$/.test(p)&&[".","o"].includes(tile(s,...p.split(",").map(Number))));
  if(s.version!==2||!["ready","running","paused","lost"].includes(s.phase)||!Number.isSafeInteger(s.score)||s.score<0||!Number.isInteger(s.lives)||s.lives<0||s.lives>3||!Number.isInteger(s.level)||s.level<1||s.level>10000||!positionsValid||!validActor(s,s.player,true)||!Array.isArray(s.ghosts)||s.ghosts.length!==4||!s.ghosts.every(g=>validActor(s,g,false)&&["house","active"].includes(g.mode)&&Number.isFinite(g.release)&&g.release>=0)||!listValid(s.pellets)||!listValid(s.power)||![s.total,s.eaten,s.combo].every(n=>Number.isSafeInteger(n)&&n>=0)||![s.clock,s.fear,s.invulnerable,s.fruit].every(n=>Number.isFinite(n)&&n>=0)||typeof s.fruitSpawned!=="boolean")throw new Error("Invalid maze save");
  if(s.phase==="running")s.phase="paused";return s;
}
function visit(s,events){
  const place=key(s.player.x,s.player.y),p=s.pellets.indexOf(place),q=s.power.indexOf(place);
  if(p>=0){s.pellets.splice(p,1);s.eaten++;s.score+=10;events.push("pellet");}
  if(q>=0){s.power.splice(q,1);s.eaten++;s.score+=50;s.fear=7;s.combo=0;events.push("power");}
  if(s.fruit>0&&s.player.x===10&&s.player.y===13){s.fruit=0;s.score+=100*s.level;events.push("fruit");}
  if(!s.fruitSpawned&&s.eaten>=Math.ceil(s.total/3)){s.fruitSpawned=true;s.fruit=10;events.push("fruit-appears");}
}
function playerStep(s,distance,events){
  const p=s.player;
  while(distance>0){
    if(p.progress===0){if(canMove(s,p,p.next))p.dir=p.next;if(!canMove(s,p,p.dir))return;}
    const amount=Math.min(distance,1-p.progress);p.progress+=amount;distance-=amount;
    if(p.progress>=1-1e-9){[p.x,p.y]=destination(p.x,p.y,p.dir);p.progress=0;visit(s,events);}
  }
}
function houseDirection(s,g){
  const queue=[[g.x,g.y,null]],seen=new Set([key(g.x,g.y)]);
  for(let i=0;i<queue.length;i++){
    const [x,y,first]=queue[i];if(x===10&&y===8)return first;
    for(const dir of Object.keys(dirs)){const actor={x,y,mode:"house"};if(!canMove(s,actor,dir))continue;const [nx,ny]=destination(x,y,dir),k=key(nx,ny);if(!seen.has(k)){seen.add(k);queue.push([nx,ny,first||dir]);}}
  }
  return "up";
}
function ghostDirection(s,g,index,random){
  if(g.mode==="house")return houseDirection(s,g);
  let choices=Object.keys(dirs).filter(dir=>canMove(s,g,dir));
  if(choices.length>1)choices=choices.filter(dir=>dir!==opposite[g.dir]);
  if(!choices.length)return opposite[g.dir];
  if(s.fear>0)return choices[Math.floor(random()*choices.length)];
  const p=s.player,[dx,dy]=dirs[p.dir],scatter=(s.clock%27)<7;
  let target=corners[index];
  if(!scatter){
    if(index===0)target=[p.x,p.y];
    if(index===1)target=[p.x+dx*4,p.y+dy*4];
    if(index===2)target=[p.x+dx*2+(p.x-s.ghosts[0].x),p.y+dy*2+(p.y-s.ghosts[0].y)];
    if(index===3)target=Math.abs(g.x-p.x)+Math.abs(g.y-p.y)>6?[p.x,p.y]:corners[3];
  }
  choices.sort((a,b)=>{const [ax,ay]=destination(g.x,g.y,a),[bx,by]=destination(g.x,g.y,b);return (ax-target[0])**2+(ay-target[1])**2-((bx-target[0])**2+(by-target[1])**2);});
  return choices[0];
}
function ghostStep(s,g,index,distance,random){
  if(g.release>0)return;
  while(distance>0){
    if(g.progress===0){if(g.mode==="house"&&g.x===10&&g.y===8)g.mode="active";g.dir=ghostDirection(s,g,index,random);if(!canMove(s,g,g.dir))return;}
    const amount=Math.min(distance,1-g.progress);g.progress+=amount;distance-=amount;
    if(g.progress>=1-1e-9){[g.x,g.y]=destination(g.x,g.y,g.dir);g.progress=0;}
  }
}
export function actorPosition(a){const [dx,dy]=dirs[a.dir];return {x:a.x+dx*a.progress,y:a.y+dy*a.progress};}
function collisions(s,events){
  if(s.invulnerable>0)return;
  const p=actorPosition(s.player);
  for(let i=0;i<s.ghosts.length;i++){
    const g=s.ghosts[i];if(g.mode!=="active")continue;const pos=actorPosition(g);
    const dx=Math.abs(p.x-pos.x),wrapped=Math.min(dx,Math.abs(dx-COLS));
    if(Math.hypot(wrapped,p.y-pos.y)>.65)continue;
    if(s.fear>0){s.score+=200*2**Math.min(s.combo++,3);[g.x,g.y]=starts[i];g.progress=0;g.dir="up";g.mode="house";g.release=2;events.push("ghost");}
    else{s.lives--;events.push("life");if(s.lives<=0)s.phase="lost";else{positions(s);s.phase="ready";}return;}
  }
}
export function advanceMaze(s,dt=STEP,random=Math.random){
  const events=[];if(s.phase!=="running")return events;
  s.clock+=dt;s.fear=Math.max(0,s.fear-dt);s.invulnerable=Math.max(0,s.invulnerable-dt);s.fruit=Math.max(0,s.fruit-dt);
  playerStep(s,5.3*dt,events);
  for(let i=0;i<s.ghosts.length;i++){const g=s.ghosts[i];g.release=Math.max(0,g.release-dt);ghostStep(s,g,i,(s.fear>0?3.5:Math.min(5.2,4.35+s.level*.08))*dt,random);}
  collisions(s,events);
  if(s.phase==="running"&&!s.pellets.length&&!s.power.length){s.level++;freshLevel(s);s.phase="ready";events.push("level");}
  return events;
}

export const SIZE=15;
const dirs={up:[0,-1],down:[0,1],left:[-1,0],right:[1,0]};
const opposite={up:"down",down:"up",left:"right",right:"left"};
const starts=[[13,13],[13,1],[1,13]];
const key=(x,y)=>`${x},${y}`;
function layout(level){
  let seed=(level*2654435761)>>>0;
  const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/4294967296;};
  const grid=Array.from({length:SIZE},()=>Array(SIZE).fill("#"));
  const stack=[[1,1]];grid[1][1]=" ";
  while(stack.length){
    const [x,y]=stack[stack.length-1],choices=Object.values(dirs).map(([dx,dy])=>[x+dx*2,y+dy*2,dx,dy]).filter(([nx,ny])=>nx>0&&ny>0&&nx<SIZE-1&&ny<SIZE-1&&grid[ny][nx]==="#");
    if(!choices.length){stack.pop();continue;}
    const [nx,ny,dx,dy]=choices[Math.floor(random()*choices.length)];grid[y+dy][x+dx]=" ";grid[ny][nx]=" ";stack.push([nx,ny]);
  }
  for(let y=1;y<SIZE-1;y++)for(let x=1;x<SIZE-1;x++){
    if(grid[y][x]==="#"&&((grid[y][x-1]===" "&&grid[y][x+1]===" ")||(grid[y-1][x]===" "&&grid[y+1][x]===" "))&&random()<.13)grid[y][x]=" ";
  }
  return grid.map(row=>row.join(""));
}
function freshLevel(s){
  s.grid=layout(s.level);s.pellets=[];s.power=[];
  for(let y=1;y<SIZE-1;y++)for(let x=1;x<SIZE-1;x++)if(s.grid[y][x]===" "&&(x!==1||y!==1))s.pellets.push(key(x,y));
  for(const [x,y] of [[13,13],[13,1],[1,13],[7,7]]){const k=key(x,y);s.pellets=s.pellets.filter(p=>p!==k);s.power.push(k);}
  resetPositions(s);s.steps=0;s.scared=0;s.invulnerable=12;
}
function resetPositions(s){s.player={x:1,y:1,dir:"right",next:"right"};s.ghosts=starts.map(([x,y],i)=>({x,y,dir:["left","down","up"][i]}));}
export function newMazeGame(){const s={version:1,phase:"ready",score:0,lives:3,level:1};freshLevel(s);return s;}
const inside=(s,x,y)=>y>=0&&y<SIZE&&x>=0&&x<SIZE&&s.grid[y][x]===" ";
const move=(s,actor,dir)=>{const [dx,dy]=dirs[dir];if(!inside(s,actor.x+dx,actor.y+dy))return false;actor.x+=dx;actor.y+=dy;actor.dir=dir;return true;};
export function turn(s,dir){if(s.phase==="running"&&dirs[dir])s.player.next=dir;}
export function restoreMaze(raw){
  const s=structuredClone(raw);
  const validPoint=p=>p&&Number.isInteger(p.x)&&Number.isInteger(p.y)&&p.x>=0&&p.x<SIZE&&p.y>=0&&p.y<SIZE&&dirs[p.dir];
  if(!s||s.version!==1||!["ready","running","paused","lost"].includes(s.phase)||!Number.isSafeInteger(s.score)||s.score<0||!Number.isInteger(s.lives)||s.lives<0||s.lives>3||!Number.isInteger(s.level)||s.level<1||s.level>10000||!Array.isArray(s.grid)||s.grid.length!==SIZE||s.grid.some(r=>typeof r!=="string"||r.length!==SIZE||/[^# ]/.test(r))||!validPoint(s.player)||!dirs[s.player.next]||!Array.isArray(s.ghosts)||s.ghosts.length!==3||!s.ghosts.every(validPoint)||!Array.isArray(s.pellets)||!Array.isArray(s.power)||s.pellets.length>225||s.power.length>4||![...s.pellets,...s.power].every(p=>typeof p==="string"&&/^\d{1,2},\d{1,2}$/.test(p)&&inside(s,...p.split(",").map(Number)))||!Number.isInteger(s.steps)||s.steps<0||!Number.isInteger(s.scared)||s.scared<0||!Number.isInteger(s.invulnerable)||s.invulnerable<0||!inside(s,s.player.x,s.player.y)||!s.ghosts.every(g=>inside(s,g.x,g.y)))throw new Error("Invalid maze save");
  if(s.phase==="running")s.phase="paused";return s;
}
function collision(s,events,oldPlayer,oldGhosts){
  for(let i=0;i<s.ghosts.length;i++){
    const g=s.ghosts[i],old=oldGhosts[i];
    if(!((g.x===s.player.x&&g.y===s.player.y)||(g.x===oldPlayer.x&&g.y===oldPlayer.y&&old.x===s.player.x&&old.y===s.player.y)))continue;
    if(s.scared){s.score+=100;[g.x,g.y]=starts.reduce((best,p)=>Math.abs(p[0]-s.player.x)+Math.abs(p[1]-s.player.y)>Math.abs(best[0]-s.player.x)+Math.abs(best[1]-s.player.y)?p:best,starts[0]);events.push("ghost");}
    else if(!s.invulnerable){
      s.lives--;events.push("life");
      if(s.lives<=0)s.phase="lost";else{resetPositions(s);s.scared=0;s.invulnerable=12;s.phase="ready";}
      return true;
    }
  }
  return false;
}
export function advanceMaze(s,random=Math.random){
  const events=[];if(s.phase!=="running")return events;
  const oldPlayer={...s.player},oldGhosts=s.ghosts.map(g=>({...g}));
  if(!move(s,s.player,s.player.next))move(s,s.player,s.player.dir);
  const place=key(s.player.x,s.player.y),p=s.pellets.indexOf(place),power=s.power.indexOf(place);
  if(p>=0){s.pellets.splice(p,1);s.score+=10;events.push("pellet");}
  if(power>=0){s.power.splice(power,1);s.score+=50;s.scared=48;events.push("power");}
  if(collision(s,events,oldPlayer,oldGhosts))return events;
  s.steps++;
  if(s.steps%4!==0){
    for(const g of s.ghosts){
      let candidates=Object.keys(dirs).filter(d=>{const [dx,dy]=dirs[d];return inside(s,g.x+dx,g.y+dy);});
      if(candidates.length>1)candidates=candidates.filter(d=>d!==opposite[g.dir]);
      candidates.sort((a,b)=>{
        const [ax,ay]=dirs[a],[bx,by]=dirs[b],dist=d=>Math.abs(d[0]-s.player.x)+Math.abs(d[1]-s.player.y);
        const delta=dist([g.x+ax,g.y+ay])-dist([g.x+bx,g.y+by]);return s.scared?-delta:delta;
      });
      move(s,g,random()<.72?candidates[0]:candidates[Math.floor(random()*candidates.length)]);
    }
    if(collision(s,events,oldPlayer,oldGhosts))return events;
  }
  if(s.scared>0)s.scared--;if(s.invulnerable>0)s.invulnerable--;
  if(!s.pellets.length&&!s.power.length){s.level++;freshLevel(s);s.phase="ready";events.push("level");}
  return events;
}

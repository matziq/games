import {COLS,ROWS,STEP,newMazeGame,restoreMaze,turn,advanceMaze,actorPosition} from "./maze-engine.mjs";
const $=id=>document.getElementById(id),canvas=$("canvas"),ctx=canvas.getContext("2d"),key="road-arcade.maze.v1";
const reduce=matchMedia("(prefers-reduced-motion: reduce)");
let state=newMazeGame(),best=0,muted=false,audio,audioFailed=false,last=0,acc=0,saveTicks=0,lastChomp=0;
const warning=(id,text)=>{$(id).textContent=text;$(id).hidden=false;};
try{
  const raw=localStorage.getItem(key);
  if(raw!==null){const saved=JSON.parse(raw),restored=restoreMaze(saved.game);if(!Number.isSafeInteger(saved.best)||saved.best<0||typeof saved.muted!=="boolean")throw new Error("Invalid options");state=restored;best=saved.best;muted=saved.muted;
    if(state.migrated){warning("migration","The maze has been redesigned. Your score, lives, and level were kept, but the current maze has restarted.");delete state.migrated;}
  }
}catch{warning("warning","Saved progress could not be loaded. Browser storage may be unavailable or the save may be invalid.");}
function save(){best=Math.max(best,state.score);try{localStorage.setItem(key,JSON.stringify({game:state,best,muted}));}catch{warning("warning","Progress could not be saved on this browser. It may be lost when you leave.");}}
async function activateAudio(){if(muted||audioFailed)return;try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw new Error("Audio unavailable");if(!audio)audio=new Audio();if(audio.state!=="running")await audio.resume();if(audio.state!=="running")throw new Error("Audio blocked");}catch{audioFailed=true;warning("audio-warning","Sound is unavailable or blocked by this browser. You can still play.");}}
function sound(type){
  if(muted||!audio||audio.state!=="running")return;
  const now=audio.currentTime;if(type==="pellet"&&now-lastChomp<.075)return;if(type==="pellet")lastChomp=now;
  const [a,b,d]=type==="power"?[260,850,.18]:type==="ghost"?[740,1300,.16]:type==="fruit"?[500,1050,.2]:type==="life"?[500,70,.4]:type==="level"?[400,1200,.35]:[310,190,.045];
  const osc=audio.createOscillator(),gain=audio.createGain();osc.type=type==="life"?"sawtooth":"square";osc.frequency.setValueAtTime(a,now);osc.frequency.exponentialRampToValueAtTime(b,now+d);gain.gain.setValueAtTime(type==="pellet"?.012:.03,now);gain.gain.exponentialRampToValueAtTime(.0001,now+d);osc.connect(gain);gain.connect(audio.destination);osc.start(now);osc.stop(now+d+.01);
}
function display(){
  $("score").textContent=state.score.toLocaleString("en-US");$("best").textContent=Math.max(best,state.score).toLocaleString("en-US");$("lives").textContent=String(state.lives);$("level").textContent=String(state.level);
  $("start").disabled=state.phase==="running"||state.phase==="lost";$("start").textContent=state.phase==="paused"?"Resume":state.phase==="ready"&&state.score?"Continue":"Start";
  $("pause").disabled=state.phase!=="running";$("mute").textContent=muted?"Sound off":"Sound on";$("mute").setAttribute("aria-pressed",String(muted));
  const message={ready:state.score?"READY!":"READY TO PLAY?",paused:"PAUSED",lost:"GAME OVER",running:""};
  $("overlay").hidden=state.phase==="running";$("message").textContent=message[state.phase];
  const status=state.phase==="running"?(state.fear>0?"Power up! Chase the sentries.":"Collect every dot. Watch the sentries!"):{ready:"Press Start or Continue to play.",paused:"Paused. Progress is saved on this device.",lost:"Game over. Choose New game to try again."}[state.phase];
  if($("status").textContent!==status)$("status").textContent=status;
}
function start(){if(!["ready","paused"].includes(state.phase))return;state.phase="running";last=0;acc=0;activateAudio();save();display();canvas.focus({preventScroll:true});}
function pause(){if(state.phase!=="running")return;state.phase="paused";last=0;acc=0;save();display();}
$("start").addEventListener("click",start);$("pause").addEventListener("click",pause);
$("restart").addEventListener("click",()=>{if((state.score||state.phase==="running"||state.phase==="paused")&&!confirm("Start a new game? Current progress will be lost."))return;state=newMazeGame();save();display();});
$("mute").addEventListener("click",()=>{muted=!muted;if(!muted)activateAudio();save();display();});
for(const button of document.querySelectorAll("[data-dir]"))button.addEventListener("click",()=>turn(state,button.dataset.dir));
window.addEventListener("keydown",event=>{
  if(event.target.closest("button,a,input,select,textarea"))return;
  const map={ArrowUp:"up",KeyW:"up",ArrowDown:"down",KeyS:"down",ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right"};
  if(map[event.code]){event.preventDefault();turn(state,map[event.code]);}
  if(event.code==="KeyP"&&!event.repeat){event.preventDefault();if(state.phase==="running")pause();else if(state.phase==="paused")start();}
});
let touch;
canvas.addEventListener("pointerdown",event=>{if(state.phase!=="running")return;touch={x:event.clientX,y:event.clientY,id:event.pointerId};canvas.setPointerCapture(event.pointerId);});
canvas.addEventListener("pointerup",event=>{if(!touch||touch.id!==event.pointerId)return;const x=event.clientX-touch.x,y=event.clientY-touch.y;touch=null;if(Math.max(Math.abs(x),Math.abs(y))<12)return;turn(state,Math.abs(x)>Math.abs(y)?(x>0?"right":"left"):(y>0?"down":"up"));});
canvas.addEventListener("pointercancel",()=>{touch=null;});
document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();});window.addEventListener("pagehide",()=>{if(state.phase==="running")state.phase="paused";save();});
function shapeActor(actor,paint){
  const pos=actorPosition(actor);
  for(const offset of [0,-COLS,COLS]){const x=pos.x+offset+.5;if(x<-.5||x>COLS+.5)continue;ctx.save();ctx.translate(x,pos.y+.5);paint();ctx.restore();}
}
function draw(){
  const rect=canvas.getBoundingClientRect(),dpr=devicePixelRatio||1,w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}ctx.setTransform(w/COLS,0,0,h/ROWS,0,0);
  ctx.fillStyle="#05050f";ctx.fillRect(0,0,COLS,ROWS);
  const wall=state.level%2?"#365eff":"#df4da7";
  for(let y=0;y<ROWS;y++)for(let x=0;x<COLS;x++)if(state.grid[y][x]==="#"){
    ctx.fillStyle="#10103a";ctx.fillRect(x,y,1,1);ctx.strokeStyle=wall;ctx.lineWidth=.085;ctx.beginPath();
    const open=(xx,yy)=>state.grid[yy]?.[xx]&&state.grid[yy][xx]!=="#";
    if(open(x,y-1)){ctx.moveTo(x,y+.06);ctx.lineTo(x+1,y+.06);}
    if(open(x,y+1)){ctx.moveTo(x,y+.94);ctx.lineTo(x+1,y+.94);}
    if(open(x-1,y)){ctx.moveTo(x+.06,y);ctx.lineTo(x+.06,y+1);}
    if(open(x+1,y)){ctx.moveTo(x+.94,y);ctx.lineTo(x+.94,y+1);}ctx.stroke();
  }
  ctx.fillStyle="#f8aadd";ctx.fillRect(10,9.43,1,.14);
  ctx.fillStyle="#ffe7bd";
  for(const point of state.pellets){const [x,y]=point.split(",").map(Number);ctx.beginPath();ctx.arc(x+.5,y+.5,.09,0,Math.PI*2);ctx.fill();}
  const pulse=reduce.matches?.23:.2+.06*(1+Math.sin(state.clock*5))/2;
  for(const point of state.power){const [x,y]=point.split(",").map(Number);ctx.beginPath();ctx.arc(x+.5,y+.5,pulse,0,Math.PI*2);ctx.fill();}
  if(state.fruit>0){ctx.fillStyle="#ff547d";ctx.beginPath();ctx.arc(10.35,13.55,.18,0,Math.PI*2);ctx.arc(10.65,13.55,.18,0,Math.PI*2);ctx.fill();ctx.strokeStyle="#81efaa";ctx.lineWidth=.09;ctx.beginPath();ctx.moveTo(10.35,13.4);ctx.lineTo(10.54,13.15);ctx.lineTo(10.65,13.4);ctx.stroke();}
  if(!(state.invulnerable>0&&Math.floor(state.invulnerable*6)%2===0)){
    shapeActor(state.player,()=>{const angle={right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2}[state.player.dir],mouth=reduce.matches?.2:.12+.22*Math.abs(Math.sin(state.clock*14));ctx.rotate(angle);ctx.fillStyle="#62ebc9";ctx.beginPath();ctx.moveTo(0,0);ctx.arc(0,0,.4,mouth,Math.PI*2-mouth);ctx.closePath();ctx.fill();ctx.fillStyle="#d96df5";ctx.fillRect(-.3,-.08,.12,.16);ctx.fillStyle="#172348";ctx.beginPath();ctx.arc(.03,-.21,.055,0,Math.PI*2);ctx.fill();});
  }
  for(const [i,g] of state.ghosts.entries())shapeActor(g,()=>{
    ctx.fillStyle=state.fear>0&&g.mode==="active"?(state.fear<2&&Math.floor(state.fear*6)%2?"#f5f2ff":"#395df6"):["#ff5e76","#ce8eff","#8dce65","#ffb65b"][i];
    ctx.beginPath();ctx.moveTo(-.4,.32);ctx.lineTo(-.36,-.19);ctx.lineTo(-.2,-.37);ctx.lineTo(.2,-.37);ctx.lineTo(.36,-.19);ctx.lineTo(.4,.32);ctx.lineTo(.17,.22);ctx.lineTo(0,.34);ctx.lineTo(-.17,.22);ctx.closePath();ctx.fill();
    ctx.fillStyle="#fff";ctx.beginPath();ctx.ellipse(-.15,-.08,.12,.15,0,0,Math.PI*2);ctx.ellipse(.15,-.08,.12,.15,0,0,Math.PI*2);ctx.fill();
    ctx.fillStyle="#112454";ctx.beginPath();ctx.arc(-.12,-.06,.055,0,Math.PI*2);ctx.arc(.18,-.06,.055,0,Math.PI*2);ctx.fill();
  });
}
function loop(time){
  if(!last)last=time;const dt=Math.min(.1,(time-last)/1000);last=time;
  if(state.phase==="running"){acc+=dt;while(acc>=STEP&&state.phase==="running"){
    const events=advanceMaze(state);for(const event of events)if(event!=="fruit-appears")sound(event);if(events.length)display();acc-=STEP;saveTicks++;
    if(events.some(e=>e!=="pellet")||saveTicks>=120){saveTicks=0;save();display();}
  }}
  draw();requestAnimationFrame(loop);
}
display();requestAnimationFrame(loop);

import {SIZE,newMazeGame,restoreMaze,turn,advanceMaze} from "./maze-engine.mjs";
const $=id=>document.getElementById(id),canvas=$("canvas"),ctx=canvas.getContext("2d"),key="road-arcade.maze.v1";
let state=newMazeGame(),best=0,muted=false,audio,audioFailed=false,last=0,acc=0,saveTicks=0;
const warning=(id,text)=>{$(id).textContent=text;$(id).hidden=false;};
try{const raw=localStorage.getItem(key);if(raw!==null){const saved=JSON.parse(raw),restored=restoreMaze(saved.game);if(!Number.isSafeInteger(saved.best)||saved.best<0||typeof saved.muted!=="boolean")throw new Error("Invalid options");state=restored;best=saved.best;muted=saved.muted;}}
catch{warning("warning","Saved progress could not be loaded. Browser storage may be unavailable or the save may be invalid.");}
function save(){best=Math.max(best,state.score);try{localStorage.setItem(key,JSON.stringify({game:state,best,muted}));}catch{warning("warning","Progress could not be saved on this browser. It may be lost when you leave.");}}
async function activateAudio(){if(muted||audioFailed)return;try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw new Error("Audio unavailable");if(!audio)audio=new Audio();if(audio.state!=="running")await audio.resume();if(audio.state!=="running")throw new Error("Audio blocked");}catch{audioFailed=true;warning("audio-warning","Sound is unavailable or blocked by this browser. You can still play.");}}
function sound(type){if(muted||!audio||audio.state!=="running")return;const osc=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime;
  const [a,b,d]=type==="power"?[260,880,.18]:type==="ghost"?[700,1200,.12]:type==="life"?[330,70,.3]:type==="level"?[440,1100,.25]:[650,800,.045];
  osc.type="square";osc.frequency.setValueAtTime(a,now);osc.frequency.exponentialRampToValueAtTime(b,now+d);gain.gain.setValueAtTime(.025,now);gain.gain.exponentialRampToValueAtTime(.0001,now+d);osc.connect(gain);gain.connect(audio.destination);osc.start(now);osc.stop(now+d+.01);}
function display(){
  $("score").textContent=`Score ${state.score.toLocaleString("en-US")}`;$("best").textContent=`Best ${Math.max(best,state.score).toLocaleString("en-US")}`;$("lives").textContent=`Lives ${state.lives}`;$("level").textContent=`Maze ${state.level}`;
  $("start").disabled=state.phase==="running"||state.phase==="lost";$("start").textContent=state.phase==="paused"?"Resume":state.phase==="ready"&&state.score?"Continue":"Start";$("pause").disabled=state.phase!=="running";$("mute").textContent=muted?"Unmute":"Mute";$("mute").setAttribute("aria-pressed",String(muted));
  const message={ready:state.score?"Ready! Press Continue.":"Press Start to play.",paused:"Paused. Your progress is saved.",lost:"Game over! Choose New game to play again.",running:""};
  $("overlay").hidden=state.phase==="running";$("message").textContent=message[state.phase];$("status").textContent=state.phase==="running"?(state.scared?"Charged! Catch the sentries.":"Collect every spark.") : message[state.phase];
}
function start(){if(!["ready","paused"].includes(state.phase))return;state.phase="running";last=0;acc=0;activateAudio();save();display();canvas.focus({preventScroll:true});}
function pause(){if(state.phase!=="running")return;state.phase="paused";last=0;acc=0;save();display();}
$("start").addEventListener("click",start);$("pause").addEventListener("click",pause);
$("restart").addEventListener("click",()=>{if((state.score||state.phase==="running"||state.phase==="paused")&&!confirm("Start a new game? Current progress will be lost."))return;state=newMazeGame();save();display();});
$("mute").addEventListener("click",()=>{muted=!muted;if(!muted)activateAudio();save();display();});
for(const button of document.querySelectorAll("[data-dir]"))button.addEventListener("click",()=>{turn(state,button.dataset.dir);});
window.addEventListener("keydown",event=>{if(event.target.closest("button,a,input,select,textarea"))return;const map={ArrowUp:"up",KeyW:"up",ArrowDown:"down",KeyS:"down",ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right"};if(map[event.code]){event.preventDefault();turn(state,map[event.code]);}if(event.code==="KeyP"&&!event.repeat){event.preventDefault();if(state.phase==="running")pause();else if(state.phase==="paused")start();}});
let touch;
canvas.addEventListener("pointerdown",event=>{if(state.phase!=="running")return;touch={x:event.clientX,y:event.clientY,id:event.pointerId};canvas.setPointerCapture(event.pointerId);});
canvas.addEventListener("pointerup",event=>{if(!touch||touch.id!==event.pointerId)return;const x=event.clientX-touch.x,y=event.clientY-touch.y;touch=null;if(Math.max(Math.abs(x),Math.abs(y))<12)return;turn(state,Math.abs(x)>Math.abs(y)?(x>0?"right":"left"):(y>0?"down":"up"));});
canvas.addEventListener("pointercancel",()=>{touch=null;});
document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();});window.addEventListener("pagehide",()=>{if(state.phase==="running")state.phase="paused";save();});
function draw(){
  const rect=canvas.getBoundingClientRect(),dpr=devicePixelRatio||1,w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}ctx.setTransform(w/SIZE,0,0,h/SIZE,0,0);ctx.fillStyle="#071426";ctx.fillRect(0,0,SIZE,SIZE);
  for(let y=0;y<SIZE;y++)for(let x=0;x<SIZE;x++)if(state.grid[y][x]==="#"){ctx.fillStyle="#235997";ctx.fillRect(x+.04,y+.04,.92,.92);ctx.fillStyle="#3981b5";ctx.fillRect(x+.13,y+.13,.74,.1);}
  ctx.fillStyle="#fff1ab";for(const p of state.pellets){const [x,y]=p.split(",").map(Number);ctx.beginPath();ctx.arc(x+.5,y+.5,.09,0,Math.PI*2);ctx.fill();}
  ctx.fillStyle="#ff83c2";for(const p of state.power){const [x,y]=p.split(",").map(Number);ctx.beginPath();ctx.arc(x+.5,y+.5,.25,0,Math.PI*2);ctx.fill();}
  const player=state.player;ctx.save();ctx.translate(player.x+.5,player.y+.5);ctx.rotate({right:0,down:Math.PI/2,left:Math.PI,up:-Math.PI/2}[player.dir]);ctx.fillStyle=state.invulnerable&&state.steps%2?"#b8f5e6":"#ffe581";ctx.beginPath();ctx.moveTo(.42,0);ctx.lineTo(0,.35);ctx.lineTo(-.36,0);ctx.lineTo(0,-.35);ctx.closePath();ctx.fill();ctx.restore();
  for(const [i,g] of state.ghosts.entries()){ctx.fillStyle=state.scared?"#87dfff":["#ff729f","#c395ff","#ffaf69"][i];ctx.fillRect(g.x+.16,g.y+.18,.68,.64);ctx.fillStyle="#071426";ctx.fillRect(g.x+.27,g.y+.36,.13,.13);ctx.fillRect(g.x+.6,g.y+.36,.13,.13);}
}
function loop(time){
  if(!last)last=time;const dt=Math.min(.1,(time-last)/1000);last=time;
  if(state.phase==="running"){acc+=dt;const step=Math.max(.085,.14-(state.level-1)*.003);
    while(acc>=step&&state.phase==="running"){const events=advanceMaze(state);for(const event of events){if(event!=="pellet"||state.steps%4===0)sound(event);}acc-=step;saveTicks++;if(events.some(e=>e!=="pellet")||saveTicks>=8){saveTicks=0;save();display();}}}
  draw();requestAnimationFrame(loop);
}
display();requestAnimationFrame(loop);

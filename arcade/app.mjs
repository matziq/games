import {W,H,STEP,newGame,restoreGame,move,aim,fire,advance,alienPosition} from "./engine.mjs";
const $=id=>document.getElementById(id),kind=document.body.dataset.game,key=`road-arcade.${kind}.v1`;
const canvas=$("canvas"),ctx=canvas.getContext("2d"),colors=["#ff719d","#ffbf69","#fff07e","#80e8d0","#83b7ff"];
let state=newGame(kind),best=0,muted=false,audio,last=0,acc=0,ticks=0,particles=[],held=new Set(),audioFailed=false;
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
function warning(id,text){$(id).textContent=text;$(id).hidden=false;}
try{
  const raw=localStorage.getItem(key);
  if(raw!==null){const saved=JSON.parse(raw);const restored=restoreGame(saved.game,kind);if(!Number.isSafeInteger(saved.best)||saved.best<0||typeof saved.muted!=="boolean")throw new Error("Invalid saved options");state=restored;best=saved.best;muted=saved.muted;}
}catch{warning("warning","Saved progress could not be loaded. Browser storage may be unavailable or the save may be invalid.");}
function save(){
  best=Math.max(best,state.score);
  try{localStorage.setItem(key,JSON.stringify({game:state,best,muted}));}
  catch{warning("warning","Progress could not be saved on this browser. It may be lost when you leave.");}
}
async function activateAudio(){
  if(muted||audioFailed)return;
  try{const Audio=window.AudioContext||window.webkitAudioContext;if(!Audio)throw new Error("Audio unavailable");if(!audio)audio=new Audio();if(audio.state!=="running")await audio.resume();if(audio.state!=="running")throw new Error("Audio blocked");}
  catch{audioFailed=true;warning("audio-warning","Sound is unavailable or blocked by this browser. You can still play.");}
}
function sound(type){
  if(muted||!audio||audio.state!=="running")return;
  const osc=audio.createOscillator(),gain=audio.createGain(),now=audio.currentTime;
  const [a,b,d]=type==="destroy"?[650,90,.16]:type==="shield"?[280,170,.06]:type==="dive"?[550,180,.2]:type==="dive-fire"?[650,150,.13]:type==="powerup"?[300,900,.2]:type==="fire"?[950,330,.09]:type==="life"?[250,65,.25]:[420,260,.07];
  osc.type=type==="destroy"?"sawtooth":"square";osc.frequency.setValueAtTime(a,now);osc.frequency.exponentialRampToValueAtTime(b,now+d);
  gain.gain.setValueAtTime(.035,now);gain.gain.exponentialRampToValueAtTime(.0001,now+d);
  osc.connect(gain);gain.connect(audio.destination);osc.start(now);osc.stop(now+d+.01);
}
function burst(e){
  const count=reduced.matches?5:28;
  for(let i=0;i<count;i++)particles.push({x:e.x,y:e.y,vx:(Math.random()-.5)*230,vy:-40-Math.random()*210,life:.5+Math.random()*.8,color:colors[e.color%colors.length],size:3+Math.random()*5});
  if(particles.length>240)particles.splice(0,particles.length-240);
}
function display(){
  $("score").textContent=`Score ${state.score.toLocaleString("en-US")}`;$("best").textContent=`Best ${Math.max(best,state.score).toLocaleString("en-US")}`;
  $("lives").textContent=`Lives ${state.lives}`;$("level").textContent=`${kind==="breakout"?"Level":"Wave"} ${state.level}`;
  $("start").disabled=state.phase==="running"||state.phase==="lost";$("start").textContent=state.phase==="paused"?"Resume":state.phase==="ready"&&state.score?"Continue":"Start";
  $("pause").disabled=state.phase!=="running";$("mute").textContent=muted?"Unmute":"Mute";$("mute").setAttribute("aria-pressed",String(muted));
  const msg={ready:state.score?"Ready for the next turn. Press Continue.":"Press Start to play.",paused:"Paused. Your progress is saved.",lost:"Game over! Choose New game to play again.",running:""};
  const stuck=kind==="breakout"&&[state.ball,...state.extraBalls].some(b=>b.stuck);
  const playing=stuck?"Ball caught! Release and press Fire to launch.":kind==="breakout"&&state.flameTime>0?`Flames active: ${Math.ceil(state.flameTime)} seconds.`:kind==="breakout"&&state.laserTime>0?`Lasers active: ${Math.ceil(state.laserTime)} seconds.`:kind==="breakout"&&state.stickyTime>0?`Sticky paddle: ${Math.ceil(state.stickyTime)} seconds.`:"Playing.";
  $("overlay").hidden=state.phase==="running";$("message").textContent=msg[state.phase];$("status").textContent=state.phase==="running"?playing:msg[state.phase];
}
function start(){if(!["ready","paused"].includes(state.phase))return;state.phase="running";last=0;acc=0;activateAudio();save();display();canvas.focus({preventScroll:true});}
function pause(){if(state.phase!=="running")return;state.phase="paused";held.clear();last=0;acc=0;save();display();}
function shot(fresh=false){if(fire(state,fresh)){sound("fire");display();}}
$("start").addEventListener("click",start);$("pause").addEventListener("click",pause);
$("restart").addEventListener("click",()=>{if(state.score||state.phase==="running"||state.phase==="paused"){if(!confirm("Start a new game? Current progress will be lost."))return;}state=newGame(kind);particles=[];held.clear();save();display();});
$("mute").addEventListener("click",()=>{muted=!muted;if(!muted)activateAudio();save();display();});
function holdButton(id,action){
  const el=$(id);if(!el)return;
  el.addEventListener("pointerdown",e=>{e.preventDefault();el.setPointerCapture(e.pointerId);held.add(action);activateAudio();if(action==="fire")shot(true);});
  for(const name of ["pointerup","pointercancel","lostpointercapture"])el.addEventListener(name,()=>held.delete(action));
  el.addEventListener("click",e=>{if(e.detail===0&&action==="fire"){activateAudio();shot(true);}});
}
holdButton("left","left");holdButton("right","right");holdButton("fire","fire");
canvas.addEventListener("pointerdown",e=>{
  if(state.phase!=="running")return;
  canvas.setPointerCapture(e.pointerId);
  aim(state,(e.clientX-canvas.getBoundingClientRect().left)/canvas.getBoundingClientRect().width*W);
  if(e.pointerType==="mouse"&&e.button===0){held.add("mouse-fire");activateAudio();shot(true);}
});
canvas.addEventListener("pointermove",e=>{
  if(e.pointerType==="mouse"&&!(e.buttons&1))held.delete("mouse-fire");
  if(canvas.hasPointerCapture(e.pointerId)&&state.phase==="running")aim(state,(e.clientX-canvas.getBoundingClientRect().left)/canvas.getBoundingClientRect().width*W);
});
for(const name of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(name,e=>{if(e.pointerType==="mouse")held.delete("mouse-fire");});
window.addEventListener("keydown",e=>{
  if(e.target.closest("button,a,input,select,textarea"))return;
  const map={ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right",Space:"fire"};
  if(map[e.code]){e.preventDefault();held.add(map[e.code]);if(e.code==="Space"&&!e.repeat){activateAudio();shot(true);}}
  if(e.code==="KeyP"&&!e.repeat){e.preventDefault();if(state.phase==="running")pause();else if(state.phase==="paused")start();}
});
window.addEventListener("keyup",e=>{const map={ArrowLeft:"left",KeyA:"left",ArrowRight:"right",KeyD:"right",Space:"fire"};if(map[e.code])held.delete(map[e.code]);});
window.addEventListener("blur",()=>held.clear());
document.addEventListener("visibilitychange",()=>{if(document.hidden)pause();});
window.addEventListener("pagehide",()=>{if(state.phase==="running")state.phase="paused";save();});
function draw(){
  const rect=canvas.getBoundingClientRect(),dpr=devicePixelRatio||1,w=Math.round(rect.width*dpr),h=Math.round(rect.height*dpr);
  if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h;}
  ctx.setTransform(w/W,0,0,h/H,0,0);ctx.fillStyle="#081427";ctx.fillRect(0,0,W,H);
  ctx.fillStyle="#b6d6ee77";for(let i=0;i<55;i++)ctx.fillRect((i*97+19)%W,(i*139+31)%H,2,2);
  if(kind==="breakout"){
    for(const b of state.bricks){ctx.fillStyle=colors[b.color%colors.length];ctx.fillRect(b.x,b.y,b.w,b.h);ctx.fillStyle="#ffffff55";ctx.fillRect(b.x+3,b.y+2,b.w-6,3);}
    ctx.fillStyle=state.stickyTime>0?"#c0a5ff":"#8cebd8";ctx.fillRect(state.paddle-43,555,86,11);
    ctx.fillStyle="#fff";for(const b of [state.ball,...state.extraBalls]){ctx.beginPath();ctx.arc(b.x,b.y,7,0,Math.PI*2);ctx.fill();}
    const pickupColors={laser:"#fff07e",life:"#ff8bc7",sticky:"#c0a5ff",multi:"#80e8d0",flame:"#ff9959"},pickupLabels={laser:"L",life:"+",sticky:"S",multi:"M",flame:"F"};
    for(const p of state.powerups){ctx.fillStyle=pickupColors[p.type];ctx.fillRect(p.x-10,p.y-8,20,16);ctx.fillStyle="#081427";ctx.font="bold 13px sans-serif";ctx.fillText(pickupLabels[p.type],p.x-4,p.y+5);}
    ctx.fillStyle="#ff8bc7";for(const laser of state.lasers)ctx.fillRect(laser.x-2,laser.y,4,12);
    if(state.laserTime>0){ctx.fillStyle="#ff8bc7";ctx.fillRect(state.paddle-39,550,7,6);ctx.fillRect(state.paddle+32,550,7,6);}
    for(const flame of state.flames){
      ctx.fillStyle="#e64522";ctx.fillRect(flame.x-7,0,14,555);
      ctx.fillStyle="#ff9c36";ctx.fillRect(flame.x-4,0,8,555);
      ctx.fillStyle="#ffe38b";ctx.fillRect(flame.x-2,0,4,555);
      for(let y=10;y<555;y+=24){const shift=reduced.matches?0:Math.sin(flame.remaining*25+y)*3;ctx.fillStyle="#ff7c2d";ctx.beginPath();ctx.moveTo(flame.x-7,y+16);ctx.lineTo(flame.x-12+shift,y+10);ctx.lineTo(flame.x-7,y);ctx.moveTo(flame.x+7,y+16);ctx.lineTo(flame.x+12+shift,y+10);ctx.lineTo(flame.x+7,y);ctx.fill();}
    }
  }else{
    for(const a of state.aliens){const {x,y}=alienPosition(a);ctx.fillStyle=colors[a.color%colors.length];ctx.fillRect(x+4,y+3,a.w-8,a.h-5);ctx.fillRect(x,y+9,a.w,7);ctx.fillStyle="#071023";ctx.fillRect(x+8,y+8,4,4);ctx.fillRect(x+18,y+8,4,4);}
    for(const cell of state.shields){ctx.fillStyle=cell.hp===2?"#8cebd8":"#3f847a";ctx.fillRect(cell.x,cell.y,10,8);ctx.fillStyle="#08142755";ctx.fillRect(cell.x+8,cell.y,2,8);}
    ctx.fillStyle="#8cebd8";ctx.beginPath();ctx.moveTo(state.ship,532);ctx.lineTo(state.ship+25,558);ctx.lineTo(state.ship-25,558);ctx.closePath();ctx.fill();
    for(const b of state.bullets){ctx.fillStyle=b.vy<0?"#fff59d":"#ff8b9b";ctx.fillRect(b.x,b.y,b.w,b.h);}
    if(state.ufo){ctx.fillStyle="#ff8bc7";ctx.fillRect(state.ufo.x+8,state.ufo.y,26,6);ctx.fillRect(state.ufo.x,state.ufo.y+6,42,8);ctx.fillStyle="#fff07e";ctx.fillRect(state.ufo.x+10,state.ufo.y+8,4,3);ctx.fillRect(state.ufo.x+28,state.ufo.y+8,4,3);}
  }
  for(const p of particles){ctx.fillStyle=p.color;ctx.globalAlpha=Math.min(1,p.life*2);ctx.fillRect(p.x,p.y,p.size,p.size);}ctx.globalAlpha=1;
}
function loop(time){
  if(!last)last=time;const dt=Math.min(.1,(time-last)/1000);last=time;
  for(const p of particles){p.x+=p.vx*dt;p.y+=p.vy*dt;p.vy+=400*dt;p.life-=dt;}particles=particles.filter(p=>p.life>0&&p.y<H+20);
  if(state.phase==="running"){
    acc+=dt;
    while(acc>=STEP&&state.phase==="running"){
      if(held.has("left"))move(state,-1);if(held.has("right"))move(state,1);if(held.has("fire")||held.has("mouse-fire"))shot();
      const events=advance(state);for(const e of events){if(e.type==="destroy")burst(e);sound(e.type);}
      acc-=STEP;ticks++;
      if(events.some(e=>["destroy","level","life","powerup","catch","shield","dive","dive-fire","return"].includes(e.type))||ticks>=60){ticks=0;save();display();}
    }
  }
  draw();requestAnimationFrame(loop);
}
display();requestAnimationFrame(loop);

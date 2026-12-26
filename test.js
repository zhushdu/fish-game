const fs=require('fs'), vm=require('vm');
const html=fs.readFileSync(require('path').join(__dirname,'index.html'),'utf8');
const js=html.match(/<script>([\s\S]*)<\/script>/)[1];

// deterministic RNG
let seed=12345; const rng=()=>{ seed=(seed*1664525+1013904223)>>>0; return seed/4294967296; };

const noop=()=>{};
const ctx=new Proxy({},{get:(t,k)=> (typeof k==='string' && k.startsWith('create'))?()=>({addColorStop:noop}): (k in t?t[k]:noop), set:(t,k,v)=>{t[k]=v;return true;}});
const els={};
function mkEl(id){
  const cls=new Set();
  return els[id]={id,textContent:'',innerHTML:'',style:{},width:0,height:0,
    _h:{},
    addEventListener(t,f){(this._h[t]=this._h[t]||[]).push(f);},
    fire(t,e){ (this._h[t]||[]).forEach(f=>f(e)); },
    getContext(){return ctx;},
    setPointerCapture:noop,
    blur:noop,
    classList:{add(c){cls.add(c);},remove(c){cls.delete(c);},toggle(c,v){v===undefined?(cls.has(c)?cls.delete(c):cls.add(c)):(v?cls.add(c):cls.delete(c));},contains(c){return cls.has(c);}}
  };
}
['cv','hud','score','size','prog','hearts','btnPause','toast','menu','pause','btnResume','over','overScore','overBest','btnRestart','authBox','userBox','myName','myBest','myPlays','inName','inPass','authMsg','btnAuth','tabLogin','tabReg','btnLogout','btnBoard','btnBoard2','btnBoardClose','board','boardList','upMsg'].forEach(mkEl);
const cv=els.cv;
const visH=[];
const winH={};
let rafCb=null;
const sandbox={
  console, Math:Object.assign(Object.create(Math),{random:rng}), setTimeout, clearTimeout,
  requestAnimationFrame(cb){ rafCb=cb; return 1; },
  window:{
    innerWidth:390, innerHeight:844, devicePixelRatio:3,
    addEventListener(t,f){(winH[t]=winH[t]||[]).push(f);},
    fire(t,e){ (winH[t]||[]).forEach(f=>f(e)); }
  },
  document:{
    hidden:false,
    activeElement:null,
    getElementById:id=>els[id]||mkEl(id),
    addEventListener(t,f){ visH.push(f); },
  },
  localStorage:{ _d:{}, getItem(k){return this._d[k]??null;}, setItem(k,v){this._d[k]=String(v);} },
};
sandbox.innerWidth=390; sandbox.innerHeight=844;
vm.createContext(sandbox);
const jsOff=js.replace("const SB_ON = !SB_URL.includes('YOUR-PROJECT');",'const SB_ON = false;');
const js2=jsOff.replace(/initMenu\(\);\s*initAuth\(\);\s*requestAnimationFrame/, 'initMenu(); globalThis.__dbg={get fish(){return fish}, get player(){return player}, get state(){return state}, get cam(){return cam}, get score(){return score}}; initAuth(); requestAnimationFrame');
vm.runInContext(js2, sandbox);

const assert=require('assert');
assert(els.menu.classList.contains('show'),'menu visible at start');
// start via keyboard Enter
winH.keydown.forEach(f=>f({key:'Enter',preventDefault:noop}));
assert(!els.menu.classList.contains('show'),'menu hidden after start');
assert.strictEqual(els.hud.style.display,'flex','hud shown');
assert.strictEqual(els.score.textContent,'5.00 公斤');

let t=0, frames=0, maxScore=0, deaths=0, restarts=0, sawEvolve=false, stageNames=new Set(), mode='dumb';
function step(){
  t+=16.7; frames++;
  const d=sandbox.__dbg;
  if(mode==='dumb'){
    if(d.state==='play'){
      // steer straight into the nearest predator (should die 3 times -> game over)
      const p=d.player; let near=null, nd=1e9;
      for(const f of d.fish){ if(f.r<=p.r*1.08) continue; const dist=Math.hypot(f.x-p.x,f.y-p.y); if(dist<nd){nd=dist;near=f;} }
      const vx=near?(near.x-p.x)/nd:0, vy=near?(near.y-p.y)/nd:0;
      cv.fire('pointermove',{pointerType:'mouse',clientX:195+vx*120,clientY:422+vy*120});
    }
  } else if(d.state==='play'){
    const p=d.player; let vx=Math.cos(t/900), vy=Math.sin(t/1100);
    let near=null, nd=1e9;
    for(const f of d.fish){ const dist=Math.hypot(f.x-p.x,f.y-p.y); if(f.r>p.r*1.08 && dist<nd){nd=dist;near=f;} }
    if(near && nd<230){ vx=(p.x-near.x)/nd; vy=(p.y-near.y)/nd; }
    else {
      let best=null, bd=1e9;
      for(const f of d.fish){ if(f.r>=p.r*0.9) continue; const dd=Math.hypot(f.x-p.x,f.y-p.y); if(dd<bd){bd=dd;best=f;} }
      if(best){ vx=(best.x-p.x)/bd; vy=(best.y-p.y)/bd; }
    }
    cv.fire('pointermove',{pointerType:'mouse',clientX:195+vx*120,clientY:422+vy*120});
  }
  rafCb(t);
  const sc=(d.player && d.player.w) || 0;
  if(sc>maxScore) maxScore=sc;
  if((els.toast.textContent||'').includes('进化')) sawEvolve=true;
  if(els.size.textContent) stageNames.add(els.size.textContent);
  if(els.over.classList.contains('show')){
    deaths++;
    els.btnRestart.fire('click',{});
    restarts++;
  }
}
// Phase A: dumb player parked in a corner -> predators must be able to catch & game over
for(let i=0;i<3000;i++) step();
console.log('[dumb] frames',frames,'maxWeight(g)',Math.round(maxScore),'gameOvers',deaths,'best',els.overBest.textContent);
const dumbDeaths=deaths;
assert(dumbDeaths>=1,'predators catch a passive player');

// Phase B: competent bot -> eats, grows through stages, does not die easily
mode='bot'; deaths=0; maxScore=0;
for(let i=0;i<7200;i++) step();
console.log('[bot] frames',frames,'maxWeight(g)',Math.round(maxScore),'gameOvers',deaths,'evolved',sawEvolve,'stages',[...stageNames].join(' | '));
assert(maxScore>=30000,'bot grows past stage 1');
assert(sawEvolve,'growth stage evolution triggers');
assert(deaths<=3,'competent bot survives');
if(deaths>0 && parseFloat(els.overBest.textContent)>0){
  assert(+sandbox.localStorage._d['fish-best']>0,'best persisted to localStorage');
}

// Pause / visibility
els.btnPause.fire('click',{});
assert(els.pause.classList.contains('show'),'pause overlay shows');
els.btnResume.fire('click',{});
assert(!els.pause.classList.contains('show'),'resume hides pause');
sandbox.document.hidden=true; visH.forEach(f=>f({}));
assert(els.pause.classList.contains('show'),'hidden tab auto-pauses');
console.log('ALL OK');

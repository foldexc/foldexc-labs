window.TregTracking = window.TregTracking || { capture: () => {} };
window.openSignin = () => {
  window.dispatchEvent(new CustomEvent('foldexc:open-app'));
};
var REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- reveal, staggered ---------- */
[...document.querySelectorAll('.hero .rv')].forEach((el,i)=>setTimeout(()=>el.classList.add('show'),120+i*70));
var io=new IntersectionObserver(es=>es.forEach(e=>{
  if(e.isIntersecting){e.target.classList.add('show');io.unobserve(e.target);}
}),{threshold:.12});
document.querySelectorAll('.roles .rv,.bens .rv,.close .rv').forEach(el=>io.observe(el));

/* ---------- catalog category tabs (narrow screens) ---------- */
(()=>{
  const tabs=[...document.querySelectorAll('.ctab')],parts=[...document.querySelectorAll('.catwrap [data-cat]')];
  const pick=(t,focus)=>{
    const n=t.getAttribute('aria-controls').slice(4);
    tabs.forEach(o=>{const on=o===t;o.setAttribute('aria-selected',on);o.tabIndex=on?0:-1;});
    parts.forEach(el=>el.classList.toggle('off',el.dataset.cat!==n));
    if(focus)t.focus();
    t.scrollIntoView({block:'nearest',inline:'nearest',behavior:REDUCED?'auto':'smooth'});
  };
  tabs.forEach((t,i)=>{
    t.addEventListener('click',()=>pick(t));
    t.addEventListener('keydown',e=>{
      const d={ArrowRight:1,ArrowLeft:-1}[e.key];
      if(d){e.preventDefault();pick(tabs[(i+d+tabs.length)%tabs.length],true);}
      else if(e.key==='Home'||e.key==='End'){e.preventDefault();pick(tabs[e.key==='Home'?0:tabs.length-1],true);}
    });
  });
})();

/* ---------- copy the agent command ---------- */
(()=>{
 const btn=document.getElementById('copybtn');let timer,busy=false;
 const idle=document.createElement('span');idle.className='copy-idle';idle.textContent=btn.textContent;
 const result=document.createElement('span');result.className='copy-result';
 idle.setAttribute('aria-hidden','true');result.setAttribute('aria-hidden','true');
 btn.replaceChildren(idle,result);btn.setAttribute('aria-label','Copy agent command');
 const status=document.createElement('span');status.className='copy-status';status.setAttribute('role','status');btn.after(status);
 function reset(){btn.classList.remove('done','copy-feedback');btn.setAttribute('aria-label','Copy agent command');status.textContent='';}
 btn.addEventListener('click',async()=>{
  if(busy)return;busy=true;clearTimeout(timer);
  try{
   await navigator.clipboard.writeText(document.getElementById('cmd').textContent.trim());
   result.innerHTML='<svg class="copy-check" viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8l3.2 3.2L13 4.5"/></svg><span>copied</span>';
   btn.classList.add('done');btn.setAttribute('aria-label','Copied');status.textContent='Copied';
  }catch(_){
   result.textContent='retry';btn.classList.remove('done');btn.setAttribute('aria-label','Copy failed, please retry');status.textContent='Copy failed, please retry';
  }finally{
   busy=false;btn.classList.add('copy-feedback');timer=setTimeout(reset,2200);
  }
 });
})();

/* ================================================================
   the role wheel + its toolbelt
   ================================================================ */
const ICON='https://www.google.com/s2/favicons?domain=';
var ROLES=[
  {line:'a Solana Quant', belt:'the solana quant toolbelt', ag:'agent:solana-alpha',
   steps:[['tg','fetch Jupiter Ultra SOL routes'],['tg','pull CoinGecko long-tail pools'],['tg','pull Pyth sub-second oracle'],['ag2','✎','ranked Solana alpha']],
   cli:'jupiter.quote.sol_usdc',
   tools:[['jup.ag','Jupiter'],['coingecko.com','CoinGecko'],['helius.dev','Helius'],['birdeye.so','Birdeye'],['jito.network','Jito'],['pyth.network','Pyth']],
   more:'+12 live tools', foot:'<b>Solana-native MCP</b> · x402 Devnet SPL USDC'},
  {line:'a Cross-Asset Trader', belt:'the solana perps & stocks toolbelt', ag:'agent:alpha-desk',
   steps:[['tg','pull Jupiter SOL-PERP orderbook'],['tg','compare CoinGecko NVDAx & Long-Tail'],['tg','route Jito MEV-protected tx'],['ag2','✎','executed hedged basket']],
   cli:'coingecko.onchain.longtail',
   tools:[['jup.ag','Jupiter Perps'],['coingecko.com','CoinGecko'],['raydium.io','Raydium'],['pyth.network','Pyth'],['jito.network','Jito'],['birdeye.so','Birdeye']],
   more:'+12 live feeds', foot:'<b>Jupiter Perps · CoinGecko · Raydium</b> · Devnet SPL USDC'},
  {line:'an On-Chain Sleuth', belt:'the solana forensics toolbelt', ag:'agent:helius-watch',
   steps:[['tg','parse Helius DAS & webhooks'],['tg','audit RugCheck & mint authority'],['tg','scan DexScreener Solana pairs'],['ag2','✎','flagged smart-money flow']],
   cli:'helius.das.token_holders',
   tools:[['helius.dev','Helius'],['rugcheck.xyz','RugCheck'],['dexscreener.com','DexScreener'],['birdeye.so','Birdeye'],['solscan.io','Solscan'],['tokens.xyz','Tokens API']],
   more:'+35 security tools', foot:'<b>Phantom · Solflare · Privy</b> · x402 USDC'},
  {line:'a DeFi Arbitrageur', belt:'the solana dex toolbelt', ag:'agent:jito-arb',
   steps:[['tg','compare Raydium & Orca pools'],['tg','scan Meteora DLMM & Pump.fun'],['tg','bundle via Jito tip auction'],['ag2','✓','captured cross-DEX spread']],
   cli:'raydium.clmm.sol_usdc',
   tools:[['raydium.io','Raydium'],['orca.so','Orca'],['meteora.ag','Meteora'],['pump.fun','Pump.fun'],['jup.ag','Jupiter'],['jito.network','Jito']],
   more:'+50 DEX feeds', foot:'<b>0% additional fee</b> · Solana USDC'},
];
const AGENTS=[
  {n:'Claude Code',i:'claudecode-color.svg'},
  {n:'Codex',      i:'codex-color.svg'},
  {n:'OpenCode',   i:'opencode.svg'},
];
const LOBE='/media/landing/assets/';

/* the role wheel; the agents are a static row, listed one after another */
/* The page ships the first role and the agents in its own markup, so a reader that runs no
   script still gets a whole heading. Keep that markup equal to ROLES[0] and AGENTS. */
const rolewheel=document.getElementById('rolewheel');
rolewheel.innerHTML=ROLES.map((r,i)=>`<span class="ri grad2${i?'':' on'}">${r.line}</span>`).join('');
document.getElementById('agentslot').innerHTML=
  AGENTS.map(a=>`<img src="${LOBE}${a.i}" alt="${a.n}" title="${a.n}" loading="lazy"/>`).join('');

var roleI=0, userTouched=false;

/* the hero scene retells the active role: agent steps → foldexc call → toolbelt.
   each role is worked by a different agent - variety without a rotation. */
function paintScene(i){
  const r=ROLES[i], a=AGENTS[i%AGENTS.length];
  document.getElementById('sc-agimg').src=LOBE+a.i;
  document.getElementById('sc-agname').textContent=a.n;
  document.getElementById('sc-agrole').textContent=r.ag;
  document.getElementById('sc-steps').innerHTML=r.steps.map(s=>
    s[0]==='tg'
      ?`<div class="hst"><span class="tg">▚</span><span class="hst-label">${s[1]}</span><i>✓</i></div>`
      :`<div class="hst"><span class="ag2">${s[1]}</span><span class="hst-label">${s[2]}</span><i>✓</i></div>`
  ).join('');
  document.getElementById('sc-cli').innerHTML=
    `<span class="ps">$</span> foldexc call <span class="cy">${r.cli}</span> <span class="okc">✓ 200</span>`;
  document.getElementById('sc-toollab').textContent=r.belt;
  document.getElementById('sc-tools').innerHTML=r.tools.map(t=>
    `<span class="htool"><img src="${ICON}${t[0]}&sz=128" alt="" loading="lazy"/>${t[1]}</span>`
  ).join('')+`<span class="htool more">${r.more}</span>`;
  document.getElementById('sc-foot').innerHTML=r.foot;
  const anim=[...document.querySelectorAll('#sc-steps .hst'),...document.querySelectorAll('#sc-tools .htool')];
  if(REDUCED){anim.forEach(c=>c.classList.add('in'));return}
  anim.forEach((c,n)=>setTimeout(()=>c.classList.add('in'),n*55));
}

/* the role slot hugs the active line, so the caret always sits right after the word */
function fit(slot,wheel,i){
  const item=wheel.children[i];
  if(item) slot.style.width=Math.ceil(item.getBoundingClientRect().width)+'px';
}

function setRole(i){
  roleI=(i+ROLES.length)%ROLES.length;
  rolewheel.style.transform=`translateY(-${roleI*1.16}em)`;
  [...rolewheel.children].forEach((el,n)=>el.classList.toggle('on',n===roleI));
  fit(document.getElementById('roleslot'),rolewheel,roleI);
  paintScene(roleI);
  window.dispatchEvent(new CustomEvent('treg:rolechange',{detail:{index:roleI}}));
}
/* hero auto-rotation - runs while the hero is on screen */
var roleTimer;
function startRotation(){
  if(REDUCED) return;
  roleTimer=setInterval(()=>{ if(!userTouched && !document.hidden && heroVisible() && !document.documentElement.classList.contains('opening-stage') && !document.documentElement.classList.contains('motion-off') && !matchMedia('(prefers-reduced-motion: reduce)').matches && !document.querySelector('#sc-tools :focus')) setRole(roleI+1); },3400);
}
function heroVisible(){ return scrollY < innerHeight*.8 }
function stopRotation(){ userTouched=true; clearInterval(roleTimer); }

/* the key wall: three centered responsive rows of provider chips with inline SVGs */
(function(){
  const SVG_ICONS={
    Jupiter:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#0F766E"/><path d="M5 10.5c3.5-3.2 10.5-3.2 14 0" stroke="#5EEAD4" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M6.5 14c3 2.2 8 2.2 11 0" stroke="#99F6E4" stroke-width="1.8" stroke-linecap="round" fill="none"/><circle cx="12" cy="12" r="2.2" fill="#ECFDF5"/></svg>',
    CoinGecko:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#8DC63F"/><circle cx="12" cy="12" r="6.5" fill="#161513" fill-opacity="0.14"/><circle cx="14.2" cy="10.2" r="2.2" fill="#FFFFFF"/><circle cx="14.5" cy="10.2" r="1" fill="#161513"/><path d="M7.5 14.8c2 1.8 5.5 1.8 8 .2" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" fill="none"/></svg>',
    Helius:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#EA580C"/><circle cx="12" cy="12" r="3.5" fill="#FFFFFF"/><path d="M12 4.5v2.5M12 17v2.5M4.5 12H7M17 12h2.5M6.7 6.7l1.8 1.8M15.5 15.5l1.8 1.8M17.3 6.7l-1.8 1.8M8.5 15.5l-1.8 1.8" stroke="#FFFFFF" stroke-width="1.7" stroke-linecap="round"/></svg>',
    Birdeye:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#161513"/><path d="M4.5 12c2.2-3.5 5-5 7.5-5s5.3 1.5 7.5 5c-2.2 3.5-5 5-7.5 5s-5.3-1.5-7.5-5z" stroke="#FFFFFF" stroke-width="1.7" fill="none"/><circle cx="12" cy="12" r="2.3" fill="#F59E0B"/></svg>',
    Jito:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#0F172A"/><path d="M12 4.5L18.5 12 12 19.5 5.5 12 12 4.5z" stroke="#34D399" stroke-width="1.8" fill="none"/><circle cx="12" cy="12" r="2.2" fill="#34D399"/></svg>',
    'Pyth Network':'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#6B46C1"/><path d="M8.5 17.5V6.8h4.4a3.2 3.2 0 0 1 0 6.4H8.5" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
    Meteora:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#D97706"/><path d="M6 16.5L16.5 6M10.5 17.5L18 10M6.5 11.5L11.5 6.5" stroke="#FFFFFF" stroke-width="2" stroke-linecap="round"/></svg>',
    Phantom:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#AB9FF2"/><path d="M12 5.2c-3.9 0-6.8 3.1-6.8 7.1 0 2.7 1.3 4.8 2.6 5.8.5.4 1.2.1 1.3-.5.2-.9.6-1.3 1-1.3.5 0 .7.8 1 1.5.2.5.9.6 1.3.2.5-.5.8-1.4 1.3-1.4.6 0 .9 1 1.5 1.4.4.3 1 .1 1.2-.4 1-1.6 1.9-3.3 1.9-5.3 0-4-2.8-7.1-6.3-7.1z" fill="#FFFFFF"/><circle cx="10" cy="11.2" r="1.15" fill="#161513"/><circle cx="14.2" cy="11.2" r="1.15" fill="#161513"/></svg>',
    Raydium:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#2563EB"/><polygon points="12,4.5 18.5,8.25 18.5,15.75 12,19.5 5.5,15.75 5.5,8.25" stroke="#38BDF8" stroke-width="1.6" fill="none"/><path d="M9.5 15.5V8.8h3.2a2.1 2.1 0 0 1 0 4.2H9.5m2.7 0l2.3 2.5" stroke="#FFFFFF" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
    DexScreener:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#18181B"/><path d="M7 15.5l3.2-3.5 2.4 2.2L17 9" stroke="#4ADE80" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><circle cx="17" cy="9" r="1.5" fill="#FFFFFF"/></svg>',
    RugCheck:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#15803D"/><path d="M12 5l6 2.5v4.6c0 3.4-2.5 6.2-6 7.2-3.5-1-6-3.8-6-7.2V7.5L12 5z" stroke="#FFFFFF" stroke-width="1.6" fill="none"/><path d="M9.2 12.1l1.9 1.9 3.7-3.8" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
    Solflare:'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#FC7226"/><path d="M14.5 6.5c-2.5.4-4.5 2.2-4.2 4.3.2 1.6 2.2 2 2.4 3.4.2 1.4-1.2 2.6-3.2 3.1 2.7-.2 5-1.9 4.8-4.2-.2-1.7-2.2-2.1-2.3-3.5-.1-1.3 1-2.4 2.5-3.1z" fill="#FFFFFF"/></svg>',
    'Privy Solana':'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#4F46E5"/><circle cx="12" cy="9.8" r="2.6" fill="#FFFFFF"/><path d="M8.5 17.5c0-2 1.6-3.3 3.5-3.3s3.5 1.3 3.5 3.3" stroke="#FFFFFF" stroke-width="1.9" stroke-linecap="round" fill="none"/></svg>',
    'Jupiter Perps':'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#115E59"/><path d="M6.5 15.5l4.2-4.2 2.6 2.5 4.2-5" stroke="#5EEAD4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/><path d="M14.5 8.8h3v3" stroke="#5EEAD4" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>',
    'Tokenized Stocks':'<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true"><rect width="24" height="24" rx="6" fill="#1B4D3E"/><rect x="6.5" y="12" width="2.4" height="5.5" rx="0.8" fill="#A7F3D0"/><rect x="10.8" y="8.5" width="2.4" height="9" rx="0.8" fill="#FFFFFF"/><rect x="15.1" y="6.5" width="2.4" height="11" rx="0.8" fill="#6EE7B7"/></svg>'
  };
  const ROWS={
    a:['Jupiter','CoinGecko','Helius','Birdeye','Jito','Pyth Network'],
    b:['Meteora','Phantom','Raydium','DexScreener','RugCheck'],
    c:['Solflare','Privy Solana','Jupiter Perps','Tokenized Stocks'],
  };
  document.querySelectorAll('.kw-track').forEach(t=>{
    const list=ROWS[t.dataset.track]||[];
    t.classList.remove('rev');
    t.innerHTML=list.map(n=>`<span class="kw-chip">${SVG_ICONS[n]||''}${n}</span>`).join('');
  });
})();

/* ================================================================
   best tool for every scenario - each replay is a different ask:
   the agent types a task, treg matches the capability, the vendor
   ladder pops in, the best one wins, and the ANSWER returns to the
   agent. The agent never chose a vendor.
   ================================================================ */
(function(){
  const cap=document.getElementById('cap');
  if(!cap) return;
  const q=document.getElementById('capq'), caret=document.getElementById('capcaret');
  const head=cap.querySelector('.cap-h'), rows=[...cap.querySelectorAll('.cap-row')];
  const wf=document.getElementById('capwf');
  const ICON2=d=>ICON+d+'&sz=128';
      const SCENARIOS=[
    {ask:'get best execution & funding for SOL-PERP',
     capn:'Solana Perps execution, funding & OI', n:'14 endpoints',
     rows:[['coingecko.com','CoinGecko Pro','$0.005/call','pick'],
           ['jup.ag','Jupiter Perps','$0.0008/call','ok'],
           ['raydium.io','Raydium','$0.0005/call','ok'],
           ['pyth.network','Pyth Oracle','$0.0004/call','ok'],
           ['birdeye.so','Birdeye','$0.0018/call','warn','rate-limited']],
     res:'NVDAx vs Long-Tail · <b>$0.005 via x402 Devnet USDC</b>'},
    {ask:'audit Solana token risk & LP lock',
     capn:'Solana SPL mint, RugCheck & holder graph', n:'11 endpoints',
     rows:[['rugcheck.xyz','RugCheck','$0.0004/audit','pick'],
           ['helius.dev','Helius DAS','$0.0007/call','ok'],
           ['tokens.xyz','Tokens API','$0.0008/call','ok'],
           ['dexscreener.com','DexScreener','$0.0009/call','ok'],
           ['birdeye.so','Birdeye','$0.0018/call','warn','tier limit']],
     res:'Mint revoked · LP burned · <b>$0.0004 via RugCheck</b>'},
    {ask:'route 100 SOL swap with Jito protection',
     capn:'Solana DEX aggregation & MEV bundles', n:'12 endpoints',
     rows:[['jup.ag','Jupiter Ultra','$0.0003/quote','pick'],
           ['raydium.io','Raydium CLMM','$0.0005/call','ok'],
           ['orca.so','Orca Whirlpools','$0.0005/call','ok'],
           ['meteora.ag','Meteora DLMM','$0.0006/call','ok'],
           ['jito.network','Jito Bundles','$0.0008/tip','ok']],
     res:'Best route via Orca + Raydium · <b>$0.0003 via Jupiter</b>'},
  ];
  let sc=0;
  function load(i){
    const S=SCENARIOS[i];
    document.getElementById('capt').innerHTML=S.capn;
    document.getElementById('capn').textContent=S.n;
    rows.forEach((r,k)=>{
      const [d,name,price,st,warn]=S.rows[k];
      const img = r.querySelector('img');
      if (img) img.src = ICON2(d);
      r.querySelector('b').textContent=name;
      r.querySelector('code').textContent=price;
      r.dataset.st=st;
      r.classList.toggle('dim',st==='warn');
      if(st==='warn') r.querySelector('.cap-warn').textContent=warn;
    });
    document.getElementById('caprestxt').innerHTML=S.res;
    return S;
  }
  if(REDUCED){ const S=load(0); q.textContent=S.ask; head.classList.add('in');
    rows.forEach(r=>r.classList.add('in')); cap.classList.add('done');
    rows[0].classList.add('picked'); wf.classList.add('in'); return; }

  let timers=[], playing=false, visible=false;
  const T=(fn,ms)=>timers.push(setTimeout(fn,ms));
  function reset(){
    timers.forEach(clearTimeout); timers=[];
    q.textContent=''; caret.style.display='';
    head.classList.remove('in'); wf.classList.remove('in'); cap.classList.remove('done');
    rows.forEach(r=>r.classList.remove('in','scan','picked'));
  }
  function play(){
    if(!visible){playing=false;return}
    playing=true; reset();
    const S=load(sc); sc=(sc+1)%SCENARIOS.length;
    S.ask.split('').forEach((ch,i)=>T(()=>q.textContent+=ch,300+i*36));
    const tType=300+S.ask.length*36;
    T(()=>{caret.style.display='none';head.classList.add('in')},tType+320);
    rows.forEach((r,i)=>T(()=>r.classList.add('in'),tType+700+i*140));
    const tRows=tType+700+rows.length*140;
    rows.forEach((r,i)=>{T(()=>r.classList.add('scan'),tRows+220+i*150);
                         T(()=>r.classList.remove('scan'),tRows+220+i*150+160)});
    const tScan=tRows+220+rows.length*150+190;
    T(()=>{cap.classList.add('done');rows[0].classList.add('picked')},tScan);
    T(()=>wf.classList.add('in'),tScan+900);
    T(play,tScan+4800);
  }
  new IntersectionObserver(es=>es.forEach(e=>{
    visible=e.isIntersecting;
    if(visible&&!playing) play();
    if(!visible){timers.forEach(clearTimeout);timers=[];playing=false;}
  }),{threshold:.35}).observe(cap);
})();

/* ================================================================
   your org's shelf - scan finds your keys & skills, and they drop
   into the same catalog grid the agent already shops from.
   ================================================================ */
(function(){
  const shelf=document.getElementById('shelf');
  if(!shelf) return;
  const q=document.getElementById('shq'), caret=document.getElementById('shcaret');
  const founds=[...shelf.querySelectorAll('.shf')];
  const wf=document.getElementById('shwf');
  const CMD='foldexc scan ~/trading-desk';
  if(REDUCED){ q.textContent=CMD; founds.forEach(f=>f.classList.add('in'));
    shelf.classList.add('dropped','owned'); wf.classList.add('in'); return; }
  let timers=[], playing=false, visible=false;
  const T=(fn,ms)=>timers.push(setTimeout(fn,ms));
  function reset(){
    timers.forEach(clearTimeout); timers=[];
    q.textContent=''; caret.style.display='';
    founds.forEach(f=>f.classList.remove('in'));
    shelf.classList.remove('dropped','owned'); wf.classList.remove('in');
  }
  function play(){
    if(!visible){playing=false;return}
    playing=true; reset();
    CMD.split('').forEach((ch,i)=>T(()=>q.textContent+=ch,300+i*40));
    const tType=300+CMD.length*40;
    T(()=>caret.style.display='none',tType+200);
    founds.forEach((f,i)=>T(()=>f.classList.add('in'),tType+400+i*260));
    const tFound=tType+400+founds.length*260;
    T(()=>shelf.classList.add('dropped'),tFound+350);   // your skills drop into the shelf
    T(()=>shelf.classList.add('owned'),tFound+1150);    // and your key takes over the Semrush card
    T(()=>wf.classList.add('in'),tFound+1600);
    T(play,tFound+6200);
  }
  new IntersectionObserver(es=>es.forEach(e=>{
    visible=e.isIntersecting;
    if(visible&&!playing) play();
    if(!visible){timers.forEach(clearTimeout);timers=[];playing=false;}
  }),{threshold:.35}).observe(shelf);
})();

/* ================================================================
   the ledger - seat prices land first, dark and real; then the
   strike draws through each one and the per-call price takes over.
   The OAuth row flips to free.
   ================================================================ */
(function(){
  const led=document.getElementById('ledger');
  if(!led) return;
  const rows=[...led.querySelectorAll('.lrow')];
  const wf=document.getElementById('lwf');
  if(REDUCED){ rows.forEach(r=>r.classList.add('in','flip')); wf.classList.add('in'); return; }
  let timers=[], playing=false, visible=false;
  const T=(fn,ms)=>timers.push(setTimeout(fn,ms));
  function reset(){
    timers.forEach(clearTimeout); timers=[];
    rows.forEach(r=>r.classList.remove('in','flip')); wf.classList.remove('in');
  }
  function play(){
    if(!visible){playing=false;return}
    playing=true; reset();
    rows.forEach((r,i)=>T(()=>r.classList.add('in'),250+i*170));
    const t0=250+rows.length*170+700;               // let the seat prices sink in
    rows.forEach((r,i)=>T(()=>r.classList.add('flip'),t0+i*380));
    const tEnd=t0+rows.length*380+350;
    T(()=>wf.classList.add('in'),tEnd);
    T(play,tEnd+4600);
  }
  new IntersectionObserver(es=>es.forEach(e=>{
    visible=e.isIntersecting;
    if(visible&&!playing) play();
    if(!visible){timers.forEach(clearTimeout);timers=[];playing=false;}
  }),{threshold:.35}).observe(led);
})();

/* ================================================================
   the 0% band - the equation types itself out once when it
   scrolls in; the markup term stays highlighted.
   ================================================================ */
(function(){
  const band=document.getElementById('zeroband'), el=document.getElementById('zeqtxt');
  if(!band||!el) return;
  const segs=[{t:'provider rate '},{t:'+ $0.000 markup',b:1},{t:' = your price'}];
  const total=segs.reduce((n,s)=>n+s.t.length,0);
  function render(n){
    let h='',c=0;
    for(const s of segs){
      const chunk=s.t.slice(0,Math.max(0,Math.min(s.t.length,n-c)));
      h+=s.b?'<b>'+chunk+'</b>':chunk; c+=s.t.length;
    }
    el.innerHTML=h;
  }
  if(REDUCED){ render(total); band.classList.add('typing-complete'); return; }
  render(0);   // the markup ships with the equation already written out (so it survives with JS
               // off); clear it here, on load, so the type-in below starts from empty rather than
               // snapping from the full line back to one character when the band scrolls in.
  var io=new IntersectionObserver(es=>es.forEach(e=>{
    if(!e.isIntersecting) return;
    io.disconnect();
    let n=0;
    const tick=setInterval(()=>{ render(++n); if(n>=total){clearInterval(tick);band.classList.add('typing-complete');} },38);
  }),{threshold:.5});
  io.observe(band);
})();

/* clicking the hero role jumps into the catalog */
document.getElementById('roleslot').addEventListener('click',()=>{
  document.getElementById('catalog').scrollIntoView({behavior:'smooth'});
});
document.getElementById('roleslot').style.cursor='pointer';

function refit(){ fit(document.getElementById('roleslot'),rolewheel,roleI); }
setRole(0); startRotation();
/* the display face loads late - remeasure once it lands, or the slot keeps
   the fallback-font width and the caret drifts off the word */
if(document.fonts&&document.fonts.ready) document.fonts.ready.then(refit);
addEventListener('load',refit);
addEventListener('resize',refit);

/* ===== sign-in (same door as landing.html) ===== */
function openSignin(){
  if(document.body.dataset.signedIn==='true'){ location.href='/app'; return; }
  document.getElementById('signin-scrim').classList.add('open');
  document.getElementById('em-input').focus(); }
function closeSignin(){ document.getElementById('signin-scrim').classList.remove('open'); }
addEventListener('keydown',e=>{ if(e.key==='Escape') closeSignin(); });
async function emailStart(){
  const em=document.getElementById('em-input').value.trim();
  const err=document.getElementById('em-err');
  if(!em){ err.textContent='Enter your email address.'; return; }
  if (document.getElementById('em-btn1').disabled) return; document.getElementById('em-btn1').disabled = true; document.getElementById('em-btn1').textContent = 'Sending…'; err.textContent='';
  try{
    const t=window.tregCaptcha ? await tregCaptcha.token('email_start') : '';
    const r=await fetch('/auth/email/start',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({email:em,captcha_token:t})});
    if(!r.ok) throw new Error((await r.json().catch(()=>({}))).detail||'could not send the code');
    const d=await r.json().catch(()=>({}));
    document.getElementById('em-step1').style.display='none';
    document.getElementById('em-step2').style.display='block';
    if(d.dev_code){ document.getElementById('em-code').value=d.dev_code;
      err.style.color='var(--green)'; err.textContent='dev mode - your code: '+d.dev_code;
    } else { err.style.color=''; }
    document.getElementById('em-code').focus();
  }catch(e){ err.textContent=e.message; document.getElementById('em-btn1').disabled = false; document.getElementById('em-btn1').textContent = 'Email me a sign-in code'; }
}
async function emailVerify(){
  const em=document.getElementById('em-input').value.trim();
  const code=document.getElementById('em-code').value.trim();
  const err=document.getElementById('em-err');
  if(!code) return;
  document.getElementById('em-btn2').textContent='Verifying…'; err.textContent='';
  try{
    const r=await fetch('/auth/email/verify',{method:'POST',
      headers:{'content-type':'application/json'},body:JSON.stringify({email:em,code})});
    if(!r.ok) throw new Error((await r.json().catch(()=>({}))).detail||'that code didn\'t work');
    location.href='/app';
  }catch(e){ err.textContent=e.message; document.getElementById('em-btn2').textContent='Sign in'; }
}

/* ===== expandable Live Solana & CoinGecko MCP explorer ===== */
(() => {
  const btn = document.getElementById('browse-all-endpoints-btn');
  const panel = document.getElementById('catalog-all-panel');
  const listEl = document.getElementById('catalog-all-list');
  const searchEl = document.getElementById('catalog-all-search');
  const countEl = document.getElementById('catalog-all-count');
  if (!btn || !panel || !listEl || !searchEl) return;

  const DOMAIN_HINTS = {
    jupiter: 'jup.ag',
    coingecko: 'coingecko.com',
    helius: 'helius.dev',
    birdeye: 'birdeye.so',
    jito: 'jito.network',
    pyth: 'pyth.network',
    raydium: 'raydium.io',
    orca: 'orca.so',
    meteora: 'meteora.ag',
    phoenix: 'phoenix.trade',
    triad: 'triadfi.co',
    tokens: 'tokens.xyz',
    rugcheck: 'rugcheck.xyz',
    pump: 'pump.fun',
    dexscreener: 'dexscreener.com',
    solscan: 'solscan.io',
    privy: 'privy.io',
    foldexc: 'foldexc.xyz',
  };

  const CORE_SOLANA_METHODS = [
    { id: 'jupiter.quote.sol_usdc', name: 'jupiter.quote.sol_usdc', provider: 'Jupiter Ultra', serviceUrl: 'https://jup.ag', price: 'Read-Only MCP' },
    { id: 'coingecko.onchain.longtail', name: 'coingecko.onchain.longtail', provider: 'CoinGecko Analyst Pro', serviceUrl: 'https://www.coingecko.com', price: 'Read-Only MCP' },
    { id: 'tokens.xyz.score', name: 'tokens.xyz.score', provider: 'Tokens.xyz', serviceUrl: 'https://tokens.xyz', price: '$0.0008 SPL USDC' },
    { id: 'helius.das.assets', name: 'helius.das.assets', provider: 'Helius RPC', serviceUrl: 'https://helius.dev', price: '$0.0007 SPL USDC' },
    { id: 'pyth.hermes.latest', name: 'pyth.hermes.latest', provider: 'Pyth Network', serviceUrl: 'https://pyth.network', price: '$0.0004 SPL USDC' },
    { id: 'phoenix.clob.orderbook', name: 'phoenix.clob.orderbook', provider: 'Phoenix CLOB', serviceUrl: 'https://phoenix.trade', price: '$0.0005 SPL USDC' },
    { id: 'jito.bundle.simulate', name: 'jito.bundle.simulate', provider: 'Jito Network', serviceUrl: 'https://jito.network', price: '$0.0008 SPL USDC' },
    { id: 'rugcheck.mint.audit', name: 'rugcheck.mint.audit', provider: 'RugCheck', serviceUrl: 'https://rugcheck.xyz', price: '$0.0004 SPL USDC' },
    { id: 'triad.markets.odds', name: 'triad.markets.odds', provider: 'Triad Markets', serviceUrl: 'https://triadfi.co', price: '$0.0006 SPL USDC' },
    { id: 'birdeye.wallet.pnl', name: 'birdeye.wallet.pnl', provider: 'Birdeye', serviceUrl: 'https://birdeye.so', price: '$0.0018 SPL USDC' },
  ];

  let allItems = [];
  let loaded = false;

  const getDomain = (item) => {
    if (item.serviceUrl) {
      try {
        const parts = new URL(item.serviceUrl).hostname.replace(/^www\./, '').split('.');
        return parts.length > 2 ? parts.slice(-2).join('.') : parts.join('.');
      } catch {}
    }
    const text = `${item.provider || ''} ${item.name || item.id || ''}`.toLowerCase();
    for (const [k, d] of Object.entries(DOMAIN_HINTS)) {
      if (text.includes(k)) return d;
    }
    return 'foldexc.xyz';
  };

  const renderList = (q) => {
    const query = (q || '').trim().toLowerCase();
    const filtered = !query
      ? allItems
      : allItems.filter((it) =>
          `${it.id || ''} ${it.name || ''} ${it.provider || ''} ${it.category || ''}`
            .toLowerCase()
            .includes(query)
        );
    listEl.innerHTML = filtered
      .map((it) => {
        const dom = getDomain(it);
        const title = it.name || it.title || it.id || 'endpoint';
        const prov = it.provider || dom;
        const price = it.price || (it.priceUsd ? `$${it.priceUsd} SPL USDC` : '$0.001 SPL USDC');
        return `<div style="display:flex;align-items:center;justify-content:space-between;gap:10px;border:1px solid var(--line, #DDD7C9);border-radius:10px;padding:9px 11px;background:var(--bg, #F3EFE6)">
          <div style="display:flex;align-items:center;gap:9px;min-width:0">
            <img src="https://www.google.com/s2/favicons?domain=${encodeURIComponent(dom)}&sz=128" alt="" loading="lazy" style="width:22px;height:22px;border-radius:5px;object-fit:contain;flex:none"/>
            <div style="min-width:0">
              <div style="font-family:var(--mono);font-size:12px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${title}</div>
              <div style="font-size:11px;opacity:0.72;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${prov}</div>
            </div>
          </div>
          <span style="font-family:var(--mono);font-size:11px;font-weight:600;color:#1B4D2E;white-space:nowrap">${price}</span>
        </div>`;
      })
      .join('');
    if (!filtered.length) {
      listEl.innerHTML = '<div style="padding:18px;font-size:13px;opacity:0.7">No endpoints match your filter.</div>';
    }
  };

  btn.addEventListener('click', async () => {
    const isHidden = panel.hasAttribute('hidden');
    if (isHidden) {
      panel.removeAttribute('hidden');
      btn.setAttribute('aria-expanded', 'true');
      btn.textContent = 'Hide live MCP catalog ↑';
      if (!loaded) {
        loaded = true;
        listEl.innerHTML = '<div style="padding:14px;font-size:13px;opacity:0.75">Loading live Solana &amp; x402 MCP tools...</div>';
        try {
          const res = await fetch('/api/catalog');
          const data = res.ok ? await res.json() : {};
          const raw = Array.isArray(data.endpoints) ? data.endpoints : Array.isArray(data.items) ? data.items : [];
          allItems = [...CORE_SOLANA_METHODS, ...raw];
          if (countEl && (data.total || allItems.length)) {
            countEl.textContent = String(Math.max(Number(data.total || 0), allItems.length));
          }
        } catch {
          allItems = CORE_SOLANA_METHODS;
        }
        renderList(searchEl.value);
      }
      setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    } else {
      panel.setAttribute('hidden', '');
      btn.setAttribute('aria-expanded', 'false');
      btn.textContent = 'Browse live Solana & CoinGecko MCP tools →';
      setTimeout(() => window.dispatchEvent(new Event('resize')), 50);
    }
  });

  searchEl.addEventListener('input', (e) => {
    renderList(e.target.value);
  });
})();

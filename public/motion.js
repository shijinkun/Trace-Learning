const D=document,R=D.documentElement,$=(s,r=D)=>r.querySelector(s),$$=(s,r=D)=>[...r.querySelectorAll(s)];
const RM=matchMedia('(prefers-reduced-motion: reduce)'),KEY='trace:intro:seen',OUT=['pointerdown','keydown','wheel','touchstart'];
/* 白名单：setupGlow 与 pointerdown 兜底共用，避免遮罩/重播/弹窗控件被加入 m-glow */
const GLOW_SEL='.primary-button,.secondary-button,.text-button,.icon-button,.send-button,.quiet-add-button,.nav-item,.brand,.m-dock button';
const emit=p=>D.dispatchEvent(new CustomEvent('trace:scene',{detail:{progress:p,y:scrollY}}));
const home=()=>$('.view[data-view="home"]');
const revealAll=()=>$$('.m-reveal').forEach(e=>e.classList.add('is-in'));
const DROP='<svg viewBox="0 0 24 32" aria-hidden="true"><path d="M12 1C18 11 22 16 22 21a10 10 0 0 1-20 0C2 16 6 11 12 1Z" fill="#5b93ee"/><ellipse cx="8.6" cy="17" rx="3" ry="4.6" fill="#fff" opacity=".92"/><ellipse cx="14.6" cy="23" rx="2.2" ry="3" fill="#3d78da" opacity=".55"/></svg>';
let intro=null,dock=null,cap=null,nav=null,last='',tick=0;

function showIntro(force) {
  if (RM.matches) return;
  if (!force) {
    const v = home();
    if (!v || v.hidden || !v.classList.contains('active')) return;
    try {
      if (sessionStorage.getItem(KEY) === '1') return;
      sessionStorage.setItem(KEY, '1');
    } catch { /* 禁用会话存储时仍可手动重播。 */ }
  }
  intro?.();
  const el = D.createElement('div');
  const events = new AbortController();
  const options = { signal: events.signal };
  let fallback, portraitTimer;
  function finish() {
    events.abort();
    clearTimeout(fallback);
    clearTimeout(portraitTimer);
    el.remove();
    if (intro === finish) intro = null;
  }
  function skip(event) {
    if (event.type === 'keydown') {
      if (event.repeat) return;
      // 焦点可能仍在重播按钮，回车或空格跳过时不应重新触发它。
      if (event.key === 'Enter' || event.key === ' ') event.preventDefault();
    }
    finish();
  }
  try {
    intro = finish;
    el.className = 'm-intro';
    el.setAttribute('aria-hidden', 'true');
    el.innerHTML = '<div class="m-refract"></div><div class="m-ripples"><i></i><i></i><i></i></div>' +
      '<div class="m-drop">' + DROP + '</div><trace-pal class="m-pal" static aria-hidden="true"></trace-pal>' +
      '<div class="m-word"><strong>芽迹</strong><span>TRACE</span></div><p class="m-skip">轻触或按键跳过</p>';
    D.body.append(el);
    // 落水前从常驻衣橱取一次快照。工作区尚未就绪时保留默认团子。
    portraitTimer = setTimeout(() => {
      if ($('#app-main')?.inert) return;
      const source = $('#wardrobe-pal');
      const appearance = source?.appearance;
      if (!appearance) return;
      const pal = $('.m-pal', el);
      pal.appearance = appearance;
      pal.setAttribute('outfit', source.getAttribute('outfit') || 'none');
    }, 540);
    // 由遮罩自身的淡出结束事件控制移除，避免短定时器截断标题。
    el.addEventListener('animationend', event => {
      if (event.target === el && event.animationName === 'm-out') finish();
    }, options);
    fallback = setTimeout(finish, 4100);
    OUT.forEach(type => addEventListener(type, skip, { ...options, passive: type !== 'keydown' }));
    addEventListener('pagehide', finish, options);
    RM.addEventListener?.('change', event => { if (event.matches) finish(); }, options);
  } catch { finish(); }
}
function addReplay(){
  try{
    if($('.m-replay'))return;
    const b=D.createElement('button');
    b.className='m-replay';b.type='button';b.title='重播开场';b.setAttribute('aria-label','重播开场');
    b.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 7v5h-5"/><path d="M19 12a7 7 0 1 0-2 5"/></svg>';
    b.onclick=()=>showIntro(true);
    ($('.topbar-right')||D.body).append(b);
  }catch(e){}
}

function setupReveal(){
  if(!('IntersectionObserver' in window))return;
  const v=home();if(!v)return;
  const list=$$('.hero,.home-section,.rail-section',v).filter(e=>!e.classList.contains('m-reveal'));
  if(!list.length)return;
  let io;
  try{
    io=new IntersectionObserver(rs=>rs.forEach(r=>{if(r.isIntersecting){r.target.classList.add('is-in');io.unobserve(r.target)}}),{threshold:.1,rootMargin:'0px 0px -6% 0px'});
    list.forEach((e,i)=>{e.classList.add('m-reveal');e.style.setProperty('--m-delay',i%3*60+'ms');io.observe(e)});
  }catch(e){list.forEach(e=>e.classList.remove('m-reveal'))}
  setTimeout(()=>{if(!$('.m-reveal.is-in'))revealAll()},2000);
}

function onScroll(){
  if(tick)return;
  tick=requestAnimationFrame(()=>{
    tick=0;
    const max=Math.max(1,R.scrollHeight-innerHeight),p=Math.min(1,Math.max(0,scrollY/max));
    R.style.setProperty('--m-scroll',p.toFixed(4));
    emit(p);syncDock();
  });
}

const SC=[['.hero','01','回忆'],['.home-section.schedule-preview','02','课程'],['.ask-section','03','提问']];
/* 判定线取固定栏下沿：桌面浮动顶栏 110px、窄屏吸顶栏 70px */
const probeY=()=>innerWidth<=1024?71:111;
function buildDock(){
  if(!home()||dock)return;
  dock=D.createElement('nav');
  dock.className='m-dock';dock.setAttribute('aria-label','首页学习阶段');
  dock.innerHTML=SC.map(s=>'<button type="button" aria-label="'+s[2]+'" data-m="'+s[0]+'"><i>'+s[1]+'</i><span>'+s[2]+'</span></button>').join('')+'<span class="m-dock-line"><i></i></span>';
  dock.onclick=e=>{
    const b=e.target.closest('[data-m]');
    if(!b)return;
    const behavior=RM.matches?'auto':'smooth';
    if(b.dataset.m==='.hero'){scrollTo({top:0,left:0,behavior});return}
    const el=$(b.dataset.m);
    if(el)el.scrollIntoView({behavior,block:'start'});
  };
  D.body.append(dock);
}
function syncDock(){
  if(!dock)return;
  const v=home(),max=Math.max(1,R.scrollHeight-innerHeight);
  const on=!!v&&v.classList.contains('active')&&!v.hidden&&scrollY>160;
  dock.classList.toggle('is-on',on);
  dock.style.setProperty('--m-prog',Math.min(1,scrollY/max).toFixed(3));
  if(!on)return;
  let k=0;
  if(R.scrollHeight-innerHeight-scrollY<2)k=SC.length-1;
  else{const p=probeY();SC.forEach((s,i)=>{const el=$(s[0]);if(el&&el.getBoundingClientRect().top<=p)k=i})}
  $$('button',dock).forEach((b,i)=>{
    b.classList.toggle('is-active',i===k);
    if(i===k)b.setAttribute('aria-current','step');else b.removeAttribute('aria-current');
  });
}

function moveCap(){
  const a=cap&&nav&&$('.nav-item.active',nav);
  if(!a||!a.offsetWidth)return;
  cap.style.setProperty('--m-x',a.offsetLeft+'px');
  cap.style.setProperty('--m-y',a.offsetTop+'px');
  cap.style.setProperty('--m-w',a.offsetWidth+'px');
  cap.style.setProperty('--m-h',a.offsetHeight+'px');
}
function setupCap(){
  nav=$('.main-nav');if(!nav)return;
  cap=D.createElement('span');cap.className='m-capsule';cap.setAttribute('aria-hidden','true');
  nav.prepend(cap);nav.classList.add('m-nav');
  moveCap();
  try{new MutationObserver(moveCap).observe(nav,{subtree:true,attributes:true,attributeFilter:['class','hidden']})}catch(e){}
  try{const ro=new ResizeObserver(moveCap);ro.observe(nav);$$('.nav-item',nav).forEach(b=>ro.observe(b))}catch(e){}
  addEventListener('resize',moveCap,{passive:true});
  setTimeout(()=>{moveCap();cap.classList.add('is-ready')},150);
  if(D.fonts&&D.fonts.ready)try{D.fonts.ready.then(moveCap)}catch(e){}
}
function route(){
  const v=$$('.view').find(x=>x.classList.contains('active')&&!x.hidden),n=v?v.dataset.view:'';
  if(n==='home'&&last&&last!=='home')revealAll();
  last=n;moveCap();syncDock();
  emit(Math.min(1,scrollY/Math.max(1,R.scrollHeight-innerHeight)));
}

function setupGlow(){
  if(RM.matches||!matchMedia('(pointer:fine)').matches)return;
  const SEL=GLOW_SEL;
  let x=0,y=0,f=0;
  const paint=()=>{
    f=0;
    $$('button').forEach(b=>{
      if(!b.matches(SEL)||b.closest('dialog,.m-intro'))return;
      const r=b.getBoundingClientRect();
      if(r.bottom<-20||r.top>innerHeight+20)return;
      const dx=Math.max(r.left-x,0,x-r.right),dy=Math.max(r.top-y,0,y-r.bottom),d=Math.hypot(dx,dy);
      b.classList.add('m-glow');
      b.style.setProperty('--m-o',d<56?(1-d/56).toFixed(2):0);
      if(d<56){b.style.setProperty('--m-mx',(x-r.left).toFixed(0)+'px');b.style.setProperty('--m-my',(y-r.top).toFixed(0)+'px')}
    });
  };
  addEventListener('pointermove',e=>{if($('.m-intro'))return;x=e.clientX;y=e.clientY;if(!f)f=requestAnimationFrame(paint)},{passive:true});
  D.addEventListener('pointerleave',()=>$$('.m-glow').forEach(b=>b.style.setProperty('--m-o',0)));
}

function boot(){
  setupCap();buildDock();setupReveal();setupGlow();addReplay();showIntro(false);
  addEventListener('scroll',onScroll,{passive:true});
  addEventListener('resize',onScroll,{passive:true});
  addEventListener('hashchange',route);addEventListener('popstate',route);
  /* 与 setupGlow 同一白名单：不碰 #sidebar-scrim、.m-replay 及 dialog 内控件 */
  D.addEventListener('pointerdown',e=>{
    const b=e.target.closest(GLOW_SEL);
    if(!b||b.closest('.m-intro,dialog,#sidebar-scrim,.m-replay'))return;
    b.classList.add('m-glow');
  },{passive:true});
  try{
    const mo=new MutationObserver(route);
    $$('.view').forEach(v=>mo.observe(v,{attributes:true,attributeFilter:['class','hidden']}));
  }catch(e){}
  onScroll();route();
}
try{
  if(D.readyState==='loading')D.addEventListener('DOMContentLoaded',boot,{once:true});
  else boot();
}catch(e){revealAll()}
addEventListener('error',()=>{try{revealAll()}catch(e){}});

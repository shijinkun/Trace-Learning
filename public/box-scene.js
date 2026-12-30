import { createTearGesture } from './box-gesture.js';
import { carton, cardBack } from './box-art.js';
import { createSparkles } from './box-sparkles.js';

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function nightSky() {
  const sky = document.createElement('div');
  sky.className = 'bx-night';
  sky.setAttribute('aria-hidden', 'true');
  let seed = 427;
  const position = () => ((seed = seed * 16807 % 2147483647) / 2147483647 * 97 + 1).toFixed(2);
  for (let i=1; i<=39; i++) {
    const star = document.createElement('i');
    star.style.cssText = 'left:'+ position() +'%;top:'+ position() +'%;--sz:'+ (i%6 ? 2 : 9) +'px;animation-delay:-'+ (i%15*.29) +'s';
    sky.append(star);
  }
  return sky;
}

export function rewardCard(item, number, artwork) {
  const card = document.createElement('div');
  card.className = 'bx-flight';
  card.innerHTML = '<div class="bx-spin"><div class="bx-card-back" aria-hidden="true">' + cardBack() +
    '</div><div class="bx-card-front"><div class="bx-index"><span></span><i></i></div><div class="bx-portrait"></div>' +
    '<div class="bx-name"><p></p><h2></h2></div></div></div>';
  card.querySelector('.bx-index span').textContent = 'Nº ' + String(number).padStart(2, '0');
  card.querySelector('.bx-index i').textContent = {常见:'✦',稀有:'✦ ✦',典藏:'✦ ✦ ✦'}[item.rarity];
  card.querySelector('.bx-name p').textContent = item.series + '  ·  ' + item.rarity;
  card.querySelector('h2').textContent = item.name;
  card.querySelector('.bx-portrait').append(artwork);

  const front = card.querySelector('.bx-card-front');
  card.addEventListener('pointermove', e => {
    if (reduced() || !card.closest('.is-unveiled')) return;
    const r = card.getBoundingClientRect();
    const x = Math.min(1,Math.max(0,(e.clientX-r.left)/r.width));
    const y = Math.min(1,Math.max(0,(e.clientY-r.top)/r.height));
    front.style.setProperty('--gx', (x*100)+'%');
    front.style.setProperty('--gy', (y*100)+'%');
    front.style.setProperty('--rx', (6-y*12)+'deg');
    front.style.setProperty('--ry', (x*15-7.5)+'deg');
  });
  const idle = () => front.removeAttribute('style');
  for (const event of ['pointerleave','pointercancel','pointerup']) card.addEventListener(event,idle);
  return card;
}

export function stageFor(scene) {
  const stage = document.createElement('div');
  stage.className = 'bx-stage';
  stage.innerHTML = '<div class="bx-rings" aria-hidden="true"><i></i><i></i><i></i></div><div class="bx-aura"></div><div class="bx-rays"></div>';
  const canvas = document.createElement('canvas');
  canvas.className = 'bx-particles';
  canvas.setAttribute('aria-hidden','true');
  scene.append(stage, canvas);
  const sparks = createSparkles(canvas);
  const timers = [];
  const later = (fn, ms) => timers.push(setTimeout(fn,ms));
  let stopped = false;
  function destroy() {
    stopped = true;
    timers.forEach(clearTimeout);
    sparks.destroy();
  }

  function unveil(card, rarity, complete, animate = true) {
    scene.dataset.rarity = rarity;
    if (animate && !reduced() && rarity !== '常见') {
      const gleam = document.createElement('div');
      gleam.className = 'bx-gleam';
      gleam.setAttribute('aria-hidden','true');
      const count = rarity === '典藏' ? 16 : 8;
      for (let i=0; i<count; i++) {
        const spark = document.createElement('i');
        spark.style.setProperty('--angle', (i*360/count+11)+'deg');
        gleam.append(spark);
      }
      stage.append(gleam);
    }
    stage.append(card);
    card.setAttribute('aria-hidden','true');
    function finish() {
      if (stopped) return;
      stage.querySelector('.bx-carton')?.remove();
      scene.classList.add('is-unveiled');
      scene.classList.remove('is-waiting');
      card.removeAttribute('aria-hidden');
      complete();
    }
    if (!animate || reduced()) {
      finish();
      return;
    }
    scene.classList.add('is-revealing','is-waiting');
    later(() => sparks.burst(rarity), 1330);
    later(finish, 2020);
  }

  function wrap(onTear) {
    const box = carton('open');
    const strip = document.createElement('button');
    strip.className = 'bb-btn bx-strip';
    strip.type = 'button';
    strip.setAttribute('aria-label','向右撕开盲盒');
    strip.innerHTML = '<span class="bx-paper"><span>向右撕开</span><i>› › ›</i></span>' +
      '<b class="bx-tab" aria-hidden="true"><svg viewBox="0 0 20 16"><path d="M3 8h13m-6-6 6 6-6 6" /></svg></b>';
    box.querySelector('.bx-solid').append(strip);
    stage.append(box);
    const threshold = .67;
    const gesture = createTearGesture({ threshold });
    let locked = false;
    function progress(amount) {
      box.style.setProperty('--pull', (amount*100)+'%');
      box.style.setProperty('--bend', (amount*6)+'deg');
      box.style.setProperty('--light', String(amount));
    }
    function reset() {
      box.classList.remove('is-dragging','is-loose');
      progress(0);
      locked = false;
      strip.disabled = false;
    }
    function tear() {
      if (locked || stopped) return;
      locked = true;
      box.classList.remove('is-dragging');
      box.classList.add('is-loose');
      progress(1);
      strip.disabled = true;
      onTear(reset);
    }
    strip.addEventListener('pointerdown', e => {
      if (locked || e.button !== 0 || !e.isPrimary) return;
      if (!gesture.start(e.pointerId,e.clientX,strip.getBoundingClientRect().width)) return;
      strip.setPointerCapture(e.pointerId);
      box.classList.add('is-dragging');
    });
    function end(e) {
      const outcome = gesture.end(e.pointerId,e.clientX);
      if (outcome === 'open' || outcome === 'tap') tear();
      else if (outcome === 'reset') reset();
    }
    strip.addEventListener('pointermove', e => {
      const p = gesture.move(e.pointerId, e.clientX);
      if (p === null || locked) return;
      if (p >= threshold) { end(e); return; }
      progress(p);
    });
    strip.addEventListener('pointerup',end);
    for (const type of ['pointercancel','lostpointercapture']) {
      strip.addEventListener(type, e => { if (gesture.cancel(e.pointerId) && !locked) reset(); });
    }
    // 指针由 pointerup 处理。键盘和辅助技术的 click 没有点击次数。
    strip.addEventListener('click', e => { if (!e.detail) tear(); });
    return strip;
  }
  return { wrap, unveil, destroy };
}

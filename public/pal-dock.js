import { avoidComposer, constrainPosition, relativePosition, restorePosition } from './pal-position.js';
import { avatar, bindChatKeys, renderConversation } from './pal-conversation.js';
import { modelName } from './model-modes.js';

const preference = 'trace:pal:position:v1';
const viewport = () => ({ width: document.documentElement.clientWidth, height: window.innerHeight });
const size = node => ({ width: node.offsetWidth, height: node.offsetHeight });
function place(node, point) {
  node.style.left = Math.round(point.x) + 'px';
  node.style.top = Math.round(point.y) + 'px';
}

export function createPalDock({ getView, ask, addMaterial, composer }) {
  const dock = document.createElement('aside');
  dock.className = 'pd-root';
  dock.setAttribute('aria-label', '随身学习伙伴');
  // 仅包含固定控件。自定义伙伴、提问与资料名均用 DOM 属性填入。
  dock.innerHTML = `
    <div class="pd-float" hidden>
      <button type="button" class="pd-toggle" aria-expanded="false" aria-controls="pd-panel" aria-describedby="pd-how">
        <span class="pd-face"></span>
        <span class="pd-chip"><svg aria-hidden="true"><use href="#i-message"/></svg><span></span></span>
      </button>
      <button type="button" class="pd-hide" title="收起伙伴" aria-label="收起伙伴">−</button>
      <span class="pd-sr" id="pd-how">点按提问。按住拖动或使用方向键调整位置。</span>
    </div>
    <section id="pd-panel" class="pd-panel" role="dialog" aria-labelledby="pd-name" hidden>
      <header>
        <span class="pd-head-face"></span>
        <div><h2 id="pd-name"></h2><p class="pd-mode"></p></div>
        <button type="button" class="pd-reset" title="恢复右侧位置" aria-label="恢复伙伴位置"><svg aria-hidden="true"><use href="#i-target"/></svg></button>
        <button type="button" class="pd-close" aria-label="关闭伙伴对话"><svg aria-hidden="true"><use href="#i-close"/></svg></button>
      </header>
      <div class="pd-feed" aria-live="polite" tabindex="0" aria-label="最近的伙伴对话"></div>
      <form class="pd-composer">
        <select aria-label="伙伴问答范围"></select>
        <div class="pd-input">
          <textarea required rows="2" maxlength="300" enterkeyhint="send" aria-label="向伙伴提问"></textarea>
          <button type="submit" aria-label="发送给伙伴"><svg aria-hidden="true"><use href="#i-send"/></svg></button>
        </div>
        <p class="pd-notice"></p>
      </form>
      <button type="button" class="pd-add">添加学习资料</button>
    </section>`;
  const $ = selector => dock.querySelector(selector);
  const anchor = $('.pd-float'), toggle = $('.pd-toggle'), panel = $('.pd-panel');
  const feed = $('.pd-feed'), input = $('textarea'), scope = $('select');
  const form = $('form'), submit = $('[type="submit"]');
  let relative = null, mini = false, drag = null, skipClick = false;
  let appearance = null, outfit = null, lastMessage = null, oldPending = '';
  try {
    const pref = JSON.parse(localStorage.getItem(preference));
    relative = pref?.position || null;
    mini = pref?.mini === true;
  } catch { /* 浏览器可禁止存储。 */ }
  function remember() {
    try { localStorage.setItem(preference, JSON.stringify({ position: relative, mini })); } catch {}
  }
  function alignPanel() {
    if (panel.hidden) return;
    const rect = anchor.getBoundingClientRect();
    const box = size(panel);
    const screen = viewport();
    const gap = 10;
    const vv = window.visualViewport;
    const visibleHeight = Math.min(screen.height, vv?.height ?? screen.height);
    panel.style.maxHeight = Math.max(120, visibleHeight - 24) + 'px';
    box.height = panel.offsetHeight;
    const left = rect.left - box.width - gap;
    const right = rect.right + gap;
    const x = left >= 12 ? left : right + box.width + 12 <= screen.width ? right : (screen.width - box.width) / 2;
    const y = screen.width < box.width + rect.width + 40
      ? visibleHeight - box.height - 12 : rect.bottom - box.height;
    const point = constrainPosition({x,y}, {...screen, height:visibleHeight}, box);
    point.y += vv?.offsetTop || 0;
    place(panel, point);
  }
  function layout() {
    if (anchor.hidden || drag) return;
    const screen = viewport(), box = size(anchor);
    const preferred = restorePosition(relative || {x:1,y:0.72}, screen, box);
    place(anchor, avoidComposer(preferred, screen, box, composer?.getBoundingClientRect()));
    alignPanel();
  }
  function move(next) {
    const screen = viewport(), box = size(anchor);
    const point = constrainPosition(next, screen, box);
    relative = relativePosition(point, screen, box);
    place(anchor, point);
    alignPanel();
  }
  function close(focus = false) {
    if (panel.hidden) return;
    panel.hidden = true;
    toggle.setAttribute('aria-expanded', 'false');
    if (focus) toggle.focus({preventScroll:true});
  }
  function sync(resetScroll = false) {
    const view = getView();
    const name = view.appearance.name;
    if (view.appearance !== appearance || view.outfit !== outfit) {
      appearance = view.appearance;
      outfit = view.outfit;
      $('.pd-face').replaceChildren(avatar(appearance, outfit, 76));
      $('.pd-head-face').replaceChildren(avatar(appearance, outfit, 48));
      $('#pd-name').textContent = name;
      $('.pd-chip span').textContent = '问' + name;
      input.placeholder = '问问' + name + '…';
    }
    toggle.title = mini ? '展开伙伴对话' : '点按和' + name + '对话，按住可拖动';
    toggle.setAttribute('aria-label', mini ? '展开伙伴对话' : '和' + name + '对话');
    anchor.classList.toggle('pd-mini', mini);
    layout();
    if (panel.hidden) return;
    const latest = view.chats.at(-1)?.id;
    const changed = resetScroll || latest !== lastMessage || view.pending !== oldPending;
    const previousTop = feed.scrollTop;
    renderConversation(feed, {...view, compact:true});
    const value = scope.value;
    scope.replaceChildren(new Option('自动参考相关资料', 'all'), ...view.materials.map(m => new Option(m.title,m.id)));
    if (view.materials.some(m => m.id === value)) scope.value = value;
    submit.disabled = Boolean(view.pending);
    scope.hidden = !view.materials.length;
    $('.pd-add').hidden = true;
    $('.pd-mode').textContent = view.mode === 'local' ? '本地模式' : '伙伴对话 · ' + modelName(view.mode);
    $('.pd-notice').textContent = view.mode === 'local' ? '本地模式 · 可查资料和获取简单建议' :
      (view.materials.length ? '问题和匹配到的资料片段将发送给' : '问题将发送给') + modelName(view.mode);
    alignPanel();
    feed.scrollTop = changed ? feed.scrollHeight : previousTop;
    lastMessage = latest;
    oldPending = view.pending;
  }
  function open() {
    if (mini) { mini = false; remember(); }
    panel.hidden = false;
    toggle.setAttribute('aria-expanded', 'true');
    sync(true);
    layout();
    (form.hidden ? $('.pd-add') : input).focus({preventScroll:true});
  }
  toggle.addEventListener('click', event => {
    if (skipClick && event.detail) { skipClick = false; return; }
    if (panel.hidden) open(); else close(true);
  });
  toggle.addEventListener('pointerdown', event => {
    if (event.button !== 0 || !event.isPrimary) return;
    const rect = anchor.getBoundingClientRect();
    drag = {id:event.pointerId, x:event.clientX, y:event.clientY, left:rect.left, top:rect.top};
    skipClick = false;
    toggle.setPointerCapture(event.pointerId);
  });
  toggle.addEventListener('pointermove', event => {
    if (event.pointerId !== drag?.id) return;
    const dx = event.clientX-drag.x, dy = event.clientY-drag.y;
    if (!skipClick && Math.hypot(dx,dy) < 5) return;
    skipClick = true;
    anchor.classList.add('pd-moving');
    move({x:drag.left+dx,y:drag.top+dy});
  });
  for (const type of ['pointerup','lostpointercapture','pointercancel']) {
    toggle.addEventListener(type, event => {
      if (event.pointerId !== drag?.id) return;
      drag = null;
      anchor.classList.remove('pd-moving');
      if (skipClick) { remember(); layout(); }
    });
  }
  toggle.addEventListener('keydown', event => {
    const delta = {ArrowUp:[0,-1], ArrowDown:[0,1], ArrowLeft:[-1,0], ArrowRight:[1,0]}[event.key];
    if (!delta) return;
    event.preventDefault();
    const rect = anchor.getBoundingClientRect(), step = event.shiftKey ? 48 : 16;
    move({ x:rect.left + delta[0]*step, y:rect.top + delta[1]*step });
    remember();
  });
  $('.pd-hide').onclick = () => { close(); mini = true; remember(); sync(); layout(); toggle.focus({preventScroll:true}); };
  $('.pd-close').onclick = () => close(true);
  $('.pd-reset').onclick = () => { relative = null; remember(); layout(); };
  $('.pd-add').onclick = () => { close(); addMaterial(); };
  form.addEventListener('submit', event => {
    event.preventDefault();
    if (input.value.trim()) ask(input, scope.value);
  });
  bindChatKeys(input, submit);
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && !panel.hidden && !document.querySelector('dialog[open]')) close(true);
  });
  document.addEventListener('pointerdown', e => {
    if (!panel.hidden && !dock.contains(e.target) && !document.querySelector('dialog[open]')) close();
  });
  window.addEventListener('resize',layout);
  window.addEventListener('scroll', layout, {passive:true});
  if ('ResizeObserver' in window) {
    const observer = new ResizeObserver(layout);
    observer.observe(anchor);
    if (composer) observer.observe(composer);
  }
  window.visualViewport?.addEventListener('resize',alignPanel);
  document.body.append(dock);
  sync();
  anchor.hidden = false;
  layout();
  return { sync, close };
}

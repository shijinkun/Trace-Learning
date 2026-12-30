import { singleFlight } from './box-gesture.js';
import { carton } from './box-art.js';
import { nightSky, rewardCard, stageFor } from './box-scene.js';
import { OUTFITS, outfitById } from './outfit-catalog.js';
import { outfitMarkup } from './outfit-art.js';

const series = [...new Set(OUTFITS.map(item => item.series))];
const node = (tag, css, text) => {
  const el = document.createElement(tag);
  el.className = css;
  if (text !== undefined) el.textContent = text;
  return el;
};
function button(text, css, handler) {
  const el = node('button', 'bb-btn ' + css, text);
  el.type = 'button';
  if (handler) el.addEventListener('click', handler);
  return el;
}
function pal(id, appearance) {
  const el = document.createElement('trace-pal');
  el.setAttribute('static', '');
  el.setAttribute('aria-hidden', 'true');
  el.setAttribute('outfit', id);
  if (appearance) el.appearance = appearance;
  return el;
}

// 图鉴与奖品共用同一份手绘稿。只读取目录内的 ID，给各副本独立的渐变名。
const boundsById = new Map();
function accessory(item, slot) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', 'true');
  svg.dataset.art = item.id;
  svg.setAttribute('viewBox', boundsById.get(item.id) || '0 0 240 240');
  svg.innerHTML = outfitMarkup(item.id).replaceAll('wear-', 'bb-' + slot + '-' + item.id + '-');
  return svg;
}

function fitArt(container) {
  if (!container.getClientRects().length) return;
  const pictures = [...container.querySelectorAll('svg[data-art]')];
  for (const svg of pictures) {
    if (boundsById.has(svg.dataset.art)) continue;
    const { x, y, width, height } = svg.getBBox();
    if (!width || !height) continue;
    const margin = Math.max(5, Math.max(width, height) * 0.14);
    boundsById.set(svg.dataset.art, [x-margin, y-margin, width+2*margin, height+2*margin].join(' '));
  }
  for (const svg of pictures) {
    const box = boundsById.get(svg.dataset.art);
    if (box) svg.setAttribute('viewBox', box);
  }
}

export function createBlindBox({ root, getState, getAppearance, onOpen, onWear, notify }) {
  let selected = null, scene = null, busy = false, returnTo = null;
  let demoTier = '典藏';
  const dialog = node('dialog','bb-modal');
  dialog.setAttribute('aria-label','伙伴装扮');
  document.body.append(dialog);
  const close = () => { if (!busy) dialog.close(); };
  const claim = singleFlight(onOpen);
  const wear = singleFlight(onWear);
  dialog.addEventListener('cancel', e => { if (busy) e.preventDefault(); });
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    scene?.destroy();
    scene = null;
    dialog.replaceChildren();
    const previous = returnTo;
    returnTo = null;
    const visible = el => el && !el.disabled && el.getClientRects().length;
    const next = [previous, root.querySelector('.bb-launch'), root.querySelector('.bb-tab[aria-pressed=true]'),
      document.querySelector('.nav-item[aria-current=page]')].find(visible);
    next?.focus({preventScroll:true});
  });

  function createScene() {
    scene?.destroy();
    const wrap = node('div','bx-wrap');
    const dismiss = button('×','bb-dismiss',close);
    dismiss.setAttribute('aria-label','关闭弹窗');
    const header = node('div','bx-header');
    const kicker = node('div','bx-kicker');
    const title = node('h2','bx-title');
    const footer = node('div','bx-footer');
    const message = node('div','bx-message');
    title.setAttribute('aria-live','polite');
    message.setAttribute('role','status');
    header.append(kicker,title);
    wrap.append(nightSky(), dismiss, header);
    const animation = stageFor(wrap);
    wrap.append(footer,message);
    dialog.replaceChildren(wrap);
    if (!dialog.open) {
      returnTo = document.activeElement;
      dialog.showModal();
    }
    scene = {wrap,kicker,title,footer,message,dismiss,wrapBox:animation.wrap,unveil:animation.unveil,destroy:animation.destroy};
    return scene;
  }
  function saving(value) {
    busy = value;
    dialog.setAttribute('aria-busy', String(value));
    scene.dismiss.disabled = value;
    for (const el of scene.footer.querySelectorAll('button')) el.disabled = value;
  }

  function showItem(item, activeScene = null, demo = false) {
    const fresh = !!activeScene;
    const ui = activeScene || createScene();
    const {equipped, unlocked} = getState();
    const current = equipped === item.id;
    const portrait = () => pal(item.id, getAppearance());
    const artwork = () => accessory(item,'prize');
    const card = rewardCard(item, OUTFITS.indexOf(outfitById(item.id))+1, fresh ? artwork() : portrait());
    const picture = card.querySelector('.bx-portrait');
    let trying = !fresh;
    const alternate = button(trying ? '看装扮' : '试穿', 'bb-ghost', () => {
      trying = !trying;
      picture.replaceChildren(trying ? portrait() : artwork());
      if (!trying) fitArt(picture);
      alternate.textContent = trying ? '看装扮' : '试穿';
      ui.title.textContent = trying ? getAppearance().name + '的试穿效果' : '装扮特写';
    });
    const apply = button(demo ? '再看一次' : current ? '恢复原貌' : '立即穿戴', 'bb-accent', async () => {
      if (busy) return;
      if (demo) { openScene(true); return; }
      ui.message.textContent = '';
      saving(true);
      try {
        await wear(current ? 'none' : item.id);
      } catch (error) {
        saving(false);
        ui.message.textContent = error?.message || '穿戴未保存，请重试。';
        return;
      }
      saving(false);
      close();
      render();
    });
    const actions = node('div','bx-actions');
    actions.append(alternate, apply, button(demo ? '结束预览' : fresh ? '收下' : '关闭','bb-ghost',close));
    ui.message.textContent = '';
    if (fresh) {
      ui.title.textContent = '即将揭晓';
      ui.footer.replaceChildren(node('span','bx-hint',demo ? '预览中 · 不消耗次数' : '正在打开盲盒…'));
    }
    ui.unveil(card, item.rarity, () => {
      ui.kicker.textContent = demo ? '动画预览' : fresh ? '装扮盲盒' : '伙伴试衣镜';
      ui.title.textContent = fresh ? (demo ? '装扮展示' : '获得新装扮') : getAppearance().name + '的试穿效果';
      const sub = node('span','bx-hint', demo ? '预览不会消耗次数或解锁装扮' : '已收集 ' + unlocked.length + ' / ' + OUTFITS.length);
      ui.footer.replaceChildren(actions,sub);
      if (fresh) fitArt(picture);
      alternate.focus({preventScroll:true});
    }, fresh);
    if (fresh) fitArt(picture);
  }

  function openScene(demo) {
    if (busy || (dialog.open && !demo)) return;
    const { available, unlocked } = getState();
    if (!demo && !available) {
      notify?.(unlocked.length >= OUTFITS.length ? '已集齐全部装扮。' : '完成一条新计划，就能获得一次开盒机会。');
      return;
    }
    const ui = createScene();
    ui.kicker.textContent = demo ? '动画预览' : '装扮盲盒';
    ui.title.textContent = demo ? '试试三种开盒效果' : '给' + getAppearance().name + '拆份惊喜';
    if (demo) {
      const tiers = node('div','bx-tiers');
      ui.wrap.dataset.rarity = demoTier;
      for (const rarity of ['常见','稀有','典藏']) {
        const choose = button(rarity,'bx-tier',() => {
          demoTier = rarity;
          ui.wrap.dataset.rarity = rarity;
          for (const el of tiers.children) el.setAttribute('aria-pressed',String(el === choose));
        });
        choose.setAttribute('aria-pressed',String(demoTier === rarity));
        tiers.append(choose);
      }
      ui.footer.append(tiers,node('span','bx-hint','点按封条或向右撕开 · 不消耗次数'));
    } else {
      ui.footer.append(node('p','bx-guide','按住封条向右撕，也可以直接点开'),
        node('span','bx-hint','剩余 ' + available + ' 次  ·  每次获得一款新装扮'));
    }
    let committed = false;
    const seal = ui.wrapBox(async reset => {
      if (committed || busy || !dialog.open) return;
      ui.message.textContent = '';
      saving(true);
      let prize;
      try {
        prize = demo ? OUTFITS.find(o => o.rarity === demoTier) : await claim();
        if (!outfitById(prize?.id)) throw new Error('暂时没有收到装扮，请稍后重试。');
      } catch (error) {
        saving(false);
        reset();
        ui.message.textContent = error?.message || '未能保存，请重新撕开。';
        seal.focus({preventScroll:true});
        return;
      }
      committed = true;
      saving(false);
      if (!demo) {
        selected = Math.max(0, series.indexOf(prize.series));
        render();
      }
      // 已保存的结果独立于动画。退出对话框后仍能在图鉴中找到。
      ui.dismiss.focus({preventScroll:true});
      showItem(prize,ui,demo);
    });
    seal.focus({preventScroll:true});
  }
  function open() { openScene(false); }

  function render() {
    const { unlocked, equipped, available } = getState();
    const owned = new Set(unlocked);
    const focusItem = outfitById(equipped) || outfitById(unlocked.at(-1));
    const shown = selected ?? Math.max(0, series.indexOf(focusItem?.series));
    const complete = owned.size >= OUTFITS.length;
    const section = node('section', 'bb-panel');
    const header = node('div', 'bb-banner');
    const intro = node('div', 'bb-intro');
    const title = node('h2', 'bb-heading', '装扮盲盒');
    const text = node('p', 'bb-description', '五个系列，50 款装扮，每次都能拆到新款。');
    const launch = button(complete ? '已集齐全部装扮' : '拆盲盒 · 剩余 ' + available + ' 次', 'bb-accent bb-launch', open);
    launch.disabled = complete || available < 1;
    const controls = node('div','bb-options');
    const preview = button('预览动画','bb-preview',() => openScene(true));
    controls.append(launch,preview);
    intro.append(title,text,controls);
    const mini = carton('hero');
    const strip = node('div','bx-sample');
    mini.querySelector('.bx-solid').append(strip);
    header.append(nightSky(),intro,mini);
    const subhead = node('div', 'bb-heading-row');
    subhead.append(node('h3', 'bb-heading', '装扮图鉴'), node('span', 'bb-total', '已收集 ' + owned.size + ' / ' + OUTFITS.length));
    const tabs = node('div', 'bb-tabs');
    const grid = node('div', 'bb-grid');
    series.forEach((name, index) => {
      const tab = button(name, 'bb-tab', () => {
        selected = index;
        render();
        root.querySelectorAll('.bb-tab')[selected]?.focus({ preventScroll: true });
      });
      tab.setAttribute('aria-pressed', String(index === shown));
      tabs.append(tab);
    });
    for (const item of OUTFITS.filter(entry => entry.series === series[shown])) {
      const locked = !owned.has(item.id);
      const active = equipped === item.id;
      const card = button('', 'bb-card', () => showItem(item));
      card.disabled = locked;
      card.dataset.outfitId = item.id;
      card.dataset.rarity = item.rarity;
      card.setAttribute('aria-label', item.name + '，' + item.rarity + (locked ? '，未获得' : active ? '，穿戴中' : '，试穿'));
      const art = node('span', 'bb-art');
      art.append(accessory(item, 'card'));
      card.append(art, node('strong', '', item.name), node('span', 'bb-rarity', item.rarity));
      if (active) card.append(node('span', 'bb-current', '穿戴中'));
      grid.append(card);
    }
    section.append(header, subhead, tabs, grid);
    root.replaceChildren(section);
    fitArt(grid);
  }

  return { render, open };
}

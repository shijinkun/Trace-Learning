import { safeImage } from './pal-model.js';
import { outfitMarkup } from './outfit-art.js';

// 一个身体裁切区，所有表情、手脚和装扮共享同一组锚点。
export const PAL_BODY_PATHS = Object.freeze({
  round: 'M120 32a84 84 0 1 1 0 168a84 84 0 1 1 0-168Z',
  drop: 'M120 32C133 32 143 44 161 60C187 83 204 103 204 130C204 173 168 200 120 200S36 173 36 130C36 103 53 83 79 60C97 44 107 32 120 32Z',
  square: 'M120 32C185 32 204 51 204 116S185 200 120 200S36 181 36 116S55 32 120 32Z'
});

const template = document.createElement('template');
// 此处只包含内置矢量图。用户图案由 appearance 单独设置在 image 节点上。
template.innerHTML = `
<div class="stage">
<svg viewBox="0 0 240 240" width="100%" height="100%" aria-hidden="true" focusable="false" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <path id="body-outline"/>
    <clipPath id="body-cut"><use href="#body-outline"/></clipPath>
    <radialGradient id="pearl" cx=".32" cy=".18" r=".89">
      <stop stop-color="#fff"/>
      <stop offset=".19" stop-color="#effdff"/>
      <stop offset=".44" stop-color="#c6f2ff"/>
      <stop offset=".7" stop-color="#9dd4ff"/>
      <stop offset=".88" stop-color="#909cf6"/>
      <stop offset="1" stop-color="#c7c6ff"/>
    </radialGradient>
    <radialGradient id="edge-light" cx=".5" cy=".51" r=".55">
      <stop offset=".65" stop-color="#fff" stop-opacity="0"/>
      <stop offset=".83" stop-color="#91a9ff" stop-opacity=".08"/>
      <stop offset=".94" stop-color="#dcf9ff" stop-opacity=".59"/>
      <stop offset="1" stop-color="#fff" stop-opacity=".94"/>
    </radialGradient>
    <linearGradient id="rim" x1=".23" y1="0" x2=".8" y2="1">
      <stop stop-color="#fff"/>
      <stop offset=".27" stop-color="#fff" stop-opacity=".53"/>
      <stop offset=".56" stop-color="#7da9ec" stop-opacity=".5"/>
      <stop offset=".8" stop-color="#b0aaff"/>
      <stop offset="1" stop-color="#fff"/>
    </linearGradient>
    <linearGradient id="glaze" x1=".35" y1=".05" x2=".55" y2=".98">
      <stop stop-color="white" stop-opacity=".92"/>
      <stop offset="1" stop-color="white" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="light-band" x2="1" y2=".3">
      <stop stop-color="#cdffff" stop-opacity="0"/>
      <stop offset=".26" stop-color="#cfffff" stop-opacity=".95"/>
      <stop offset=".67" stop-color="#fff"/>
      <stop offset="1" stop-color="#ffdfff" stop-opacity="0"/>
    </linearGradient>
    <radialGradient id="aqua">
      <stop stop-color="#6ffffa"/>
      <stop offset="1" stop-color="#72fff6" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="violet">
      <stop stop-color="#dfbcff"/>
      <stop offset="1" stop-color="#c1a0ff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="veil">
      <stop stop-color="#fff" stop-opacity=".68"/>
      <stop offset=".57" stop-color="#f2faff" stop-opacity=".56"/>
      <stop offset="1" stop-color="#ecfaff" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="limb" cx=".34" cy=".17" r=".91">
      <stop stop-color="#fff"/>
      <stop offset=".4" stop-color="#ddf9ff"/>
      <stop offset=".73" stop-color="#9fd5ff"/>
      <stop offset=".9" stop-color="#a2aefa"/>
      <stop offset="1" stop-color="#e0dfff"/>
    </radialGradient>
    <radialGradient id="ground">
      <stop stop-color="#5055a2" stop-opacity=".35"/>
      <stop offset="1" stop-color="#687ddd" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="cheek">
      <stop stop-color="#ff8caa" stop-opacity=".9"/>
      <stop offset=".56" stop-color="#ffa4b9" stop-opacity=".72"/>
      <stop offset="1" stop-color="#ffb8c8" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="eye" x2=".16" y2="1">
      <stop stop-color="#323553"/>
      <stop offset=".28" stop-color="#11152c"/>
      <stop offset=".65" stop-color="#151c34"/>
      <stop offset="1" stop-color="#52689c"/>
    </linearGradient>
    <path id="star" d="M0-9Q1-1 8 0Q1 1 0 9Q-1 1-8 0Q-1-1 0-9Z"/>
    <g id="foot">
      <path d="M63 201C63 184 80 176 94 183C105 189 111 203 104 210C97 218 65 217 63 201Z" fill="url(#limb)" stroke="#849bdd" stroke-width="1.7"/>
      <path d="M70 201Q72 209 87 210" fill="none" stroke="#fff" stroke-opacity=".72" stroke-width="2.6" stroke-linecap="round"/>
    </g>
    <g id="hand">
      <path d="M52 122C42 118 29 123 22 134C15 145 18 155 28 158C40 162 55 151 59 137C61 131 58 125 52 122Z" fill="url(#limb)" stroke="#839de2" stroke-width="1.65"/>
      <path d="M27 139Q32 130 42 128" stroke="#fff" stroke-width="4.5" stroke-linecap="round" fill="none" opacity=".91"/>
    </g>
    <g id="iris">
      <ellipse rx="12.3" ry="15" fill="#fffeff" opacity=".88"/>
      <ellipse rx="10.8" ry="13.5" fill="url(#eye)" stroke="#24243d" stroke-width="1.1"/>
      <path d="M-6 8Q0 13 6 8Q0 7-6 8" fill="#9bdeff" opacity=".76"/>
      <circle cx="-3.3" cy="-5.7" r="3.8" fill="#fff"/>
      <circle cx="4.2" cy="1.2" r="1.7" fill="#fff"/>
    </g>
  </defs>

  <ellipse class="shadow" cx="120" cy="213" rx="85" ry="11" fill="url(#ground)"/>
  <g class="figure">
    <use href="#foot"/>
    <use href="#foot" transform="translate(240 0) scale(-1 1)"/>
    <use href="#body-outline" fill="url(#pearl)" stroke="#758ad7" stroke-width="3.6" stroke-opacity=".68"/>
    <g clip-path="url(#body-cut)">
      <ellipse cx="69" cy="160" rx="72" ry="74" fill="url(#aqua)" opacity=".67"/>
      <ellipse cx="184" cy="110" rx="67" ry="86" fill="url(#violet)" opacity=".82"/>
      <image x="36" y="32" width="168" height="168" preserveAspectRatio="xMidYMid slice"/>
      <g class="finish">
        <use href="#body-outline" fill="url(#edge-light)"/>
        <path d="M38 126C57 181 140 218 202 132C185 209 61 222 38 126Z" fill="url(#light-band)" opacity=".52"/>
        <path d="M53 87C78 26 144 25 181 70C148 56 87 100 53 87Z" fill="url(#glaze)" opacity=".78"/>
      </g>
      <ellipse class="veil" display="none" cx="120" cy="121" rx="87" ry="58" fill="url(#veil)"/>
      <g fill="white">
        <path d="M66 79Q73 63 90 57" stroke="white" stroke-width="6.8" stroke-linecap="round" fill="none" opacity=".96"/>
        <circle cx="99" cy="54" r="2.8"/>
        <use href="#star" x="166" y="77"/>
        <circle cx="175" cy="84" r="2.1" opacity=".86"/>
      </g>
    </g>
    <use href="#body-outline" fill="none" stroke="url(#rim)" stroke-width="2.2"/>
    <g class="left-hand"><use href="#hand"/></g>
    <g class="right-hand"><use href="#hand" transform="translate(240 0) scale(-1 1)"/></g>

    <g class="face">
      <ellipse cx="73" cy="134" rx="16" ry="10.6" fill="url(#cheek)"/>
      <ellipse cx="167" cy="134" rx="16" ry="10.6" fill="url(#cheek)"/>
      <path d="M69 136l2-4m3 4 2-4m88 4 2-4m3 4 2-4" fill="none" stroke="#ffecea" stroke-linecap="round" stroke-width="1.9"/>
      <g class="eyes">
        <use href="#iris" x="88" y="111"/>
        <use href="#iris" x="152" y="111"/>
      </g>
      <g class="expression" fill="none" stroke="#242440" stroke-width="3.7" stroke-linecap="round">
        <path class="sleep" display="none" d="M77 113q11 12 22 0m42 0q11 12 22 0"/>
        <path class="smile" d="M111 127q9 12 18 0"/>
        <path class="thinking" display="none" d="M117 129q3-4 7-1"/>
        <g class="happy" display="none">
          <path d="M110 125Q120 127 130 125C130 142 110 142 110 125Z" fill="#522b4e" stroke-width="2.4"/>
          <path d="M114 132q6-4 12 0q-6 9-12 0" fill="#ff9ca8" stroke="none"/>
        </g>
      </g>
    </g>

    <g class="outfit"></g>
  </g>
  <g class="spark" display="none" fill="#fff4bc" stroke="#d68635" stroke-width=".8">
    <use href="#star" transform="translate(39 71) scale(1.2)"/>
    <use href="#star" transform="translate(26 90) scale(.72)"/>
    <use href="#star" transform="translate(202 56) scale(1.1)"/>
  </g>
</svg>
</div>`;

const css = document.createElement('link');
css.rel = 'stylesheet';
css.href = new URL('./pal-view.css', import.meta.url).href;
template.content.prepend(css);

const arrows = { ArrowLeft: [-14, 0], ArrowRight: [14, 0], ArrowUp: [0, -14], ArrowDown: [0, 14] };

class TracePal extends HTMLElement {
  static observedAttributes = ['size', 'static', 'aria-hidden', 'outfit'];

  constructor() {
    super();
    const root = this.attachShadow({ mode: 'open' });
    root.append(template.content.cloneNode(true));
    this.stage = root.querySelector('.stage');
    this.outline = root.querySelector('#body-outline');
    this.wear = root.querySelector('.outfit');
    this.imageNode = root.querySelector('image');
    this.imageNode.addEventListener('error', () => {
      if (this.imageNode.hasAttribute('href')) this.appearance = { shape: this.shape };
    });
    this.x = this.y = 0;
    // 允许调用方在异步加载本模块之前就给元素设置 appearance。
    const initial = Object.hasOwn(this, 'appearance') ? this.appearance : null;
    delete this.appearance;
    this.appearance = initial;
  }

  get appearance() {
    return { shape: this.shape, image: this.image };
  }

  set appearance(value) {
    const shape = typeof value?.shape === 'string' && Object.hasOwn(PAL_BODY_PATHS, value.shape) ? value.shape : 'round';
    if (this.shape !== shape) {
      this.shape = shape;
      this.outline.setAttribute('d', PAL_BODY_PATHS[shape]);
    }
    if (value?.image === this.image && this.image !== undefined) return;
    const image = safeImage(value?.image);
    if (image === this.image) return;
    this.image = image;
    this.stage.classList.toggle('has-image', !!image);
    if (image) this.imageNode.setAttribute('href', image);
    else this.imageNode.removeAttribute('href');
  }

  connectedCallback() {
    this.syncControls();
  }

  disconnectedCallback() {
    this.stopControls();
  }

  attributeChangedCallback(name, previous, value) {
    if (value === previous) return;
    if (name === 'outfit') {
      // 仅接收内置图稿，未知 ID 与不穿戴均清空挂位。
      this.wear.innerHTML = outfitMarkup(value);
    } else if (name === 'size') {
      const size = Number(value);
      this.style.setProperty('--pal-size', Number.isFinite(size) && size > 0 ? Math.min(size, 2048) + 'px' : '');
    } else if (this.isConnected) this.syncControls();
  }

  syncControls() {
    if (this.hasAttribute('static') || this.getAttribute('aria-hidden') === 'true') {
      this.stopControls();
      this.removeAttribute('tabindex');
      return;
    }
    if (this.controller) return;
    if (!this.hasAttribute('tabindex')) this.tabIndex = 0;
    this.controller = new AbortController();
    const options = { signal: this.controller.signal };
    const stage = this.stage;
    stage.addEventListener('pointerdown', (event) => {
      if (this.drag || event.button !== 0 || !event.isPrimary) return;
      this.focus({ preventScroll: true });
      stage.setPointerCapture(event.pointerId);
      const rect = this.getBoundingClientRect();
      this.drag = {
        id: event.pointerId, x: event.clientX, y: event.clientY,
        head: event.clientY <= rect.top + rect.height * .55, moved: false
      };
      stage.classList.add('drag');
    }, options);
    stage.addEventListener('pointermove', (event) => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id) return;
      const x = event.clientX - drag.x;
      const y = event.clientY - drag.y;
      if (Math.hypot(x, y) > 7) drag.moved = true;
      if (drag.moved) this.place(x, y);
    }, options);
    stage.addEventListener('pointerup', (event) => {
      const drag = this.drag;
      if (!drag || event.pointerId !== drag.id) return;
      this.reset();
      if (drag.head && !drag.moved) this.pet();
    }, options);
    const cancel = (event) => {
      if (event.pointerId === this.drag?.id) this.reset();
    };
    stage.addEventListener('pointercancel', cancel, options);
    stage.addEventListener('lostpointercapture', cancel, options);
    this.addEventListener('keydown', (event) => {
      if (event.altKey || event.ctrlKey || event.metaKey || this.drag) return;
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        if (!event.repeat) this.pet();
      } else if (Object.hasOwn(arrows, event.key)) {
        event.preventDefault();
        const [x, y] = arrows[event.key];
        stage.classList.add('drag');
        this.place(this.x + x, this.y + y);
      } else if (event.key === 'Escape') this.reset();
    }, options);
    this.addEventListener('keyup', (event) => {
      if (!this.drag && Object.hasOwn(arrows, event.key)) this.reset();
    }, options);
    this.addEventListener('blur', () => this.reset(), options);
  }

  stopControls() {
    this.controller?.abort();
    this.controller = null;
    clearTimeout(this.petTimer);
    this.stage.classList.remove('pet');
    this.reset();
  }

  place(x, y) {
    this.x = x;
    this.y = y;
    this.stage.style.setProperty('--dx', x + 'px');
    this.stage.style.setProperty('--dy', y + 'px');
  }

  reset() {
    const drag = this.drag;
    this.drag = null;
    if (drag && this.stage.hasPointerCapture(drag.id)) this.stage.releasePointerCapture(drag.id);
    this.stage.classList.remove('drag');
    if (this.x || this.y) this.place(0, 0);
  }

  pet() {
    if (!this.controller) return;
    clearTimeout(this.petTimer);
    this.stage.classList.add('pet');
    this.petTimer = setTimeout(() => this.stage.classList.remove('pet'), 960);
  }
}

if (!customElements.get('trace-pal')) customElements.define('trace-pal', TracePal);

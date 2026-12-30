import { decodePhoto, cropPhoto, cropMetrics } from './pal-image.js';

const DEFAULT_NAME = '团子';
const BODY_RATIO = 168 / 240; // trace-pal 的身体在画布中占据的宽度
const centered = () => ({ zoom: 1, x: 0, y: 0 });
const clamp = value => Math.max(-1, Math.min(1, value));

// 模板只含静态标记。昵称、出错信息和图片都通过 DOM 属性写入。
const template = `
  <form class="pal-editor-form">
    <header class="pal-editor-head">
      <h2 id="pal-editor-title">设计学习伙伴</h2>
      <button class="pal-editor-close" type="button" aria-label="关闭编辑器">
        <svg aria-hidden="true"><use href="#i-close"/></svg>
      </button>
    </header>
    <div class="pal-editor-content">
      <div class="pal-editor-preview">
        <div class="pal-editor-stage" role="group" aria-label="伙伴预览">
          <i class="pal-editor-spark" aria-hidden="true"></i>
          <trace-pal static aria-hidden="true" inert></trace-pal>
          <bdi class="pal-editor-badge" dir="auto"></bdi>
        </div>
        <div class="pal-editor-crop" hidden>
          <div class="pal-editor-tools">
            <label for="pal-zoom">缩放</label>
            <input id="pal-zoom" type="range" min="1" max="3" step="0.05" value="1">
            <output for="pal-zoom">100%</output>
            <button class="pal-editor-reset" type="button">恢复居中</button>
          </div>
          <p id="pal-drag-hint">拖动照片，或聚焦预览后按方向键移动</p>
        </div>
      </div>
      <div class="pal-editor-fields">
        <div>
          <input id="pal-photo-file" type="file" accept="image/jpeg,image/png,image/webp" aria-label="本机照片" hidden>
          <div class="pal-editor-upload-row">
            <button type="button" class="pal-editor-pick" aria-describedby="pal-photo-hint" autofocus>
              <svg aria-hidden="true"><use href="#i-upload"/></svg><span>选择本机照片</span>
            </button>
            <button class="pal-editor-remove" type="button" aria-label="移除照片" hidden>移除</button>
          </div>
          <p id="pal-photo-hint">JPG、PNG 或 WebP，最大 10 MiB</p>
          <p class="pal-editor-tip"></p>
        </div>
        <fieldset class="pal-editor-shapes">
          <legend>体型</legend>
          <div>
            <label><input type="radio" name="shape" value="round" checked><span><i></i>圆团</span></label>
            <label><input type="radio" name="shape" value="drop"><span><i></i>水滴</span></label>
            <label><input type="radio" name="shape" value="square"><span><i></i>方糖</span></label>
          </div>
        </fieldset>
        <div>
          <label class="pal-editor-label" for="pal-name">伙伴昵称</label>
          <div class="pal-editor-namebox">
            <input id="pal-name" type="text" maxlength="12" placeholder="团子" autocomplete="off" aria-describedby="pal-name-count">
            <span id="pal-name-count"></span>
          </div>
        </div>
      </div>
    </div>
    <p class="pal-editor-error" role="alert" hidden></p>
    <footer class="pal-editor-foot">
      <span><svg aria-hidden="true"><use href="#i-lock"/></svg>照片仅在本机处理和保存</span>
      <button class="pal-editor-cancel" type="button">取消</button>
      <button class="pal-editor-save" type="submit">保存伙伴</button>
    </footer>
  </form>`;

export function openPalEditor({ portrait = null, outfit = 'none', onSave }) {
  if (document.querySelector('dialog.pal-editor[open]')) return;
  const dialog = document.createElement('dialog');
  dialog.className = 'pal-editor';
  dialog.setAttribute('aria-labelledby', 'pal-editor-title');
  dialog.innerHTML = template;
  const find = selector => dialog.querySelector(selector);
  const form = find('form');
  const stage = find('.pal-editor-stage');
  const pal = find('trace-pal');
  const file = find('#pal-photo-file');
  const pick = find('.pal-editor-pick');
  const remove = find('.pal-editor-remove');
  const zoom = find('#pal-zoom');
  const name = find('#pal-name');
  const save = find('.pal-editor-save');
  const error = find('.pal-editor-error');
  const shapes = form.elements.namedItem('shape');
  let image = portrait?.image || '';
  let photo = null;
  let crop = centered();
  let drag = null;
  let frame = 0;
  let loading = false;
  let saving = false;

  function notice(message = '') {
    error.textContent = message;
    error.hidden = !message;
    if (message) error.scrollIntoView({ block: 'nearest' });
  }

  function updateName() {
    find('.pal-editor-badge').textContent = name.value.trim() || DEFAULT_NAME;
    find('#pal-name-count').textContent = name.value.length + ' / 12';
  }

  function updateControls() {
    const hasPhoto = Boolean(photo || image);
    pick.disabled = loading || saving;
    save.disabled = loading || saving;
    remove.disabled = loading || saving;
    remove.hidden = !hasPhoto;
    find('.pal-editor-pick span').textContent = loading ? '正在读取…' : hasPhoto ? '更换照片' : '选择本机照片';
    const tip = find('.pal-editor-tip');
    tip.hidden = Boolean(photo);
    tip.textContent = image ? '如需重新裁剪，请重新选择原图。' : '也可以保留默认图案，直接选择体型。';
    find('.pal-editor-crop').hidden = !photo;
    if (photo && !saving) {
      stage.tabIndex = 0;
      stage.setAttribute('aria-describedby', 'pal-drag-hint');
      stage.setAttribute('aria-keyshortcuts', 'ArrowUp ArrowDown ArrowLeft ArrowRight');
    } else {
      stage.removeAttribute('tabindex');
      stage.removeAttribute('aria-describedby');
      stage.removeAttribute('aria-keyshortcuts');
    }
    updateZoom();
  }

  function updateZoom() {
    zoom.value = crop.zoom;
    const percent = Math.round(crop.zoom * 100) + '%';
    zoom.setAttribute('aria-valuetext', percent);
    find('output').textContent = percent;
  }

  function render() {
    frame = 0;
    if (!dialog.open) return;
    try {
      pal.appearance = { image: photo ? cropPhoto(photo, crop, 192) : image, shape: shapes.value };
    } catch {
      notice('无法预览照片，请换一张图片再试。');
    }
  }

  function preview() {
    if (!frame) frame = requestAnimationFrame(render);
  }

  function releasePhoto() {
    drag = null;
    photo?.close();
    photo = null;
    crop = centered();
  }

  pick.addEventListener('click', () => file.click());
  file.addEventListener('change', async () => {
    const selected = file.files[0];
    file.value = ''; // 允许重新选择同一张原图
    if (!selected || loading || saving) return;
    loading = true;
    updateControls();
    notice();
    try {
      const next = await decodePhoto(selected);
      if (!dialog.open) {
        next.close();
        return;
      }
      releasePhoto();
      photo = next;
      image = '';
      preview();
      stage.tabIndex = 0;
      stage.focus({ preventScroll: true });
    } catch (err) {
      if (dialog.open) notice(err?.message || '无法读取照片，请检查格式和大小。');
    } finally {
      loading = false;
      if (dialog.open) updateControls();
    }
  });

  remove.addEventListener('click', () => {
    releasePhoto();
    image = '';
    notice();
    updateControls();
    preview();
    pick.focus();
  });

  find('.pal-editor-shapes').addEventListener('change', preview);
  name.addEventListener('input', updateName);
  zoom.addEventListener('input', () => {
    if (!photo || saving) return;
    drag = null;
    crop.zoom = zoom.valueAsNumber;
    const { maxX, maxY } = cropMetrics(photo, crop.zoom);
    if (!maxX) crop.x = 0;
    if (!maxY) crop.y = 0;
    updateZoom();
    preview();
  });
  find('.pal-editor-reset').addEventListener('click', () => {
    drag = null;
    crop = centered();
    updateZoom();
    preview();
  });

  // 把屏幕上的像素位移还原为原图位移，再映射到 cropPhoto 的 [-1, 1]。
  function moveBy(from, dx, dy) {
    const { side, maxX, maxY } = cropMetrics(photo, crop.zoom);
    const scale = side / (pal.getBoundingClientRect().width * BODY_RATIO);
    crop.x = maxX ? clamp(from.x + dx * scale / maxX) : 0;
    crop.y = maxY ? clamp(from.y + dy * scale / maxY) : 0;
    preview();
  }

  stage.addEventListener('pointerdown', event => {
    if (!photo || saving || drag || event.button !== 0) return;
    stage.setPointerCapture(event.pointerId);
    drag = { id: event.pointerId, left: event.clientX, top: event.clientY, x: crop.x, y: crop.y };
  });
  stage.addEventListener('pointermove', event => {
    if (drag?.id === event.pointerId) moveBy(drag, event.clientX - drag.left, event.clientY - drag.top);
  });
  stage.addEventListener('lostpointercapture', () => { drag = null; });
  stage.addEventListener('keydown', event => {
    if (!photo || saving || drag || !event.key.startsWith('Arrow')) return;
    const step = event.shiftKey ? 12 : 3;
    const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
    const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
    event.preventDefault();
    moveBy(crop, dx, dy);
  });

  function savingState(value) {
    saving = value;
    drag = null;
    form.setAttribute('aria-busy', String(saving));
    for (const control of form.querySelectorAll('button, input')) control.disabled = saving;
    save.textContent = saving ? '保存中…' : '保存伙伴';
    updateControls();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (loading || saving) return;
    if (name.value.length > 12) {
      notice('伙伴昵称最多 12 个字符。');
      name.focus();
      return;
    }
    notice();
    savingState(true);
    try {
      await onSave({
        image: photo ? cropPhoto(photo, crop) : image,
        shape: shapes.value,
        name: name.value.trim() || DEFAULT_NAME,
      });
      dialog.close();
    } catch (err) {
      savingState(false);
      notice(err?.message || '保存失败，编辑内容已保留，请重试。');
      save.focus({ preventScroll: true });
    }
  });

  const cancel = () => {
    if (!saving) dialog.close();
  };
  find('.pal-editor-close').addEventListener('click', cancel);
  find('.pal-editor-cancel').addEventListener('click', cancel);
  dialog.addEventListener('cancel', event => {
    if (saving) event.preventDefault();
  });
  dialog.addEventListener('close', () => {
    cancelAnimationFrame(frame);
    releasePhoto();
    image = '';
    dialog.remove();
  }, { once: true });

  if (portrait) find('h2').textContent = '编辑学习伙伴';
  if (['round', 'drop', 'square'].includes(portrait?.shape)) shapes.value = portrait.shape;
  name.value = portrait?.name || DEFAULT_NAME;
  pal.setAttribute('outfit', outfit);
  updateName();
  updateControls();
  document.body.append(dialog);
  dialog.showModal();
  render();
}

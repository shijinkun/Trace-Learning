import './pal-view.js';
import { normalizePalRef, SAMPLE_REF, SAMPLE_PORTRAIT, replacePortrait } from './pal-model.js';
import { loadPortrait, savePortrait, removePortrait } from './pal-storage.js';

// 编辑器和渲染器只处理外观，引用写入交给工作区。小组等其他页面只读取当前外观。
export function createPalController({ getProfile, commitReference, onChange, notify }) {
  const wardrobe = document.getElementById('wardrobe-pal');
  const editButtons = [...document.querySelectorAll('[data-edit-pal]')];
  const reset = document.getElementById('reset-pal');
  const title = document.getElementById('pal-title');
  const description = document.getElementById('pal-description');
  let activeRef = null;
  let active = SAMPLE_PORTRAIT;
  let unavailable = false;
  let saving = false;

  function sync() {
    const { companionId, outfit } = getProfile();
    const ref = normalizePalRef(companionId);
    if (activeRef !== ref) {
      activeRef = ref;
      const saved = ref !== SAMPLE_REF ? loadPortrait(ref) : null;
      active = saved || SAMPLE_PORTRAIT;
      unavailable = !saved && ref !== SAMPLE_REF;
      wardrobe.appearance = active;
      wardrobe.setAttribute('aria-label', `试穿装扮的${active.name}`);
      title.textContent = saved ? active.name : '团子 · 示例伙伴';
      description.textContent = unavailable
        ? '这台设备没有保存的图片，暂时显示团子。'
        : saved ? '你的专属伙伴保存在此浏览器。可以换张图片，或试试另一种身形。'
          : '选一张喜欢的图片，让它长出小手小脚。也可以直接换个身形。';
      reset.hidden = ref === SAMPLE_REF;
      for (const button of editButtons) {
        button.querySelector('span').textContent = saved ? '编辑伙伴' : '制作伙伴';
      }
    }
    if (wardrobe.getAttribute('outfit') !== outfit) wardrobe.setAttribute('outfit', outfit);
  }

  async function change(next) {
    if (saving) throw new Error('上一项修改正在保存。');
    saving = true;
    editButtons.forEach((button) => { button.disabled = true; });
    reset.disabled = true;
    try {
      await replacePortrait(activeRef, next, { savePortrait, removePortrait, commitReference });
      sync();
      onChange(active);
      notify(next ? `${active.name}已经来到你身边。` : '已恢复示例伙伴。');
    } finally {
      saving = false;
      editButtons.forEach((button) => { button.disabled = false; });
      reset.disabled = false;
    }
  }

  async function edit() {
    try {
      const { openPalEditor } = await import('./pal-editor.js');
      openPalEditor({
        portrait: activeRef === SAMPLE_REF || unavailable ? null : { ...active },
        outfit: getProfile().outfit, onSave: change
      });
    } catch {
      notify('伙伴编辑器加载失败，请刷新重试。', true);
    }
  }
  editButtons.forEach((button) => button.addEventListener('click', edit));
  reset.addEventListener('click', async () => {
    if (!window.confirm('恢复示例伙伴会清除本机当前的自定义形象，学习记录和装扮将保留。继续吗？')) return;
    try { await change(null); } catch (error) { notify(error.message, true); }
  });
  return { sync, appearance: () => active };
}

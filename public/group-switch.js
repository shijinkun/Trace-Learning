// Keep peer chat independent of the practice data and the model.
let active = false;
let discussion;
let pending;
let selected = 'people';

export function showStudyGroup(visible) {
  active = visible;
  if (!visible) {
    discussion?.stop();
    return;
  }
  const tabs = document.querySelector('[data-study-tabs]');
  if (!tabs.dataset.ready) {
    tabs.dataset.ready = '1';
    tabs.addEventListener('click', event => {
      const button = event.target.closest('[data-study-mode]');
      if (!button || selected === button.dataset.studyMode) return;
      selected = button.dataset.studyMode;
      showStudyGroup(true);
    });
  }
  for (const button of tabs.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(button.dataset.studyMode === selected));
  }
  const people = selected === 'people';
  const root = document.getElementById('social-root');
  root.hidden = !people;
  document.getElementById('group-root').hidden = people;
  if (!people) {
    discussion?.stop();
    return;
  }
  if (discussion) {
    discussion.start();
    return;
  }
  if (pending) return;
  pending = import('./social-ui.js').then(({ mountSocial }) => {
    root.replaceChildren();
    discussion = mountSocial(root);
    if (active && selected === 'people') discussion.start();
  }).catch(() => {
    const hint = document.createElement('p');
    hint.textContent = '真人讨论暂时无法载入。请刷新页面，也可以先切换到模拟练习。';
    hint.setAttribute('role','alert');
    root.replaceChildren(hint);
  }).finally(() => { pending = null; });
}
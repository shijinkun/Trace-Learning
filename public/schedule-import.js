import { parseSchedule, DEFAULT_BELLS } from './schedule-parser.js';
import { calendarMonday, classifyImport, describeWeeks } from './schedule-time.js';

const days = ['日','一','二','三','四','五','六'];
const node = (tag, text, cls = '') => {
  const n = document.createElement(tag);
  n.className = cls;
  n.textContent = text;
  return n;
};
const shell = `
<form>
  <header><div><p class="si-kicker">课程与学期</p><h2 id="si-heading">导入教务课表</h2></div>
  <button type="button" class="si-close" aria-label="关闭导入">×</button></header>
  <p class="si-muted">在教务网的“个人课表”里导出 Excel，或将课表页另存为 HTML，再选择文件。原文件只在本机解析，确认后才保存课程。</p>
  <section class="si-file">
    <input type="file" hidden accept=".xlsx,.xls,.csv,.tsv,.htm,.html" aria-label="教务课表文件">
    <button type="button" class="primary-button si-pick">选择课表文件</button>
    <span>XLSX、HTML、CSV 或 TSV，最大 5 MiB</span>
  </section>
  <div class="si-term">
    <label>第一周周一（可选）<input type="date" name="monday"></label>
    <p class="si-muted">设置后，主页按实际教学周显示。未设置时显示该星期的全部课程。</p>
  </div>
  <details><summary>节次与上课时间</summary>
    <p class="si-muted">按本校作息修改后，点击重新解析。课表中明确写出的上课时间优先。</p>
    <div class="si-bells"></div>
    <button type="button" class="secondary-button si-remap">重新解析</button>
  </details>
  <div class="si-alert" role="alert" hidden></div>
  <div class="si-warnings" hidden></div>
  <section class="si-preview" hidden>
    <div class="si-selection"><strong aria-live="polite"></strong><button type="button" class="text-button si-select">勾选无冲突项</button></div>
    <div class="si-rows"></div>
  </section>
  <footer><button type="button" class="secondary-button si-cancel">取消</button>
    <button type="submit" class="primary-button si-confirm" disabled>确认导入</button></footer>
</form>`;

export function openScheduleImport({ existing, termMonday, onImport }) {
  const modal = document.createElement('dialog');
  modal.className = 'si-dialog';
  modal.setAttribute('aria-labelledby','si-heading');
  modal.innerHTML = shell;
  const $ = selector => modal.querySelector(selector);
  const file = $('input[type=file]');
  const monday = $('[name=monday]');
  const confirm = $('.si-confirm');
  const preview = $('.si-preview');
  const message = $('.si-alert');
  const warnings = $('.si-warnings');
  const rows = $('.si-rows');
  const pick = $('.si-pick');
  let current = null;
  let model = [];
  let parseWarnings = [];
  let saving = false;
  let parsing = false;
  let dirty = false;
  monday.value = termMonday || '';
  monday.addEventListener('change', () => {
    if (monday.value) monday.value = calendarMonday(new Date(monday.value + 'T12:00:00'));
  });
  function notice(text = '') {
    message.textContent = text;
    message.hidden = !text;
  }
  function update() {
    const picked = model.filter(x => x.check.checked).length;
    const conflicts = model.filter(x => x.status === 'conflict').length;
    const duplicates = model.filter(x => x.status === 'duplicate').length;
    $('.si-selection strong').textContent = `已选 ${picked} / ${model.length} 门 · ${duplicates} 重复 · ${conflicts} 冲突`;
    confirm.disabled = !picked || saving || parsing || dirty;
    confirm.textContent = saving ? '保存中…' : picked ? '确认导入 ' + picked + ' 门' : '确认导入';
    pick.disabled = parsing || saving;
    $('.si-remap').disabled = parsing || saving;
  }
  const bells = DEFAULT_BELLS.map((bell, i) => {
    const label = node('div', '第 ' + (i+1) + ' 节');
    const controls = ['start','end'].map((key,j) => {
      const input = document.createElement('input');
      input.type = 'time';
      input.setAttribute('aria-label', '第' + (i+1) + '节' + (j ? '下课' : '上课'));
      input.value = bell[key];
      input.addEventListener('input', () => {
        dirty = Boolean(current);
        if (dirty) notice('作息已更改，请重新解析后再导入。');
        update();
      });
      label.append(input);
      return input;
    });
    $('.si-bells').append(label);
    return controls;
  });
  function refreshSelection(useCurrent) {
    const selection = useCurrent ? model.map(item => item.check.checked) : undefined;
    const result = classifyImport(model.map(item => item.course), existing, selection);
    result.forEach(({ status, checked }, index) => {
      const item = model[index];
      item.status = status;
      item.check.checked = checked;
      item.check.disabled = status === 'duplicate';
      item.badge.textContent = { ready: '可导入', duplicate: '已跳过', conflict: '时间冲突' }[status];
      item.badge.className = 'si-' + status;
    });
    const notes = [...parseWarnings];
    if (result.some(item => item.status === 'conflict' && item.checked)) {
      notes.unshift('已选课程存在时间冲突。确认后会同时保留，请核对时间。');
    } else if (result.some(item => item.status === 'conflict')) {
      notes.unshift('冲突的课程默认不勾选。若确实需要同时保存，请手动选中。');
    }
    warnings.textContent = notes.slice(0, 6).join('　') + (notes.length > 6 ? ' 等 ' + notes.length + ' 条提示' : '');
    warnings.hidden = !notes.length;
    update();
  }
  function showCourses(courses, notes = []) {
    rows.replaceChildren();
    parseWarnings = notes;
    model = courses.map(course => {
      const line = node('label', '', 'si-course');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.addEventListener('change', () => refreshSelection(true));
      const info = node('span','');
      const time = '周' + days[course.weekday] + ' ' + course.startTime + ' · ' + course.duration + ' 分钟';
      info.append(node('strong',course.name),
        node('small',[time, describeWeeks(course.weeks),course.teacher,course.location].filter(Boolean).join(' · ')));
      const badge = node('em', '');
      line.append(check, info, badge);
      rows.append(line);
      return { course, check, badge };
    });
    preview.hidden = !model.length;
    refreshSelection(false);
  }
  async function parse() {
    if (parsing || saving) return;
    if (!current) { notice('请先选择一个文件。'); return; }
    parsing = true;
    notice();
    showCourses([]);
    $('.si-file span').textContent = '正在读取 ' + current.name;
    try {
      const slots = bells.map(([start,end]) => ({ start:start.value, end:end.value }));
      if (slots.some((b,i) => !b.start || !b.end || b.start >= b.end || i && slots[i-1].end > b.start)) {
        throw new Error('请检查节次时间，每节结束应晚于开始，且与下一节不重叠。');
      }
      dirty = false;
      const result = await parseSchedule(current, { bells:slots });
      if (!result.courses.length) throw new Error('文件中没有识别出课程，请确认导出的是个人课表。');
      if (result.courses.length > 500) throw new Error('识别到超过 500 条课程，请选择个人或单学期课表。');
      showCourses(result.courses, result.warnings);
    } catch (e) { notice(e.message || '文件无法读取，请换用 XLSX 或 CSV。'); }
    finally {
      $('.si-file span').textContent = current.name;
      parsing = false;
      update();
    }
  }
  pick.onclick = () => file.click();
  file.onchange = () => {
    const next = file.files[0];
    file.value = '';
    if (next) { current = next; parse(); }
  };
  $('.si-remap').onclick = parse;
  $('.si-select').onclick = () => refreshSelection(false);
  $('.si-close').onclick = $('.si-cancel').onclick = () => { if (!saving) modal.close(); };
  modal.addEventListener('cancel', e => { if (saving) e.preventDefault(); });
  $('form').onsubmit = async event => {
    event.preventDefault();
    if (confirm.disabled) return;
    const courses = model.filter(item => item.check.checked).map(item => item.course);
    saving = true;
    notice();
    update();
    try {
      await onImport(courses, monday.value);
      modal.close();
    } catch (e) { notice(e.message || '未保存，请重试。'); }
    finally { saving = false; update(); }
  };
  modal.addEventListener('close', () => modal.remove(), { once: true });
  document.body.append(modal);
  modal.showModal();
}

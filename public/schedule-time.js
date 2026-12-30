export function calendarMonday(date) {
  const at = new Date(date.getFullYear(), date.getMonth(), date.getDate());
  at.setDate(at.getDate() - (at.getDay() + 6) % 7);
  return [at.getFullYear(), String(at.getMonth() + 1).padStart(2,'0'), String(at.getDate()).padStart(2,'0')].join('-');
}

export function studyWeek(start, date = new Date()) {
  if (!start || !/^\d{4}-\d{2}-\d{2}$/.test(start)) return null;
  const monday = Date.parse(start);
  if (!Number.isFinite(monday)) return null;
  return Math.round((Date.parse(calendarMonday(date)) - monday) / 604800000) + 1;
}

export function meetsWeek(course, week) {
  return week == null || !course.weeks?.length || course.weeks.includes(week);
}

export function describeWeeks(weeks) {
  if (!weeks?.length) return '每周';
  const step = weeks.length > 2 && weeks.slice(1).every((n,i) => n === weeks[i] + 2) ? 2 : 1;
  const parts = [];
  for (let i = 0; i < weeks.length;) {
    const first = weeks[i++];
    while (i < weeks.length && weeks[i] === weeks[i-1] + step) i++;
    const last = weeks[i-1];
    parts.push(first === last ? String(first) : first + '–' + last);
  }
  return parts.join('、') + ' 周' + (step === 2 ? (weeks[0] % 2 ? '（单周）' : '（双周）') : '');
}

const clean = value => (value || '').replace(/\s+/gu, '').normalize('NFKC').toLowerCase();
function slot(course) {
  const [hour, minute] = course.startTime.split(':').map(Number);
  const start = ((course.weekday + 6) % 7) * 1440 + hour * 60 + minute;
  const weeks = [...new Set(course.weeks || [])].sort((a, b) => a - b);
  const key = JSON.stringify([start, course.duration, weeks, clean(course.name), clean(course.teacher), clean(course.location)]);
  return { start, duration: course.duration, weeks, key };
}

function overlaps(a, b) {
  // 教学周从周一开始。晚课跨周日午夜时，后一门课的教学周也要随时间一起平移。
  for (let shift = -1; shift <= 1; shift++) {
    const delta = a.start - b.start - shift * 10080;
    if (delta >= b.duration || delta <= -a.duration) continue;
    if (!a.weeks.length || !b.weeks.length || a.weeks.some(w => b.weeks.includes(w + shift))) return true;
  }
  return false;
}

// 所有已见过的记录参与判重，只有已保存和已勾选的记录占用时段。
export function classifyImport(courses, existing, selection) {
  const occupied = existing.map(slot);
  const seen = new Set(occupied.map(item => item.key));
  const entries = courses.map(slot);
  const rows = entries.map((entry, i) => {
    if (seen.has(entry.key)) return { status: 'duplicate', checked: false };
    seen.add(entry.key);
    const checked = selection ? Boolean(selection[i]) : !occupied.some(other => overlaps(entry, other));
    if (checked) occupied.push(entry);
    return { status: 'ready', checked };
  });
  // 手动勾选后，靠前的课程也可能与后面的已选课程冲突。
  rows.forEach((row, i) => {
    if (row.status === 'duplicate' || (!selection && row.checked)) return;
    if (occupied.some(other => other !== entries[i] && overlaps(entries[i], other))) row.status = 'conflict';
  });
  return rows;
}

export function classify(course, others) {
  return classifyImport([course], others)[0].status;
}

export function parseWeeks(text) {
  const weeks = new Set();
  if (!text.trim()) return [];
  const normalized = text.replace(/[，、]/g, ',').replace(/[–—~]/g, '-').replace(/\s|第|周/g, '');
  for (const part of normalized.split(',')) {
    const match = /^(\d{1,2})(?:-(\d{1,2}))?([单双])?$/.exec(part);
    if (!match) return null;
    const first = +match[1], last = Number(match[2] || first);
    if (!first || last > 53 || last < first) return null;
    for (let i = first; i <= last; i++) {
      if (!match[3] || (match[3] === '单' ? i % 2 === 1 : i % 2 === 0)) weeks.add(i);
    }
  }
  return weeks.size ? [...weeks].sort((a,b) => a-b) : null;
}

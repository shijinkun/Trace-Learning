import { htmlTables, delimitedTable } from './schedule-table.js';
import { xlsxTables } from './schedule-xlsx.js';

const MAX_SIZE = 5 * 1024 * 1024;
const MAX_COURSES = 500;
const DAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];
const DAY_EN = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const PERIOD = /(?:第[ \t]*)?(\d{1,2}(?:[ \t]*[-,、][ \t]*\d{1,2})*)[ \t]*节(?!次)/;
const WEEK = /(?:第[ \t]*)?\d{1,2}(?:[ \t]*[-,、][ \t]*\d{1,2})*[ \t]*\(?[单双]?周(?!次)\)?(?:[ \t]*\([单双]周?\))?|[单双]周/g;
const RANGE = /(\d{1,2}:\d\d)(?::\d\d)?\s*-\s*(\d{1,2}:\d\d)/;
const DAY_HEADER = /^(?:星期|周|礼拜)([一二三四五六日天1-7])(?:$|[\s(]|\d{1,2}[-/])/;
const NO_COURSE = /^(?:[-—\s*]+|无|无课|空|休息|午休|晚休|自习时间|未排课)$/;

function clean(s) {
  return String(s ?? '').normalize('NFKC').replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[~–—－﹣]/g, '-').replace(/(\d)\s*(?:至|到)\s*(?=\d)/g, '$1-')
    .replace(/\r\n?/g, '\n').trim();
}

function weekday(s, heading = false) {
  const text = clean(s).toLowerCase();
  const day = DAY_HEADER.exec(text)?.[1] ?? text;
  if (day === '天' || day === '日') return 0;
  if (/^[一二三四五六]$/.test(day)) return DAY_NAMES.indexOf(day);
  if (/^[0-7]$/.test(day) && (!heading || day !== text)) return Number(day) % 7;
  if (/^(sun(day)?|mon(day)?|tue(s(day)?)?|wed(nesday)?|thu(rs(day)?)?|fri(day)?|sat(urday)?)\.?$/.test(day)) {
    return DAY_EN.indexOf(day.slice(0, 3));
  }
  return null;
}

function minutes(value) {
  const s = clean(value);
  // Excel 原生时间存为一天的分数。
  if (/^0?\.\d+$/.test(s)) return Math.round(Number(s) * 1440) % 1440;
  const m = /^([01]?\d|2[0-3]):([0-5]\d)(?::\d\d)?$/.exec(s);
  return m ? Number(m[1]) * 60 + Number(m[2]) : null;
}

function clock(n) {
  return String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
}

export const DEFAULT_BELLS = ['08:00','08:55','10:00','10:55','14:00','14:55','16:00','16:55','19:00','19:55','20:50','21:45']
  .map(start => ({ start, end: clock(minutes(start) + 45) }));

function weeks(value) {
  const s = clean(value).toLowerCase().replace(/[\s第{}()[\]]/g, '').replace(/周次:?/g, '')
    .replace(/odd/g, '单').replace(/even/g, '双').replace(/weeks?|周/g, '');
  if (!s || /^(?:每|全|全部|每星期|all|every|单双|不限)$/.test(s)) return [];
  const result = new Set();
  const parity = s.match(/[单双]/g) ?? [];
  const all = parity.length === 1 && (s.startsWith(parity[0]) || s.endsWith(parity[0])) ? parity[0] : '';
  for (const segment of s.split(/[,、;/]+/)) {
    const mode = segment.match(/[单双]/)?.[0] ?? all;
    const part = segment.replace(/[单双]/g, '') || (mode ? '1-53' : '');
    const m = /^(\d{1,2})(?:-(\d{1,2}))?$/.exec(part);
    if (!m || +m[1] < 1 || +(m[2] ?? m[1]) > 53 || +(m[2] ?? m[1]) < +m[1]) return null;
    for (let i = +m[1]; i <= +(m[2] ?? m[1]); i++) {
      if (!mode || i % 2 === (mode === '单' ? 1 : 0)) result.add(i);
    }
  }
  return result.size ? [...result].sort((a, b) => a - b) : null;
}

function periods(value) {
  const digits = '零一二三四五六七八九';
  const s = clean(value).replace(/节\s*-\s*第?/g, '-').replace(/[\s第节]/g, '')
    .replace(/[一二]?十[一二三四五六七八九]?|[一二三四五六七八九]/g, n => {
      if (!n.includes('十')) return String(digits.indexOf(n));
      const [a, b] = n.split('十');
      return String((digits.indexOf(a) || 1) * 10 + digits.indexOf(b));
    });
  const nums = s.split(/[-,、]/);
  if (nums.some(num => !/^\d{1,2}$/.test(num) || +num < 1)) return null;
  const begin = +nums[0], end = +nums.at(-1);
  if (end < begin || ((nums.length > 2 || /[,、]/.test(s)) && nums.some((n, i) => +n !== begin + i))) return null;
  return [begin, end];
}

function timing(fields, bells) {
  const range = RANGE.exec(fields.time || '');
  const period = fields.period;
  const first = period && bells[period[0] - 1];
  const last = period && bells[period[1] - 1];
  const start = minutes(fields.start || range?.[1] || first?.start);
  const end = minutes(fields.end || range?.[2] || last?.end);
  if (start == null) return null;
  const length = clean(fields.duration).replace(/(?:分钟|min(?:utes?)?)$/i, '');
  const duration = length ? Number(length) : end === null ? null : (end - start + 1440) % 1440;
  if (!Number.isInteger(duration) || duration < 1 || duration > 300) return null;
  const result = { startTime: clock(start), duration };
  if (period) result.periods = period[0] === period[1] ? String(period[0]) : period.join('-');
  return result;
}

const COLUMNS = {
  name: ['课程', '课程名称', '课程名', '科目', '科目名称', '课名', '教学课程', 'name', 'course', 'coursename', 'subject', 'title'],
  teacher: ['教师', '教师名称', '任课教师', '任课老师', '授课教师', '上课教师', '教师姓名', '老师', '主讲教师', 'teacher', 'instructor', 'lecturer'],
  location: ['教室', '上课教室', '教室名称', '上课地点', '教学地点', '地点', '教学场地', '场地', 'room', 'classroom', 'location', 'venue'],
  day: ['星期', '星期几', '周几', '上课星期', '星期序号', '工作日', 'weekday', 'day', 'dayofweek'],
  start: ['开始时间', '起始时间', '上课开始时间', '开始时刻', 'start', 'starttime', 'begintime'],
  end: ['结束时间', '下课时间', '上课结束时间', '结束时刻', 'end', 'endtime', 'finishtime'],
  duration: ['时长', '时长分钟', '时长(分钟)', '课程时长', '分钟', 'duration', 'durationminutes', 'duration(min)', 'minutes'],
  period: ['节次', '上课节次', '课程节次', '节数', '大节', 'period', 'periods', 'section', 'sections'],
  first: ['开始节次', '开始节', '起始节', '起始节次', 'startperiod', 'startsection'],
  last: ['结束节次', '结束节', '终止节', '终止节次', 'endperiod', 'endsection'],
  weeks: ['周次', '上课周次', '上课周', '教学周', '起止周', '周数', '周次范围', 'week', 'weeks', 'weekrange'],
  parity: ['单双周', '单双', '单双周标志', 'parity'],
  time: ['上课时间', '时间', '时间段', '上课时段', '上课时间段', 'time', 'timerange', 'timeslot'],
};
const HEADER_MAP = new Map(Object.entries(COLUMNS).flatMap(([key, names]) => names.map(n => [n, key])));

function detectHeader(row) {
  const columns = {}, days = [];
  row.forEach((cell, col) => {
    const label = clean(cell.value);
    const key = HEADER_MAP.get(label.toLowerCase().replace(/[\s_:-]/g, ''));
    if (key) columns[key] = col;
    const day = weekday(label, true);
    if (day !== null && cell.col === col && cell.cols === 1) days.push({ col, day });
  });
  if ('name' in columns && ('day' in columns || 'time' in columns)) return { columns };
  if (days.length >= 2 || (days.length && ('period' in columns || 'time' in columns))) return { days };
  return null;
}

function rowCourse(line, columns) {
  const get = field => clean(line[columns[field]]?.value);
  const name = get('name');
  const time = get('time');
  const day = get('day') || time.match(/(?:星期|周|礼拜)[一二三四五六日天1-7]/)?.[0];
  const first = get('first'), last = get('last');
  const period = periods(get('period') || (first && (first + '-' + (last || first))) || PERIOD.exec(time)?.[1]);
  const weekText = get('weeks') || time.match(WEEK)?.join(',') || '';
  return {
    name, teacher: get('teacher'), location: get('location'), weekday: weekday(day),
    weeks: weeks(weekText + get('parity')), period, time,
    start: get('start') || (minutes(time) !== null ? time : ''), end: get('end'), duration: get('duration'),
  };
}

// 同一格两门课有时不加分隔线，按重复出现的周次行定位下一组同格式字段。
function* courseBlocks(value) {
  for (const block of clean(value).split(/[-_=─]{3,}|\n[ \t]*\n/g)) {
    const lines = block.replace(/(\d)[ \t]*\(([单双])\)周/g, '$1周($2)')
      .replace(/(\d)[ \t]*\(周\)/g, '$1周')
      .replace(/周次:[ \t]*([第\d、, -]+)(?=$|[\n/;])/g, '$1周')
      .split(/[\n;]+/).map(line => line.trim()).filter(Boolean);
    const first = lines.findIndex(line => line.match(WEEK));
    let start = 0;
    for (let i = first + 1; first > 0 && i < lines.length; i++) {
      const split = i - first;
      if (split > start + first && lines[i].match(WEEK)) {
        yield lines.slice(start, split).join('\n');
        start = split;
      }
    }
    if (lines.length) yield lines.slice(start).join('\n');
  }
}

// 先识别节次与周次，再解析其余字段，避免“1-16 周”被当作第一到十六节。
function gridCourse(raw, day, rowPeriod, rowTime) {
  let text = raw.replace(/节\s*-\s*第?/g, '-');
  const weekText = text.match(WEEK)?.join(',') || '';
  const period = PERIOD.exec(text);
  const time = RANGE.exec(text)?.[0] || rowTime;
  text = text.replace(WEEK, '\n').replace(PERIOD, '\n').replace(RANGE, '\n')
    .replace(/(?:上课)?(?:周次|节次|时间)\s*:/g, '\n')
    .replace(/(?:^|\s)(?=(?:任课教师|授课教师|上课教师|教师|老师|上课地点|教室|地点|场地)\s*:)/g, '\n')
    .replace(/[[({]\s*[\]})]/g, '\n');
  const parts = text.split(/[\n/|;]+/).map(s => s.replace(/^[\s★☆◆●◇]+|[\s,]+$/g, '').trim())
    .filter(s => s && !/^(?:校区|教学班|班级|学分|课程性质|考核方式|课程代码|课程编号|选课课号|课序号|课程类别)[:(]/.test(s));
  let name = '', teacher = '', location = '';
  const unmarked = [];
  for (const part of parts) {
    const pair = /^([^:]{1,12}):\s*(.+)$/.exec(part);
    const field = pair && HEADER_MAP.get(pair[1].replace(/\s/g, ''));
    if (field === 'teacher') teacher = pair[2];
    else if (field === 'location') location = pair[2];
    else if (field === 'name') name = pair[2];
    else if (!field) unmarked.push(part);
  }
  if (!name) {
    name = unmarked.shift() ?? '';
    const inline = /^(.+?)\s+(\S{1,12}(?:老师|教授|讲师))$/.exec(name);
    if (inline) { name = inline[1]; teacher ||= inline[2]; }
  }
  for (const part of unmarked) {
    if (!location && /[0-9]|教室|馆|楼|实验室|操场|校区|机房|中心|礼堂|线上/.test(part)) location = part;
    else if (!teacher) teacher = part;
    else if (!location) location = part;
  }
  return {
    name, teacher, location, weekday: day, weeks: weeks(weekText), time,
    period: period ? periods(period[1]) : rowPeriod,
  };
}

function rowLabel(row, before) {
  const labels = [];
  for (let col = 0; col < before; col++) {
    const value = clean(row?.[col]?.value);
    if (value) labels.push(value);
  }
  const time = RANGE.exec(labels.join(' '))?.[0] || '';
  for (const label of labels.reverse()) {
    const plain = label.replace(RANGE, '').replace(/(?:上午|下午|晚上|早上|中午|夜间)/g, '').trim();
    const period = periods(PERIOD.exec(plain)?.[1] || plain);
    if (period) return { time, period };
  }
  return { time, period: null };
}

function gridCourses(grid, r, days, accept, warn) {
  const line = grid[r];
  const before = days[0].col;
  const start = rowLabel(line, before);
  for (const { col, day } of days) {
    const cell = line[col];
    if (!cell || cell.row !== r || cell.col !== col || !cell.value || NO_COURSE.test(cell.value)) continue;
    if (cell.cols > 1) {
      warn('跨多个星期列的内容无法确定上课日，已跳过。');
      continue;
    }
    let { period, time } = start;
    if (cell.rows > 1) {
      const end = rowLabel(grid[r + cell.rows - 1], before);
      if (period) period = [period[0], end.period?.[1] ?? period[1] + cell.rows - 1];
      if (time && end.time) time = time.split('-')[0] + '-' + end.time.split('-')[1];
    }
    for (const block of courseBlocks(cell.value)) {
      if (!block.trim() || NO_COURSE.test(block.trim())) continue;
      accept(gridCourse(block, day, period, time));
    }
  }
}

function extract(tables, bells) {
  const courses = [], warnings = [];
  let omitted = 0;
  function warn(text) {
    if (warnings.length < 24) warnings.push(text);
    else omitted++;
  }
  tables.forEach((grid, ti) => {
    let header = null;
    grid.forEach((line, r) => {
      const found = detectHeader(line);
      if (found) { header = found; return; }
      if (!header) return;
      const problem = msg => warn((tables.length > 1 ? '表 ' + (ti + 1) + '，' : '') + '第 ' + (r + 1) + ' 行：' + msg);
      function accept(info) {
        const { name, teacher, location, weekday, weeks } = info;
        if (!name || NO_COURSE.test(name)) return;
        if (weekday === null) return problem('未识别星期，已跳过。');
        if (weeks === null) return problem('周次无效，请按 1-16周 或 1-16周(单) 等格式填写。');
        const slot = timing(info, bells);
        if (!slot) return problem('无法确定时间、节次未配置或时长超过 300 分钟，已跳过。');
        if (name.length > 160 || teacher.length > 100 || location.length > 160) return problem('课程名称、教师或地点过长，已跳过。');
        if (courses.length >= MAX_COURSES) throw new Error('课程数量超过 500 条，请分批导入。');
        courses.push({ name, teacher, location, weekday, weeks, ...slot });
      }
      if (header.columns) accept(rowCourse(line, header.columns));
      else gridCourses(grid, r, header.days, accept, problem);
    });
  });
  if (!courses.length) throw new Error(warnings[0] || '未识别课程。请导出带星期列和节次行的周课表，或包含课程名称、星期和时间的明细表。');
  if (omitted) warnings.push('另有 ' + omitted + ' 条未显示的提示，请核对原表。');
  return { courses, warnings };
}

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('gb18030').decode(bytes);
  }
}

export async function parseSchedule(file, options = {}) {
  if (!file || typeof file.arrayBuffer !== 'function') throw new Error('请选择本机导出的课表文件。');
  if (file.size > MAX_SIZE) throw new Error('课表文件不能超过 5 MiB，请精简文件后重试。');
  let bytes;
  try { bytes = new Uint8Array(await file.arrayBuffer()); }
  catch { throw new Error('无法读取所选文件，请重新选择课表。'); }
  if (!bytes.length) throw new Error('所选文件为空，请重新导出课表。');
  if (bytes.length > MAX_SIZE) throw new Error('课表文件不能超过 5 MiB，请精简文件后重试。');
  let tables;
  if (bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4) {
    tables = await xlsxTables(bytes);
  } else if (bytes[0] === 0xd0 && bytes[1] === 0xcf) {
    throw new Error('不支持旧版二进制 .xls 或加密工作簿。请用 Excel 或 WPS 另存为未加密的 .xlsx 后导入。');
  } else {
    const source = decode(bytes);
    if (/<table(?:\s|>)/i.test(source)) tables = htmlTables(source);
    else if (source.includes('\0') || /\.(?:xls|xlsx)$/i.test(file.name || '')) {
      throw new Error('无法识别该表格，请用 Excel 或 WPS 另存为 .xlsx 或 CSV 后导入。');
    } else tables = [delimitedTable(source)];
  }
  return extract(tables, options.bells || DEFAULT_BELLS);
}

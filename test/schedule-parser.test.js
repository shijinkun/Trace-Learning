import test from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync, crc32 } from 'node:zlib';
import { parseSchedule, DEFAULT_BELLS } from '../public/schedule-parser.js';

function read(text, name = '课表.csv', options) {
  return parseSchedule(new File([text], name), options);
}

test('中文明细表支持自定义节次、逗号周次和单双周，教室保留引号', async () => {
  const bells = [{ start: '08:05', end: '08:50' }, { start: '09:00', end: '09:45' }];
  const { courses, warnings } = await read([
    '个人课表',
    '课程名称,任课教师,星期,节次,周次,上课地点',
    '大学英语,陈老师,星期日,1-2,"1-4,7-8周","东楼 ""A"" 203"',
    '代数,叶老师,周三,第1节,1-6周(单),理学楼 B206',
    '人文通识,,7,2,2-8周(双),',
  ].join('\r\n'), '导出.csv', { bells });
  assert.deepEqual(warnings, []);
  assert.deepEqual(courses[0], {
    name: '大学英语', teacher: '陈老师', weekday: 0, startTime: '08:05', duration: 100,
    weeks: [1, 2, 3, 4, 7, 8], location: '东楼 "A" 203', periods: '1-2',
  });
  assert.deepEqual(courses[1].weeks, [1, 3, 5]);
  assert.equal(courses[1].duration, 45);
  assert.equal(courses[2].weekday, 0);
  assert.deepEqual(courses[2].weeks, [2, 4, 6, 8]);
});

test('英文 TSV 与数字星期保留时间，异常周次、星期和超长课程会提示', async () => {
  const { courses, warnings } = await read([
    'Course Name\tInstructor\tDay of Week\tStartTime\tDuration (min)\tRoom\tWeeks',
    'Design\t李老师\tMonday\t8:15\t300\tR201\t1-8 (even)',
    'Science\t\t0\t23:20\t80\t\t',
    '超长\t\tTue\t09:00\t301\t\t',
    '无效周次\t\t3\t10:00\t45\t\t1-54',
    '未安排\t\tTBA\t10:00\t45\t\t1-16',
  ].join('\n'), 'export.tsv');
  assert.equal(courses.length, 2);
  assert.equal(warnings.length, 3);
  assert.equal(courses[0].weekday, 1);
  assert.equal(courses[0].startTime, '08:15');
  assert.equal(courses[0].duration, 300);
  assert.deepEqual(courses[0].weeks, [2, 4, 6, 8]);
  assert.equal(courses[1].weekday, 0);
  assert.deepEqual(courses[1].weeks, []);
});

test('正方课表合并行及强智节次标记，网页脚本、外部资源、隐藏文字均不参与课程', async () => {
  const html = '<!doctype html><html><head><link href="https://example.invalid/s.css"></head><body>' +
    '<script>throw new Error("不允许执行")</script>' +
    '<table><tr><th colspan="4">本学期个人课表</th></tr>' +
    '<tr><th colspan="2">时间</th><th>星期一</th><th>星期天</th></tr>' +
    '<tr><th rowspan="2">上午</th><th>第1节</th><td rowspan="2">' +
    '<div>高数 &amp; 代数<br>任课教师：林老师<br>1-8周(单)<br>教室：理学楼 A101</div>' +
    '<img src="https://example.invalid/p.png"><span style="display:none">隐藏</span>' +
    '<script>fetch("https://example.invalid/")</script></td><td></td></tr>' +
    '<tr><th>第2节</th><td>写作<br>朱老师<br>2-6(周)[02-03节]<br>文学院 201</td></tr></table></body></html>';
  const { courses, warnings } = await read(html, '教学管理.xls');
  assert.deepEqual(warnings, []);
  assert.equal(courses.length, 2);
  assert.deepEqual(courses[0], {
    name: '高数 & 代数', teacher: '林老师', location: '理学楼 A101',
    weekday: 1, startTime: '08:00', duration: 100, weeks: [1, 3, 5, 7], periods: '1-2',
  });
  assert.equal(courses[1].weekday, 0);
  assert.equal(courses[1].periods, '2-3');
  assert.equal(courses[1].startTime, DEFAULT_BELLS[1].start);
});

test('网格 CSV 保留换行，同一格不同周段的两门课独立解析', async () => {
  const sample = '节次,周一,周二\n第一节,"物理\n李老师\n1-4周\n理科楼 101\n-----\n化学\n杨老师\n5-8周\n实验楼 206",\n';
  const { courses } = await read(sample);
  assert.deepEqual(courses.map(c => [c.name, c.weeks]), [['物理', [1, 2, 3, 4]], ['化学', [5, 6, 7, 8]]]);
});

test('教室末尾数字不会串入下一行节次，未用分隔线的同格课程可按周次拆分', async () => {
  const html = '<table><tr><th>节次</th><th>星期一</th><th>星期六</th></tr><tr><th>1-2节</th>' +
    '<td>线性代数<br>教师：李华<br>教室：一教301<br>节次：第1-2节<br>周次：1-8(单)周</td>' +
    '<td>概率论<br>张老师<br>1-4周<br>教一 101<br>大学语文<br>王老师<br>5-8周<br>教二 203</td>' +
    '</tr></table>';
  const { courses } = await read(html, '课表.html');
  assert.deepEqual(courses.map(c => [c.name, c.location, c.periods, c.weeks]), [
    ['线性代数', '一教301', '1-2', [1, 3, 5, 7]],
    ['概率论', '教一 101', '1-2', [1, 2, 3, 4]],
    ['大学语文', '教二 203', '1-2', [5, 6, 7, 8]],
  ]);
});

test('一行一个课程的起止时间、合并名称、合并教师和多种周次写法', async () => {
  const { courses } = await read('<table><tr><th>课程</th><th>教师</th><th>星期</th><th>上课时间</th><th>周次</th></tr>' +
    '<tr><td rowspan="2">设计基础</td><td rowspan="2">尤老师</td><td>星期五</td><td>09:00至10:30</td><td>1-6双周</td></tr>' +
    '<tr><td>星期三</td><td>08:10—09:50</td><td>1、4、8周</td></tr></table>', '导出.html');
  assert.deepEqual(courses.map(c => [c.name, c.teacher, c.weekday, c.duration, c.weeks]), [
    ['设计基础', '尤老师', 5, 90, [2, 4, 6]], ['设计基础', '尤老师', 3, 100, [1, 4, 8]],
  ]);
});

// 真实 DEFLATE 数据和 ZIP 中央目录，测试运行时构造，不保存教务文件。
function zip(files) {
  const parts = [], directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const path = Buffer.from(name), source = Buffer.from(text), compressed = deflateRawSync(source);
    const header = Buffer.alloc(30);
    header.writeUInt32LE(0x04034b50, 0);
    header.writeUInt16LE(20, 4);
    header.writeUInt16LE(8, 8);
    header.writeUInt32LE(crc32(source), 14);
    header.writeUInt32LE(compressed.length, 18);
    header.writeUInt32LE(source.length, 22);
    header.writeUInt16LE(path.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    header.copy(entry, 6, 4);
    entry.writeUInt32LE(offset, 42);
    parts.push(header, path, compressed);
    directory.push(entry, path);
    offset += header.length + path.length + compressed.length;
  }
  const central = Buffer.concat(directory);
  const tail = Buffer.alloc(22);
  tail.writeUInt32LE(0x06054b50);
  tail.writeUInt16LE(directory.length / 2, 8);
  tail.writeUInt16LE(directory.length / 2, 10);
  tail.writeUInt32LE(central.length, 12);
  tail.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, central, tail]);
}

test('XLSX 解压共享富文本、内联文字、合并区域，隐藏工作表不计入结果', async () => {
  const sheet = '<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>节次</t></is></c>' +
    '<c r="B1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>' +
    '<row r="2"><c r="A2"><v>1</v></c><c r="B2" t="s"><v>2</v></c></row>' +
    '<row r="3"><c r="A3"><v>2</v></c></row></sheetData>' +
    '<mergeCells count="1"><mergeCell ref="B2:B3"/></mergeCells></worksheet>';
  const file = zip({
    'xl/workbook.xml': '<workbook><sheets><sheet r:id="visible"/><sheet state="hidden" r:id="secret"/></sheets></workbook>',
    'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="visible" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="secret" Target="/xl/worksheets/sheet2.xml"/></Relationships>',
    'xl/sharedStrings.xml': '<sst><si><t>周一</t></si><si><t>周日</t></si>' +
      '<si><r><t>程序设计</t></r><r><t>&#10;邱老师&#10;1-4周&#10;机房 B101</t></r></si></sst>',
    'xl/worksheets/sheet1.xml': sheet, 'xl/worksheets/sheet2.xml': sheet,
  });
  const { courses, warnings } = await read(file, '课表.xlsx');
  assert.deepEqual(warnings, []);
  assert.deepEqual(courses, [{
    name: '程序设计', teacher: '邱老师', location: '机房 B101', weekday: 1,
    startTime: '08:00', duration: 100, weeks: [1, 2, 3, 4], periods: '1-2',
  }]);
});

test('空白、二进制 XLS、损坏 ZIP、越界文件和异常合并范围提供中文提示', async () => {
  await assert.rejects(read(''), /为空/);
  await assert.rejects(read(Uint8Array.of(0xd0, 0xcf, 0x11, 0xe0), '旧文件.xls'), /另存为.*\.xlsx/);
  await assert.rejects(read(Uint8Array.of(0x50, 0x4b, 3, 4), '损坏.xlsx'), /XLSX/);
  await assert.rejects(read('<table><tr><td rowspan="9999999">超限</td></tr></table>', '表.html'), /范围过大/);
  await assert.rejects(parseSchedule({ size: 6 * 1024 * 1024, arrayBuffer: () => { throw Error(); } }), /5 MiB/);
  await assert.rejects(read('没有课表数据'), /未识别课程/);
  await assert.rejects(read('课程,星期,上课时间\n"化学,一,08:00-09:20'), /引号/);
});

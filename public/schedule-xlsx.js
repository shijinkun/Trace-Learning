import { makeGrid, checkGrid, entities, tokens } from './schedule-table.js';

const LIMIT = 8 * 1024 * 1024;
const decoder = new TextDecoder('utf-8', { fatal: true });
const broken = () => new Error('无法读取 XLSX 工作簿，请用表格软件重新另存为 .xlsx 后再试。');

// 只读取工作簿、共享字符串和工作表，不解压媒体、宏、嵌入对象或外部关系。
function archive(bytes) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u16 = offset => view.getUint16(offset, true);
  const u32 = offset => view.getUint32(offset, true);
  let end = bytes.length - 22;
  while (end >= Math.max(0, bytes.length - 65557) && u32(end) !== 0x06054b50) end--;
  if (end < 0 || u32(end) !== 0x06054b50) throw broken();
  const size = u16(end + 10);
  if (!size || size > 512) throw new Error('工作簿包含过多内容，请仅保留一张课表后重试。');
  const entries = new Map();
  let cursor = u32(end + 16);
  for (let i = 0; i < size; i++) {
    if (cursor + 46 > end || u32(cursor) !== 0x02014b50) throw broken();
    const nameSize = u16(cursor + 28);
    const next = cursor + 46 + nameSize + u16(cursor + 30) + u16(cursor + 32);
    if (next > end || nameSize > 1024) throw broken();
    const name = new TextDecoder().decode(bytes.subarray(cursor + 46, cursor + 46 + nameSize));
    if (/^xl\/(?:sharedStrings\.xml|workbook\.xml|_rels\/workbook\.xml\.rels|worksheets\/[\w-]+\.xml)$/.test(name)) {
      if (entries.has(name)) throw broken();
      entries.set(name, cursor);
    }
    cursor = next;
  }

  let remaining = LIMIT;
  async function read(name) {
    if (!entries.has(name)) return '';
    const start = entries.get(name);
    const packed = u32(start + 20);
    const length = u32(start + 24);
    const method = u16(start + 10);
    const local = u32(start + 42);
    if (u16(start + 8) & 1) throw new Error('请先解除工作簿密码保护，再重新导入。');
    if (length > remaining) throw new Error('课表解压后超过 8 MiB，请移除无关工作表。');
    remaining -= length;
    if (local + 30 > end || u32(local) !== 0x04034b50) throw broken();
    const body = local + 30 + u16(local + 26) + u16(local + 28);
    if (body + packed > end) throw broken();
    const data = bytes.subarray(body, body + packed);
    if (method === 0 && packed === length) return decoder.decode(data);
    if (method !== 8) throw broken();
    if (typeof DecompressionStream !== 'function') throw new Error('浏览器不支持解压 XLSX，请更新浏览器或改用 CSV。');
    const stream = new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
    const reader = stream.getReader();
    const output = new Uint8Array(length);
    let offset = 0;
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      if (offset + value.length > length) {
        await reader.cancel();
        throw broken();
      }
      output.set(value, offset);
      offset += value.length;
    }
    if (offset !== length) throw broken();
    return decoder.decode(output);
  }
  return { read, entries };
}

function decodeValue(s) {
  return entities(s).replace(/_x000[ad]_/gi, '\n');
}

function sharedStrings(xml) {
  const strings = [];
  let value = '', capture = false;
  for (const { text, name, close } of tokens(xml)) {
    if (name === 'si' && close) {
      if (strings.length >= 40000) throw new Error('工作簿文本过多，请精简后重试。');
      strings.push(decodeValue(value));
      value = '';
    } else if (name === 't') capture = !close;
    else if (capture && text) value += text;
  }
  return strings;
}

function position(ref) {
  const m = /^([A-Z]{1,3})(\d{1,7})$/i.exec(ref);
  if (!m) throw broken();
  let c = 0;
  for (const letter of m[1].toUpperCase()) c = c * 26 + letter.charCodeAt(0) - 64;
  return [Number(m[2]) - 1, c - 1];
}

function worksheet(xml, strings) {
  const { grid, put } = makeGrid();
  const hiddenCols = new Set();
  let row = -1, col = -1, cell = null, capture = false, hidden = false;
  for (const { text, name, attrs, close } of tokens(xml)) {
    if (name === 'col' && !close && /^(1|true)$/.test(attrs.hidden)) {
      for (let c = Math.max(1, Number(attrs.min)); c <= Math.min(128, Number(attrs.max)); c++) hiddenCols.add(c - 1);
    } else if (name === 'row' && !close) {
      row = attrs.r ? Number(attrs.r) - 1 : row + 1;
      col = -1;
      hidden = /^(1|true)$/.test(attrs.hidden);
    } else if (name === 'c') {
      if (!close) {
        if (attrs.r) [row, col] = position(attrs.r);
        else col++;
        cell = { type: attrs.t, value: '' };
      } else if (cell) {
        if (cell.value && !hidden && !hiddenCols.has(col) && cell.type !== 'e') {
          const value = cell.type === 's' ? strings[Number(cell.value)] : decodeValue(cell.value);
          if (value !== undefined) put(row, col, value);
        }
        cell = null;
        capture = false;
      }
    } else if (cell && (name === 't' || name === 'v')) capture = !close;
    else if (cell && capture && text) cell.value += text;
    else if (name === 'mergecell' && !close && attrs.ref) {
      const [first, last] = attrs.ref.split(':');
      if (!last) continue;
      const [r, c] = position(first);
      const [bottom, right] = position(last);
      if (!grid[r]?.[c]) continue;
      checkGrid(bottom, right);
      put(r, c, grid[r][c].value, bottom - r + 1, right - c + 1);
    }
  }
  return grid;
}

export async function xlsxTables(bytes) {
  try {
    const { read, entries } = archive(bytes);
    const rels = new Map();
    for (const { name, close, attrs } of tokens(await read('xl/_rels/workbook.xml.rels'))) {
      if (name !== 'relationship' || close || attrs.targetmode?.toLowerCase() === 'external') continue;
      const path = attrs.target?.startsWith('/') ? attrs.target.slice(1) : 'xl/' + attrs.target;
      if (entries.has(path) && path.startsWith('xl/worksheets/')) rels.set(attrs.id, path);
    }
    const paths = new Set();
    const declared = await read('xl/workbook.xml');
    for (const { name, close, attrs } of tokens(declared)) {
      if (name !== 'sheet' || close || /hidden/i.test(attrs.state)) continue;
      const path = rels.get(attrs['r:id']);
      if (path) paths.add(path);
    }
    if (!declared || !rels.size) {
      for (const path of entries.keys()) if (path.startsWith('xl/worksheets/')) paths.add(path);
    }
    if (!paths.size) throw new Error('工作簿中没有找到可见工作表，请检查文件或另存为 .xlsx。');
    if (paths.size > 12) throw new Error('可见工作表超过 12 张，请只保留要导入的课表。');
    const strings = sharedStrings(await read('xl/sharedStrings.xml'));
    const tables = [];
    for (const path of paths) tables.push(worksheet(await read(path), strings));
    return tables;
  } catch (error) {
    if (error instanceof RangeError || error instanceof TypeError) throw broken();
    throw error;
  }
}

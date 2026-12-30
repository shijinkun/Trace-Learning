// 三种输入统一到同一个稀疏表格。合并区域共用一个单元对象，不复制其中的文本。
const MAX_ROWS = 1500;
const MAX_COLS = 128;
const MAX_CELLS = 40000;
const MAX_TEXT = 8192;

export function checkGrid(row, col) {
  if (!Number.isInteger(row) || row < 0 || row >= MAX_ROWS ||
      !Number.isInteger(col) || col < 0 || col >= MAX_COLS) {
    throw new Error('表格范围过大，请只保留个人课表，最多 1500 行、128 列。');
  }
}

export function makeGrid() {
  const grid = [];
  let cells = 0;
  function put(row, col, value, rows = 1, cols = 1) {
    checkGrid(row, col);
    checkGrid(row + rows - 1, col + cols - 1);
    if (rows < 1 || cols < 1 || (cells += rows * cols) > MAX_CELLS || value.length > MAX_TEXT) {
      throw new Error('课程表过大或合并范围无效，请缩小表格后重试。');
    }
    const cell = { row, col, rows, cols, value: value.trim() };
    for (let r = row; r < row + rows; r++) {
      const line = grid[r] ??= [];
      for (let c = col; c < col + cols; c++) line[c] = cell;
    }
  }
  return { grid, put };
}

export function entities(s) {
  return s.replace(/&(#x[\da-f]{1,6}|#\d{1,7}|nbsp|amp|apos|quot|lt|gt|ensp|emsp);/gi, (_, key) => {
    const part = key.toLowerCase();
    if (key[0] !== '#') return ({ amp: '&', lt: '<', gt: '>', apos: "'", quot: '"' })[part] ?? ' ';
    const n = part[1] === 'x' ? parseInt(part.slice(2), 16) : Number(part.slice(1));
    return n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : '';
  });
}

// 只提取标记和文本，不创建 DOM 节点、不解释实体声明、样式、脚本或链接。
export function* tokens(source) {
  const re = /<!--|<([^<>]{1,4096})>/g;
  let from = 0, total = 0;
  let m;
  while ((m = re.exec(source))) {
    if (++total > 200000) throw new Error('表格标记过多，请仅导出个人课表。');
    if (m.index > from) yield { text: source.slice(from, m.index) };
    from = m.index + m[0].length;
    if (!m[1]) {
      const end = source.indexOf('-->', from);
      if (end < 0) return;
      from = re.lastIndex = end + 3;
      continue;
    }
    const tag = /^(\/?)(?:[\w-]+:)?([\w-]+)\b/.exec(m[1]);
    if (!tag) continue;
    const attrs = Object.create(null);
    const params = /([\w:.-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g;
    for (const a of m[1].slice(tag[0].length).matchAll(params)) {
      attrs[a[1].toLowerCase()] = a[2] ?? a[3] ?? a[4] ?? '';
    }
    const name = tag[2].toLowerCase();
    yield { name, attrs, close: Boolean(tag[1]) };
    if (!tag[1] && m[1].endsWith('/')) yield { name, attrs, close: true };
  }
}

export function htmlTables(source) {
  const tables = [];
  const parents = [];
  let current = null;
  let skipped = '';
  let hidden = 0;
  const voidTag = /^(?:br|img|input|source|link|hr|meta|area|base|col|embed|param|track|wbr)$/;
  function finish() {
    const { cell, row, col } = current;
    if (!cell) return;
    const value = entities(cell.text).replace(/[ \t]+/g, ' ').replace(/ *\n */g, '\n');
    current.put(row, col, value, cell.rows, cell.cols);
    current.col += cell.cols;
    current.cell = null;
  }
  for (const { text, name, attrs, close } of tokens(source)) {
    if (skipped) {
      if (close && name === skipped) skipped = '';
      continue;
    }
    if (text !== undefined) {
      if (current?.cell && !hidden) {
        current.cell.text += text.replace(/\s+/g, ' ');
        if (current.cell.text.length > MAX_TEXT) throw new Error('单元格内容过长，请精简后重试。');
      }
      continue;
    }
    if (!close && /^(script|style|noscript|iframe|object|template|svg|head)$/.test(name)) {
      skipped = name;
      continue;
    }
    if (hidden) {
      if (!voidTag.test(name)) hidden += close ? -1 : 1;
      continue;
    }
    if (voidTag.test(name)) {
      if (current?.cell && !close && (name === 'br' || name === 'hr')) current.cell.text += name === 'hr' ? '\n----\n' : '\n';
      continue;
    }
    if (!close && ('hidden' in attrs || attrs['aria-hidden'] === 'true' || /display\s*:\s*none|visibility\s*:\s*hidden/i.test(attrs.style || ''))) {
      hidden = 1;
      continue;
    }
    if (name === 'table') {
      if (close) {
        if (current) finish();
        current = parents.pop() ?? null;
      } else {
        if (tables.length >= 24) throw new Error('网页表格过多，请单独导出课表。');
        parents.push(current);
        current = { ...makeGrid(), row: -1, col: 0, cell: null };
        tables.push(current.grid);
      }
      continue;
    }
    if (!current) continue;
    if (name === 'tr') {
      finish();
      if (!close) {
        current.row++;
        current.col = 0;
        checkGrid(current.row, 0);
      }
    } else if (name === 'td' || name === 'th') {
      finish();
      if (!close) {
        if (current.row < 0) current.row = 0;
        while (current.grid[current.row]?.[current.col]) current.col++;
        current.cell = { rows: Number(attrs.rowspan || 1), cols: Number(attrs.colspan || 1), text: '' };
      }
    } else if (current.cell && /^(?:p|div|li|section)$/.test(name) && current.cell.text.trimEnd()) {
      if (!current.cell.text.endsWith('\n')) current.cell.text += '\n';
    }
  }
  if (current) finish();
  return tables;
}

export function delimitedTable(raw) {
  const source = raw.replace(/\r\n?/g, '\n');
  const lines = source.slice(0, 8192).split('\n').slice(0, 12);
  const delimiter = lines.some(line => line.includes('\t')) ? '\t'
    : lines.some(line => (line.match(/;/g)?.length ?? 0) >= 2) ? ';' : ',';
  const { grid, put } = makeGrid();
  let row = 0, col = 0, value = '', quoted = false;
  for (let i = 0; i <= source.length; i++) {
    const c = source[i];
    if (quoted) {
      if (c !== '"') value += c ?? '';
      else if (source[i + 1] === '"') { value += '"'; i++; }
      else quoted = false;
    } else if (c === '"' && !value) quoted = true;
    else if (c === delimiter || c === '\n' || c === undefined) {
      if (value || col || c === delimiter) put(row, col++, value);
      value = '';
      if (c !== delimiter) { row++; col = 0; }
    } else value += c;
    if (value.length > MAX_TEXT) throw new Error('单元格过长，请检查文件是否为课程表。');
  }
  if (quoted) throw new Error('CSV 引号未闭合，请重新导出课表。');
  return grid;
}

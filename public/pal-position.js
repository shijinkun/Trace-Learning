// 位置只依赖可移动区域。视口小于控件时优先保证左上角可见。
function range(viewport, box, margin) {
  const span = (screen, size) => {
    const space = Math.max(0, screen - size);
    const start = Math.min(Math.max(0, margin), space / 2);
    return { start, extent: space - 2 * start };
  };
  return [span(viewport.width,box.width), span(viewport.height,box.height)];
}
const unit = n => Math.min(1, Math.max(0,n));
const valid = point => Number.isFinite(point?.x) && Number.isFinite(point?.y);
export function relativePosition(point, viewport, box, margin = 12) {
  if (!valid(point)) return {x:1,y:1};
  const [a,b] = range(viewport,box,margin);
  const norm = (v,{start,extent}) => extent ? unit((v-start)/extent) : .5;
  return {x:norm(point.x,a), y:norm(point.y,b)};
}

export function restorePosition(relative, viewport, box, margin = 12) {
  const [a,b] = range(viewport,box,margin);
  const point = valid(relative) ? relative : {x:1,y:1};
  return {x:a.start + a.extent * unit(point.x), y:b.start + b.extent * unit(point.y)};
}

export function constrainPosition(point, viewport, box, margin = 12) {
  return restorePosition(relativePosition(point,viewport,box,margin),viewport,box,margin);
}

// 只调整本次显示的位置，不改变用户拖动后保存的坐标。
export function avoidComposer(point, viewport, box, rect) {
  const gap = 12;
  if (!rect?.width || point.x >= rect.right + gap || point.x + box.width <= rect.left - gap ||
      point.y >= rect.bottom + gap || point.y + box.height <= rect.top - gap) return point;
  const below = rect.bottom + gap;
  const above = rect.top - box.height - gap;
  const y = below + box.height <= viewport.height - gap ? below : above;
  return constrainPosition({ x:point.x, y }, viewport, box);
}

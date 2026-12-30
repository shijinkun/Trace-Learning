export function modelMode(value) {
  return value === 'duanyan' || value === 'deepseek' ? value : 'local';
}

export function modelName(value) {
  return value === 'duanyan' ? '书生·端砚' : value === 'deepseek' ? 'DeepSeek' : '本地检索';
}

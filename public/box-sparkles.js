import { create } from './canvas-confetti.js';

const palettes = {
  常见: { count: 22, colors: ['#82BFFF', '#FFFFFF', '#6586F3', '#CBF4FF'] },
  稀有: { count: 30, colors: ['#AA8BFF', '#FFCE73', '#E8D7FF', '#FFFFFF', '#826BF2'] },
  典藏: { count: 40, colors: ['#FFBE56', '#FFF1AC', '#F58EA9', '#FFFFFF', '#FFC2C2'] }
};

// 每个弹窗使用独立画布，触发时再量取尺寸，避免弹窗挂载前得到零宽高。
export function createSparkles(canvas) {
  let fire;
  let closed = false;

  function destroy() {
    if (closed) return;
    closed = true;
    try { fire?.reset(); } catch { /* 画布可能已卸载。 */ }
    fire = null;
    if (canvas) canvas.width = canvas.height = 0;
  }

  function burst(rarity) {
    if (closed || !canvas) return;
    try {
      if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height || !canvas.getContext('2d')) return;

      const dpr = Math.min(2, globalThis.devicePixelRatio || 1);
      const compact = width < 380 || height < 400;
      const { count, colors } = palettes[rarity] || palettes.常见;
      const scale = Math.min(width / 400, height / 490, 1.2);
      fire?.reset();
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      fire ??= create(canvas, { useWorker: false, resize: false, disableForReducedMotion: true });

      // 两束从奖品底部向外散开，给中间的装扮和名称留出阅读空间。
      for (const direction of [-1, 1]) {
        const animation = fire({
          origin: { x: 0.5 + direction * 0.09, y: 0.64 },
          angle: 90 - direction * 29,
          spread: 32,
          particleCount: Math.round(count * (compact ? 0.32 : 0.5)),
          shapes: ['square', 'star', 'square'],
          colors,
          startVelocity: 25 * scale * dpr,
          gravity: 1.12 * scale * dpr,
          scalar: (compact ? 0.58 : 0.72) * dpr,
          decay: 0.93,
          ticks: 72
        });
        animation?.catch(destroy);
      }
    } catch {
      // 特效失败时继续展示已获得的装扮。
      destroy();
    }
  }

  return { burst, destroy };
}

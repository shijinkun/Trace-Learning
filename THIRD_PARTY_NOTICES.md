# 第三方声明 · Third-party notices

芽迹的个人非商业自用限制仅适用于项目原创部分。第三方组件保留各自的版权和许可。下列 ISC 许可仅适用于对应组件。

Trace’s personal, non-commercial use restriction applies only to the project’s original work. Third-party components retain their own copyrights and licenses. The ISC license below covers only the named component.

## canvas-confetti 1.9.4

[上游项目 · Upstream](https://github.com/catdad/canvas-confetti) · [随附源码 · Bundled source](public/canvas-confetti.js) · [调用位置 · Integration](public/box-sparkles.js)

盲盒开启时的星屑效果使用随附的 canvas-confetti。源文件开头保留了以下许可原文。

The blind-box reveal uses the bundled canvas-confetti library. Its source file retains the following notice.

```text
ISC License

Copyright (c) 2020, Kiril Vatev

Permission to use, copy, modify, and/or distribute this software for any
purpose with or without fee is hereby granted, provided that the above
copyright notice and this permission notice appear in all copies.

THE SOFTWARE IS PROVIDED "AS IS" AND THE AUTHOR DISCLAIMS ALL WARRANTIES
WITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF
MERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR
ANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES
WHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN
ACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF
OR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.
```

## 设计参考 · Design references

[Fancy UI](https://github.com/RamaHerbin/fancy-ui) 和 [React Cards Opening](https://github.com/BetterTyped/react-cards-opening) 为开盖与翻卡的动画节奏提供了参考。项目不依赖这两个库。盒面和卡背由[本地 SVG 代码](public/box-art.js)绘制。

Fancy UI and React Cards Opening inspired the timing of the unboxing and card-flip animations. Neither is a runtime dependency. Local SVG code draws the box and card backs.

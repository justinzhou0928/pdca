> 本文件是「高级感界面设计」技能的分册，章节编号与主文件目录一致；文中"见 X 节"指向对应分册。返回：[SKILL.md](../SKILL.md)

## 6. 性能与无障碍护栏

### 6.A 硬件加速
* 只对 `transform` 和 `opacity` 做动画。绝不对 `top`、`left`、`width`、`height` 做动画。
* 节制使用 `will-change: transform`——只加在真正会动的元素上。

### 6.B 减弱动效（强制）
* **`MOTION_INTENSITY > 3` 的任何动效都必须响应 `prefers-reduced-motion`。**没有商量余地。
* Motion 中：用 `useReducedMotion()` 包裹并降级为静态。
* CSS 中：动画放在 `@media (prefers-reduced-motion: no-preference)` 之后，或在 `@media (prefers-reduced-motion: reduce)` 下提供禁用覆盖块。
* 无限循环、视差、滚动接管、磁吸物理在减弱动效模式下必须坍缩为静态/瞬时。

### 6.C 暗色模式（面向消费者的页面强制）
* **从一开始就为两种模式设计。**未经用户明确指示，绝不只交付浅色或只交付深色。
* 用 Tailwind `dark:` 变体或 CSS 变量承载设计变量。一个项目只选一种策略。
* **此处不规定具体的暗色模式颜色。**由简报决定。两种模式下都要保持视觉层级、品牌识别度和 WCAG AA 对比度（正文争取 AAA）。
* 尊重 `prefers-color-scheme: dark`。除非品牌坚持单一模式，默认跟随系统偏好。

### 6.D Core Web Vitals 目标
* **LCP** < 2.5s。主视觉图片必须 `next/image priority` 或预加载。
* **INP** < 200ms。重活移出主线程。
* **CLS** < 0.1。为图片、字体、嵌入内容预留空间。
* 宣布页面完成前先跑 Lighthouse。

### 6.E DOM 开销
* 颗粒/噪点滤镜只加在 fixed、`pointer-events-none` 的伪元素上（如 `fixed inset-0 z-[60] pointer-events-none`）。绝不加在滚动容器上——持续 GPU 重绘会摧毁移动端帧率。
* 关注包体积。Motion 不小，Three.js 很大。首屏以外的东西一律懒加载。

### 6.F Z-Index 克制
绝不乱刷 `z-50`、`z-10`。z-index 严格用于系统性层级语境（粘性导航、模态、遮罩、颗粒层）。在项目常量文件里记录 z-index 体系。

---

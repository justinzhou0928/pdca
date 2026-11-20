> 本文件是「高级感界面设计」技能的分册，章节编号与主文件目录一致；文中"见 X 节"指向对应分册。返回：[SKILL.md](../SKILL.md)

## 7. 刻度盘定义（技术参考）

### DESIGN_VARIANCE（1-10 级）
* **1-3（可预测）：**对称 CSS Grid（12 列、等 fr 单位）、等距内边距、居中对齐。
* **4-7（错位）：**`margin-top: -2rem` 叠压、混合图片宽高比（4:3 挨着 16:9）、左对齐标题压居中对齐数据。
* **8-10（非对称）：**瀑布流布局、分数单位 CSS Grid（`grid-template-columns: 2fr 1fr 1fr`）、大面积留白区（`padding-left: 20vw`）。
* **移动端覆盖：**4-10 级时，`md:` 以上的非对称布局在 `< 768px` 视口**必须**坍缩为严格单列（`w-full`、`px-4`、`py-8`）。

### MOTION_INTENSITY（1-10 级）
* **1-3（静态）：**无自动动画。仅 CSS `:hover` 和 `:active` 状态。`prefers-reduced-motion` 本来就是默认模式。
* **4-7（流畅 CSS）：**`transition: all 0.3s cubic-bezier(0.16, 1, 0.3, 1)`。入场用 `animation-delay` 级联。聚焦 `transform` 和 `opacity`。
* **8-10（高级编排）：**复杂滚动触发现显、视差、滚动驱动动画（CSS `animation-timeline` 或 GSAP ScrollTrigger）。使用 Motion 的可组合动画 API（`useScroll`、`useTransform`、`useSpring`）。**绝不使用 `window.addEventListener('scroll')`**——这是硬禁令，不是"尽量不用"。允许的替代方案见 5.D 节。

### VISUAL_DENSITY（1-10 级）
* **1-3（画廊）：**大量留白。超大区块间距（`py-32` 到 `py-48`）。昂贵、干净。
* **4-7（日常应用）：**标准 Web 应用间距（`py-16` 到 `py-24`）。
* **8-10（驾驶舱）：**紧凑内边距。不用卡片盒；1px 线分隔数据。强制：所有数字用 `font-mono`。

---

> 本文件是「高级感界面设计」技能的分册，章节编号与主文件目录一致；文中"见 X 节"指向对应分册。返回：[SKILL.md](../SKILL.md)

## 附录 C - Apple Liquid Glass：诚实的 Web 近似实现

**不要**把随机的 CSS 片段当成官方 Apple Liquid Glass。

### 什么是官方的
Apple 在**苹果平台**的人机界面指南（HIG）和开发者文档中记载了 Liquid Glass。它是贯穿苹果平台 UI 的动态材质。Apple 的原生实现属于苹果平台 API 和系统组件，**不是公开的 Web CSS 包**。

相关官方文档：
- Apple Human Interface Guidelines → Materials
- Apple Developer Documentation → Liquid Glass
- Apple Developer Documentation → Adopting Liquid Glass
- SwiftUI → Material

### 什么不是官方的
Apple 没有为普通网站发布 `liquid-glass.css`。

Web 近似实现可以用：
- `backdrop-filter`
- 透明背景
- 分层描边
- 高光叠加
- 渐变
- 动效
- 强对比度回退

但那是 **Web 玻璃拟态/毛玻璃近似**，不是官方 Apple Liquid Glass。注释中必须如此标注。

### 更稳妥的 Web 近似骨架

```css
.liquid-glass-web-approx {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  border-radius: 999px;
  border: 1px solid rgb(255 255 255 / .32);
  background:
    linear-gradient(135deg, rgb(255 255 255 / .30), rgb(255 255 255 / .08)),
    rgb(255 255 255 / .12);
  backdrop-filter: blur(24px) saturate(180%) contrast(1.05);
  -webkit-backdrop-filter: blur(24px) saturate(180%) contrast(1.05);
  box-shadow:
    inset 0 1px 0 rgb(255 255 255 / .48),
    inset 0 -1px 0 rgb(255 255 255 / .12),
    0 18px 60px rgb(0 0 0 / .18);
}

.liquid-glass-web-approx::before {
  content: "";
  position: absolute;
  inset: 0;
  z-index: -1;
  border-radius: inherit;
  background:
    radial-gradient(circle at 20% 0%, rgb(255 255 255 / .55), transparent 34%),
    linear-gradient(90deg, rgb(255 255 255 / .18), transparent 42%, rgb(255 255 255 / .14));
  pointer-events: none;
}

.liquid-glass-web-approx::after {
  content: "";
  position: absolute;
  inset: 1px;
  border-radius: inherit;
  border: 1px solid rgb(255 255 255 / .14);
  pointer-events: none;
}

@media (prefers-color-scheme: dark) {
  .liquid-glass-web-approx {
    border-color: rgb(255 255 255 / .18);
    background:
      linear-gradient(135deg, rgb(255 255 255 / .16), rgb(255 255 255 / .04)),
      rgb(15 23 42 / .42);
    box-shadow:
      inset 0 1px 0 rgb(255 255 255 / .22),
      0 18px 60px rgb(0 0 0 / .42);
  }
}

@media (prefers-reduced-transparency: reduce) {
  .liquid-glass-web-approx {
    background: rgb(255 255 255 / .96);
    backdrop-filter: none;
    -webkit-backdrop-filter: none;
  }
}
```

**重要：**`prefers-reduced-transparency` 的浏览器支持不均衡，务必实测。即使没有模糊效果也要保证足够对比度。

---

**附录结束。**以上安装命令是现实锚点。Apple Liquid Glass 骨架是已标注的近似实现，不是 Apple 官方发布的包。各设计系统的权威文档以官方为准（链接见第 2 节和附录 B）。

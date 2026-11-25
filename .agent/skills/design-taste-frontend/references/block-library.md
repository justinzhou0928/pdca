> 本文件是「高级感界面设计」技能的分册，章节编号与主文件目录一致；文中"见 X 节"指向对应分册。返回：[SKILL.md](../SKILL.md)

## 12. 区块库（契约——实现按迭代落入此处）

参考词汇表（第 10 节）负责命名模式，区块库用真实 props、真实动效规格和真实代码草图实现它们。

**状态：**schema 在此定义。区块将迭代添加。不遵循此 schema 不得自由发挥新区块。

### 12.A 文件位置
```
skills/taste-skill/blocks/
  hero/
    asymmetric-split.md
    editorial-manifesto.md
    kinetic-type.md
    ...
  feature/
    bento-grid.md
    sticky-scroll-stack.md
    zig-zag.md
    ...
  social-proof/
  pricing/
  cta/
  footer/
  navigation/
  portfolio/
  transition/
```

### 12.B 必需 frontmatter
```yaml
---
name: asymmetric-split-hero
category: hero
dial_compatibility:
  variance: [6, 10]
  motion: [3, 10]
  density: [2, 5]
when_to_use: "Landing pages with one strong asset and one strong message. Default hero for SaaS, agency, premium consumer."
not_for: "Editorial / manifesto launches where the message IS the design."
stack: ["react", "next", "tailwind", "motion"]
---
```

### 12.C 必需的正文小节
1. **视觉草图** —— 布局的简短 ASCII 图或文字描述。
2. **Props API** —— 组件接口。
3. **代码草图** —— 最小可运行实现（默认服务端组件，动效用客户端孤岛）。
4. **移动端回退** —— `< 768px` 的显式坍缩规则。
5. **动效变体** —— 每个 `MOTION_INTENSITY` 档位（1-3、4-7、8-10）一个变体。减弱动效回退必须显式。
6. **暗色模式说明** —— 该区块专属的设计变量策略。
7. **反模式** —— 该区块常见的做坏方式。
8. **参考** —— 生产环境真实案例链接。

### 12.D 区块库纪律
* 一个文件一个区块。不许多区块文件。
* 每个区块必须能独立工作（丢进页面即可渲染）。
* 每个区块必须通过交付前检查（第 14 节）。
* 依赖 2.A 节设计系统的区块放在 `blocks/<category>/<name>--<system>.md`（如 `feature/bento-grid--material.md`）。

---

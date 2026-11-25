> 本文件是「高级感界面设计」技能的分册，章节编号与主文件目录一致；文中"见 X 节"指向对应分册。返回：[SKILL.md](../SKILL.md)

## 5. 情境化主动技法

这些是工具，不是默认项。设计判读需要时才用。**以下没有任何一条默认适用，均需按需求简报显式判断后才启用。**

* **Liquid Glass / 玻璃拟态：**适合高端消费品、Apple 系、奢侈品牌或媒体叠加氛围。不适合仪表盘、公共部门或"无聊 B2B"。使用时要超出 `backdrop-blur`：加 1px 内描边（`border-white/10`）和微妙内阴影（`shadow-[inset_0_1px_0_rgba(255,255,255,0.1)]`）模拟物理边缘折射。为 `prefers-reduced-transparency` 提供纯色回退。
* **磁吸微物理：**`MOTION_INTENSITY > 5` 且简报读作高端/活泼/代理商时使用。只能用 Motion 的 `useMotionValue` / `useTransform` 在 React 渲染周期外实现，绝不用 `useState`。见 3.B 节。
* **常驻微交互**（脉冲、打字机、漂浮、微光、轮播）：`MOTION_INTENSITY > 5` 且区块确实因动效受益时使用（状态指示器、实时流、AI 感）。**不是每张卡片都需要无限循环。**信息型区块就让它安静。使用弹簧物理（`type: "spring", stiffness: 100, damping: 20`），不用线性缓动。
* **"声明了动效就要展示动效。"**`MOTION_INTENSITY > 4` 时页面必须真的会动：至少有主视入场过渡、关键区块滚动显现、CTA 悬停物理。声称 `MOTION_INTENSITY: 7` 的静态页面是坏的。反之，如果在可用范围内做不出能跑的动效，就把刻度降到 3，交付干净的静态页。绝不做半残动效（截断的 ScrollTrigger、跳帧入场、缺失的清理）。
* **动效必须有动机（强制）。**添加任何动画前先问："这个动画在传达什么？"有效答案：层级（把注意力引向正确的东西）、叙事（按叙事顺序揭示内容）、反馈（确认用户操作）、状态转换（展示变化）。无效答案："看起来酷"。因为 GSAP 可用就到处上 GSAP 是业余行为。每个 ScrollTrigger、每条跑马灯、每个钉住区块都需要理由。一句话说不清理由就删掉动画。
* **跑马灯每页最多一条（强制）。**横向滚动文字跑马灯（"标志无限滚动"、"宣言侧滚"、"动态词带"）每页最多出现**一次**。同页两条以上跑马灯就是偷懒填充。选出跑马灯真正服务内容的那个区块，其他区块换布局。
* **GSAP 粘滞堆叠模式（使用滚动堆叠时）。**"滚动卡片堆叠"必须是真正的 sticky-stack，不是顺序显现列表。规范代码骨架见下方 5.A。常见失败：触发器在滚动中途触发而不是钉在视口顶部。修复：用 `start: "top top"`，不是 `start: "top center"` 或 `"top 80%"`。
* **GSAP 横向平移模式（使用横向滚动接管时）。**规范骨架见下方 5.B。常见失败：动画在区块钉住前就开始，用户看到半截画面。修复同样：`start: "top top"`，钉住外层容器，scrub 内层轨道。

### 5.A 粘滞堆叠 - 规范骨架

```tsx
"use client";
import { useRef, useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useReducedMotion } from "motion/react";

gsap.registerPlugin(ScrollTrigger);

export function StickyStack({ cards }: { cards: React.ReactNode[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce || !ref.current) return;
    const ctx = gsap.context(() => {
      const cardEls = gsap.utils.toArray<HTMLElement>(".stack-card");
      cardEls.forEach((card, i) => {
        if (i === cardEls.length - 1) return;
        ScrollTrigger.create({
          trigger: card,
          start: "top top",                              // 钉在视口顶部
          endTrigger: cardEls[cardEls.length - 1],
          end: "top top",
          pin: true,
          pinSpacing: false,
        });
        gsap.to(card, {
          scale: 0.92,
          opacity: 0.55,
          ease: "none",
          scrollTrigger: {
            trigger: cardEls[i + 1],
            start: "top bottom",
            end: "top top",
            scrub: true,
          },
        });
      });
    }, ref);
    return () => ctx.revert();
  }, [reduce]);

  return (
    <div ref={ref} className="relative">
      {cards.map((card, i) => (
        <div
          key={i}
          className="stack-card sticky top-0 min-h-[100dvh] flex items-center justify-center"
        >
          {card}
        </div>
      ))}
    </div>
  );
}
```

要点：`start: "top top"`、`pin: true`、除最后一张外每张卡片都被钉住；缩放/透明度变换由**下一张**卡片的滚动触发器驱动（下一张到来时上一张收缩）。

### 5.B 横向平移 - 规范骨架

```tsx
"use client";
import { useRef, useEffect } from "react";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { useReducedMotion } from "motion/react";

gsap.registerPlugin(ScrollTrigger);

export function HorizontalPan({ children }: { children: React.ReactNode }) {
  const wrap = useRef<HTMLDivElement>(null);
  const track = useRef<HTMLDivElement>(null);
  const reduce = useReducedMotion();

  useEffect(() => {
    if (reduce || !wrap.current || !track.current) return;
    const ctx = gsap.context(() => {
      const distance = track.current!.scrollWidth - window.innerWidth;
      gsap.to(track.current, {
        x: -distance,
        ease: "none",
        scrollTrigger: {
          trigger: wrap.current,
          start: "top top",                              // 区块顶部到达视口顶部时开始钉住
          end: () => `+=${distance}`,                    // 滚动距离 = 轨道宽度减视口宽度
          pin: true,
          scrub: 1,
          invalidateOnRefresh: true,
        },
      });
    }, wrap);
    return () => ctx.revert();
  }, [reduce]);

  return (
    <section ref={wrap} className="relative overflow-hidden">
      <div ref={track} className="flex h-[100dvh] items-center">
        {children}
      </div>
    </section>
  );
}
```

要点：`start: "top top"`、`pin: true`、`end: "+=${distance}"`（滚动长度 = 横向位移量）、`scrub: 1`。外层容器被钉住，用户纵向滚动时内层轨道横向滑动。

### 5.C 滚动显现错峰 - 规范骨架（更轻量的替代方案）

简单的"进入视口时显现"（无钉住）优先用 Motion 的 `whileInView` 而不是 GSAP——更轻、不需要 ScrollTrigger：

```tsx
"use client";
import { motion, useReducedMotion } from "motion/react";

export function RevealStagger({ items }: { items: string[] }) {
  const reduce = useReducedMotion();
  return (
    <ul className="grid gap-6">
      {items.map((item, i) => (
        <motion.li
          key={item}
          initial={reduce ? false : { opacity: 0, y: 24 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, amount: 0.3 }}
          transition={{
            duration: 0.6,
            delay: i * 0.06,
            ease: [0.16, 1, 0.3, 1],
          }}
        >
          {item}
        </motion.li>
      ))}
    </ul>
  );
}
```

适用：功能列表、评价网格、标志墙，一切只需要"滚动进入"的场景。GSAP 留给真正的钉住/scrub 工作。

### 5.D 禁止的动画模式

* **禁止 `window.addEventListener("scroll", ...)`。**它在每个滚动帧上运行，容易卡顿、无批处理。改用 Motion 的 `useScroll()`、GSAP 的 `ScrollTrigger`、IntersectionObserver 或 CSS `scroll-driven animations`（`animation-timeline: view()`）。
* **禁止在 React 状态里用 `window.scrollY` 自算滚动进度。**同样的原因，每帧都重渲染。
* **禁止触碰 React 状态的 `requestAnimationFrame` 循环。**改用 motion values（`useMotionValue` + `useTransform`）。
* **布局过渡：**可见状态变化（列表重排、模态展开、跨路由共享元素）用 Motion 的 `layout` 和 `layoutId` 属性。不要"保险起见"给静态内容包 `layout` 属性——那会产生额外测量开销。
* **错峰编排：**有顺序要求的显现时刻用 `staggerChildren`（Motion）或 CSS 级联（`animation-delay: calc(var(--index) * 100ms)`）。用 `staggerChildren` 时，父级（`variants`）和子级必须在同一棵客户端组件树中。

---

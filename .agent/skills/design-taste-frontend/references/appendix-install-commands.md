> 本文件是「高级感界面设计」技能的分册，章节编号与主文件目录一致；文中"见 X 节"指向对应分册。返回：[SKILL.md](../SKILL.md)

# 附录 - 基于真实来源的参考材料

以下各节是内置参考资料，为第 2 节点名的每个设计系统提供真实安装命令、真实权威文档链接和真实可用的起步代码片段。用它们把决策锚定在生产现实上，而不是训练数据的虚构里。

## 附录 A - 各设计系统安装命令

```bash
# Material Web (Material 3)
npm install @material/web@2.2.0

# Fluent UI React (v9)
npm install @fluentui/react-components@9.56.0

# Fluent UI Web Components (framework-free)
npm install @fluentui/web-components@2.6.0

# IBM Carbon
npm install @carbon/react@1.65.0 @carbon/styles@1.65.0

# Radix Themes
npm install @radix-ui/themes@3.2.0

# shadcn/ui (open code, owned components)
npx shadcn@2.0.0 init
npx shadcn@2.0.0 add button card badge separator input

# Primer CSS (GitHub product/devtool UI)
npm install --save @primer/css@21.5.0

# Primer Brand (GitHub marketing UI)
npm install @primer/react-brand@0.43.0

# GOV.UK Frontend
npm install govuk-frontend@5.8.0

# USWDS (US Web Design System)
npm install uswds@3.9.0

# Atlassian Design System (Atlaskit)
yarn add @atlaskit/css-reset@7.7.0 @atlaskit/button@18.0.0 @atlaskit/badge@15.3.0 @atlaskit/section-message@6.6.0 @atlaskit/card@12.0.0

# Bootstrap 5.3
npm install bootstrap@5.3.3

# Shopify Polaris Web Components (Shopify apps only)
# Add this to your app HTML head:
#   <meta name="shopify-api-key" content="%SHOPIFY_API_KEY%" />
#   <script src="https://cdn.shopify.com/shopifycloud/polaris.js"></script>
```

import { useEffect, useState, type ReactNode } from "react";
import { App as AntApp, ConfigProvider, theme as antdTheme } from "antd";
import type { ThemeConfig } from "antd";
import zhCN from "antd/locale/zh_CN";

function usePrefersDark(): boolean {
  const [dark, setDark] = useState(
    () => typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches,
  );

  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (event: MediaQueryListEvent): void => setDark(event.matches);
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  return dark;
}

const baseToken: ThemeConfig["token"] = {
  colorPrimary: "#4b57e0",
  colorInfo: "#4b57e0",
  colorSuccess: "#0e9f6e",
  colorWarning: "#dd8a1f",
  colorError: "#d1412e",
  colorTextBase: "#12151c",
  borderRadius: 8,
  borderRadiusLG: 12,
  borderRadiusSM: 6,
  fontSize: 13,
  controlHeight: 32,
  controlHeightSM: 26,
  fontFamily:
    "'Inter', 'Segoe UI', 'PingFang SC', 'Microsoft YaHei', system-ui, -apple-system, sans-serif",
  wireframe: false,
};

const lightToken: ThemeConfig["token"] = {
  ...baseToken,
  colorBgLayout: "#f1f3f7",
  colorBgContainer: "#ffffff",
  colorBgElevated: "#ffffff",
  colorBorder: "#e5e8ef",
  colorBorderSecondary: "#eef0f4",
  colorTextSecondary: "#414958",
  colorTextTertiary: "#6b7383",
  colorTextQuaternary: "#98a1b0",
};

const darkToken: ThemeConfig["token"] = {
  ...baseToken,
  colorTextBase: "#e9ecf1",
  colorBgLayout: "#0f1116",
  colorBgContainer: "#171a21",
  colorBgElevated: "#1e222b",
  colorBgSpotlight: "#262b36",
  colorBorder: "#2a303c",
  colorBorderSecondary: "#232833",
  colorTextSecondary: "#aab2c0",
  colorTextTertiary: "#818b9b",
  colorTextQuaternary: "#5c6675",
  colorPrimary: "#818cf8",
  colorInfo: "#818cf8",
  colorSuccess: "#35c78f",
  colorWarning: "#e5a848",
  colorError: "#f0715c",
};

const components: ThemeConfig["components"] = {
  Layout: {
    headerBg: "transparent",
    headerHeight: 56,
    headerPadding: "0 24px",
    siderBg: "transparent",
    bodyBg: "transparent",
  },
  Menu: {
    itemHeight: 36,
    itemBorderRadius: 8,
    itemMarginInline: 8,
    itemMarginBlock: 2,
    itemSelectedBg: "transparent",
    itemSelectedColor: "inherit",
    itemHoverBg: "transparent",
    itemBg: "transparent",
    groupTitleFontSize: 10,
    groupTitleColor: "var(--ui-text-3)",
    iconSize: 16,
    collapsedIconSize: 17,
  },
  Table: {
    headerBg: "var(--ui-fill)",
    headerColor: "var(--ui-text-3)",
    headerSplitColor: "transparent",
    rowHoverBg: "var(--ui-fill)",
    cellPaddingBlock: 8,
    cellPaddingInline: 16,
    borderColor: "var(--ui-border-strong)",
    headerBorderRadius: 0,
  },
  Card: {
    headerHeight: 44,
    headerFontSize: 13,
    paddingLG: 20,
  },
  Button: {
    fontWeight: 500,
    paddingInline: 14,
  },
  Tabs: {
    horizontalItemPadding: "8px 0",
    titleFontSize: 13,
  },
  Tag: {
    fontSizeSM: 11,
    lineHeight: 1.6,
  },
  Drawer: {
    paddingLG: 20,
  },
  Modal: {
    titleFontSize: 15,
  },
  Descriptions: {
    labelBg: "transparent",
  },
};

/** 全局 UI 底座：Ant Design 5 + 中文语言包 + 明暗两套 token。 */
export function PdcaThemeProvider({ children }: { children: ReactNode }) {
  const dark = usePrefersDark();

  return (
    <ConfigProvider
      locale={zhCN}
      button={{ autoInsertSpace: false }}
      theme={{
        cssVar: { key: "pdca" },
        algorithm: dark ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
        token: dark ? darkToken : lightToken,
        components,
      }}
    >
      <AntApp>{children}</AntApp>
    </ConfigProvider>
  );
}

import { Button, Dropdown, Tag, Tooltip, type MenuProps } from "antd";
import {
  CheckOutlined,
  DownOutlined,
  PlusOutlined,
  ProjectOutlined,
  SettingOutlined,
} from "@ant-design/icons";
import type { ProjectSummary } from "../api/projects";

interface Props {
  projects: ProjectSummary[];
  current: ProjectSummary | null;
  collapsed?: boolean;
  compact?: boolean;
  onSwitch: (id: string) => void;
  onNew: () => void;
  onSettings: () => void;
}

export function ProjectSwitcher({
  projects,
  current,
  collapsed = false,
  compact = false,
  onSwitch,
  onNew,
  onSettings,
}: Props) {
  const items: MenuProps["items"] = [
    ...projects.map((project) => ({
      key: `switch:${project.id}`,
      label: (
        <span className="project-option">
          <span>{project.name}</span>
          {project.visibility === "shared" && <Tag color="blue">共享</Tag>}
        </span>
      ),
      icon: project.id === current?.id ? <CheckOutlined /> : undefined,
    })),
    { type: "divider" as const },
    { key: "new", label: "新建项目", icon: <PlusOutlined /> },
    {
      key: "settings",
      label: "项目设置",
      icon: <SettingOutlined />,
      disabled: !current,
    },
  ];

  function onClick({ key }: { key: string }): void {
    if (key.startsWith("switch:")) onSwitch(key.slice(7));
    else if (key === "new") onNew();
    else if (key === "settings") onSettings();
  }

  const trigger = (
    <Button
      type="text"
      className={`project-switcher${compact ? " project-switcher--compact" : ""}`}
      block={!compact && !collapsed}
      aria-label="切换项目"
    >
      {collapsed ? (
        <ProjectOutlined />
      ) : (
        <>
          <span className="project-switcher__label">{current?.name ?? "选择项目"}</span>
          <DownOutlined className="project-switcher__arrow" />
        </>
      )}
    </Button>
  );

  return (
    <div className={`project-switcher-wrap${compact ? " project-switcher-wrap--compact" : ""}`}>
      {collapsed ? (
        <Tooltip title={current?.name ?? "切换项目"} placement="right">
          <Dropdown menu={{ items, onClick }} trigger={["click"]} placement="bottomRight">
            {trigger}
          </Dropdown>
        </Tooltip>
      ) : (
        <Dropdown menu={{ items, onClick }} trigger={["click"]} placement="bottomLeft">
          {trigger}
        </Dropdown>
      )}
    </div>
  );
}
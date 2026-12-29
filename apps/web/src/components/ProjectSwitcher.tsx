import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useTranslation } from "react-i18next";
import { useProject } from "../lib/project";
import { Icon } from "../lib/ui";

export function ProjectSwitcher({
  onNew,
  onSettings,
  onAfterSelect,
}: {
  onNew: () => void;
  onSettings: () => void;
  onAfterSelect?: () => void;
}) {
  const { t } = useTranslation();
  const { projects, currentProject, selectProject, can } = useProject();

  function choose(id: string): void {
    if (id !== currentProject?.id) selectProject(id);
    onAfterSelect?.();
  }

  const readOnly = Boolean(currentProject) && !can("work_item:create");

  return (
    <div className="project-switch-wrap">
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button
            className="project-switch"
            type="button"
            aria-label={
              currentProject
                ? t("shell.projectSwitcher.current", { name: currentProject.name })
                : t("shell.projectSwitcher.choose")
            }
          >
            <span className="project-tile">
              {currentProject?.name.slice(0, 1) || t("shell.projectSwitcher.initial")}
            </span>
            <span className="project-switch__copy">
              <strong>{currentProject?.name ?? t("shell.projectSwitcher.choose")}</strong>
              <small>
                {readOnly
                  ? t("shell.projectSwitcher.readOnly")
                  : t("shell.projectSwitcher.workspace")}
              </small>
            </span>
            <Icon name="chevron-down" className="project-switch__chevron" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="project-menu"
            align="start"
            sideOffset={6}
            collisionPadding={8}
          >
            <DropdownMenu.Label className="project-menu__caption">
              {t("shell.projectSwitcher.switch")}
            </DropdownMenu.Label>
            {projects.map((project) => (
              <DropdownMenu.Item
                key={project.id}
                className={`project-menu__item${project.id === currentProject?.id ? " is-active" : ""}`}
                onSelect={() => choose(project.id)}
              >
                <span className="project-menu__dot" />
                <span>{project.name}</span>
                {project.id === currentProject?.id && <Icon name="check" />}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="project-menu__divider" />
            <DropdownMenu.Item className="project-menu__item" onSelect={onNew}>
              <Icon name="plus" />
              <span>{t("shell.projectSwitcher.new")}</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="project-menu__item"
              disabled={!currentProject}
              onSelect={onSettings}
            >
              <Icon name="settings" />
              <span>{t("shell.projectSwitcher.settings")}</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}

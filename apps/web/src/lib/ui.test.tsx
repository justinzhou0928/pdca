import { useState } from "react";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { Modal } from "./ui";

function Harness() {
  const [open, setOpen] = useState(false);
  return (
    <div>
      <button type="button" onClick={() => setOpen(true)}>
        打开弹层
      </button>
      {open && (
        <Modal title="测试弹层" subtitle="弹层描述" onClose={() => setOpen(false)}>
          <label>
            名称
            <input aria-label="名称" data-autofocus />
          </label>
          <button type="button">操作</button>
        </Modal>
      )}
    </div>
  );
}

describe("Modal 无障碍行为", () => {
  it("具备 aria-labelledby、焦点陷阱并在关闭后返回触发按钮", async () => {
    const user = userEvent.setup();
    render(<Harness />);
    const trigger = screen.getByRole("button", { name: "打开弹层" });
    await user.click(trigger);
    const dialog = screen.getByRole("dialog", { name: "测试弹层" });
    const labelledBy = dialog.getAttribute("aria-labelledby");
    expect(labelledBy).toBeTruthy();
    expect(document.getElementById(labelledBy!)).toHaveTextContent("测试弹层");
    expect(dialog).toContainElement(document.activeElement as HTMLElement);

    for (let index = 0; index < 6; index += 1) {
      await user.tab();
      expect(dialog).toContainElement(document.activeElement as HTMLElement);
    }
    expect(within(dialog).getByLabelText("名称")).toBeInTheDocument();
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await waitFor(() => expect(trigger).toHaveFocus());
  });
});

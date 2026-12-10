import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "./confirm-dialog";

function setup(props: Partial<Parameters<typeof ConfirmDialog>[0]> = {}) {
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  render(
    <ConfirmDialog open title="Issue Invoice 0042?" confirmLabel="Issue Invoice" onConfirm={onConfirm} onCancel={onCancel} {...props}>
      An issued Invoice never changes. Corrections need a Credit Note.
    </ConfirmDialog>,
  );
  return { onConfirm, onCancel };
}

describe("ConfirmDialog", () => {
  it("is a modal dialog named by its title and described by its body", () => {
    setup();
    const dialog = screen.getByRole("dialog", { name: "Issue Invoice 0042?" });
    expect(dialog).toHaveAccessibleDescription("An issued Invoice never changes. Corrections need a Credit Note.");
  });

  it("starts on Cancel, so Enter never confirms by accident", () => {
    setup();
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
  });

  it("confirms with its named action", async () => {
    const { onConfirm } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Issue Invoice" }));
    expect(onConfirm).toHaveBeenCalled();
  });

  it("cancels with Escape and with Cancel", async () => {
    const { onCancel } = setup();
    await userEvent.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    await userEvent.click(screen.getByRole("button", { name: "Cancel" }));
    expect(onCancel).toHaveBeenCalledTimes(2);
  });

  it("asks for the name of what is retired before the action unlocks", async () => {
    const { onConfirm } = setup({ title: "Retire stand A01?", confirmLabel: "Retire stand", tone: "danger", confirmText: "A01" });
    const confirm = screen.getByRole("button", { name: "Retire stand" });
    expect(confirm).toBeDisabled();
    await userEvent.type(screen.getByRole("textbox", { name: "Type A01 to confirm" }), "A01");
    expect(confirm).toBeEnabled();
    await userEvent.click(confirm);
    expect(onConfirm).toHaveBeenCalled();
  });

  it("holds both actions while the request runs and shows its error", () => {
    setup({ busy: true, error: "No Exchange rate covers 10 Dec 2026." });
    expect(screen.getByRole("button", { name: "Issue Invoice" })).toHaveAttribute("aria-busy", "true");
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("alert")).toHaveTextContent("No Exchange rate covers 10 Dec 2026.");
  });

  it("ignores Escape while the request runs", async () => {
    const { onCancel } = setup({ busy: true });
    await userEvent.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();
  });
});

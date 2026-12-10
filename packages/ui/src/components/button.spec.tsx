import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Button } from "./button";

describe("Button", () => {
  it("runs its action from the keyboard", async () => {
    const onClick = vi.fn();
    render(<Button onClick={onClick}>Record landing</Button>);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Record landing" })).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onClick).toHaveBeenCalledTimes(2);
  });

  it("is a plain button, never a form submit, unless asked", () => {
    render(<><Button>Cancel</Button><Button type="submit">Save version</Button></>);
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveAttribute("type", "button");
    expect(screen.getByRole("button", { name: "Save version" })).toHaveAttribute("type", "submit");
  });

  it("cannot be pressed or focused when disabled", async () => {
    const onClick = vi.fn();
    render(<Button disabled onClick={onClick}>Issue Invoice</Button>);
    await userEvent.tab();
    expect(screen.getByRole("button", { name: "Issue Invoice" })).not.toHaveFocus();
    await userEvent.click(screen.getByRole("button", { name: "Issue Invoice" }));
    expect(onClick).not.toHaveBeenCalled();
  });

  it("keeps its label while busy and refuses a second press", async () => {
    const onClick = vi.fn();
    render(<Button busy onClick={onClick}>Issue Invoice</Button>);
    const button = screen.getByRole("button", { name: "Issue Invoice" });
    expect(button).toHaveAttribute("aria-busy", "true");
    expect(button).toHaveAttribute("aria-disabled", "true");
    await userEvent.click(button);
    expect(onClick).not.toHaveBeenCalled();
  });
});

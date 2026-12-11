"use client";

import { type ReactNode, useState } from "react";
import { Button, type ButtonProps, ConfirmDialog } from "@runwayledger/ui";

type DestructiveActionProps = Omit<ButtonProps, "children" | "onClick" | "type" | "variant"> & {
  children: ReactNode;
  title: string;
  description: string;
  confirmLabel: string;
  onClick: () => void;
};

export function DestructiveAction({ children, title, description, confirmLabel, onClick, ...button }: DestructiveActionProps) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button {...button} onClick={() => setOpen(true)}>{children}</Button>
      <ConfirmDialog
        open={open}
        title={title}
        tone="danger"
        confirmLabel={confirmLabel}
        onCancel={() => setOpen(false)}
        onConfirm={() => {
          setOpen(false);
          onClick();
        }}
      >
        <p>{description}</p>
      </ConfirmDialog>
    </>
  );
}

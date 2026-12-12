import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@runwayledger/ui/styles.css";
import { AppFrame } from "./app-frame";

export const metadata: Metadata = {
  title: "RunwayLedger",
  description: "Runway operations and billing for airports",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body><AppFrame>{children}</AppFrame></body>
    </html>
  );
}

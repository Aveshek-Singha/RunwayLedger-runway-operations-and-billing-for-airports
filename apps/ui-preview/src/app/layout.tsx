import type { Metadata } from "next";
import type { ReactNode } from "react";
import "@runwayledger/ui/styles.css";
import { CatalogueFrame } from "./catalogue-frame";

export const metadata: Metadata = {
  title: "RunwayLedger UI preview",
  description: "Every RunwayLedger component in every state, on sample data.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <CatalogueFrame>{children}</CatalogueFrame>
      </body>
    </html>
  );
}

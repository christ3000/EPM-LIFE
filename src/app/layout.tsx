import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EPM Life",
  description: "Gestion des assemblées, des cultes et de la trésorerie de l’EPM.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="fr">
      <body>{children}</body>
    </html>
  );
}

import type { Metadata } from "next"
import type { ReactNode } from "react"
import "./globals.css"

export const metadata: Metadata = {
  title: "Business Case voor AI - BAM Wood Concepts",
  description:
    "Interactief winstmodel: wat is er nodig om van 140 naar 1.400 projecten per jaar te groeien met een realistische workforce?",
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="nl">
      <body className="antialiased">{children}</body>
    </html>
  )
}

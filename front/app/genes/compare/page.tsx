import type { Metadata } from "next"

import { GenesComparePageContent } from "@/components/genes/genes-compare-page-content"

export const metadata: Metadata = {
  title: "Compare genes - Annotrieve",
  description: "Gene models pinned from Annotrieve annotations, drawn side by side.",
}

export default function GenesComparePage() {
  return <GenesComparePageContent />
}

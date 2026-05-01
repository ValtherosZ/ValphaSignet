import { createFileRoute } from "@tanstack/react-router"
import { JournalPage } from "@/components/journal/journal-page"

export const Route = createFileRoute("/_dashboard/journal")({
  component: JournalPage,
})

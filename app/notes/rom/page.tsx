import { TherapistNotesGate } from "../therapist-notes-gate"
import RomClientPage from "./client-page"

export default function RomPage() {
  return (
    <TherapistNotesGate origin="/notes/rom">
      <RomClientPage />
    </TherapistNotesGate>
  )
}

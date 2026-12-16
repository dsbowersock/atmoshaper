import { TherapistNotesGate } from "../therapist-notes-gate"
import SoapClientPage from "./client-page"

export default function SoapNotesPage() {
  return (
    <TherapistNotesGate origin="/notes/soap">
      <SoapClientPage />
    </TherapistNotesGate>
  )
}

import { useState } from "react"
import { createRoot } from "react-dom/client"
import { ServiceCategoryPicker } from "@/app/calendar/services/service-category-picker"

const choices = [
  { id: "massage", name: "Massage", parentId: null },
  { id: "restorative", name: "Restorative", parentId: "massage" },
  { id: "wellness", name: "Wellness", parentId: null },
]

function Fixture() {
  const [saved, setSaved] = useState("")
  return (
    <form action={(formData) => setSaved(String(formData.get("categorySelection")))}>
      <ServiceCategoryPicker choices={choices} currentId="wellness" currentLabel="Wellness" />
      <button type="submit">Save service</button>
      <output aria-label="Submitted category">{saved}</output>
    </form>
  )
}

createRoot(document.getElementById("root")!).render(<Fixture />)

import { fixedLocationHoursLabel, type FixedLocationDisplay } from "@/lib/fixed-practice-locations"

export function FixedLocationDetails({ location }: { location: FixedLocationDisplay }) {
  return (
    <div className="space-y-1 text-sm">
      <p className="font-medium">{location.name}</p>
      {location.address && <p>{location.address}</p>}
      <p>Time zone · {location.timezone}</p>
      <details>
        <summary className="w-fit cursor-pointer underline">Published hours</summary>
        <ul className="mt-1 space-y-1">
          {location.weeklyHours.map((hour) => <li key={hour.dayOfWeek}>{fixedLocationHoursLabel(hour)}</li>)}
        </ul>
      </details>
    </div>
  )
}

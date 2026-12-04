import type { ServiceTypeRoomMove } from "@prisma/client"
import { appSurfaceClassName } from "@/components/ui/app-surface"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"

export function ServiceRoomMoveFields({
  move, version, resources, pools,
}: {
  move?: ServiceTypeRoomMove | null
  version?: string
  resources: { id: string; name: string; active: boolean }[]
  pools: { id: string; name: string }[]
}) {
  const choices = [
    { name: "firstRoom", label: "First room", roomId: move?.firstRoomId, poolId: move?.firstPoolId },
    { name: "secondRoom", label: "Second room", roomId: move?.secondRoomId, poolId: move?.secondPoolId },
  ]

  return (
    <Card className={appSurfaceClassName}>
      <CardHeader><CardTitle>Room move during service</CardTitle></CardHeader>
      <CardContent className="grid gap-4 sm:grid-cols-2">
        <input type="hidden" name="roomMoveEditorVersion" value={version ?? ""} />
        <div className="space-y-2">
          <Label htmlFor="roomMoveMode">First room after the move</Label>
          <select id="roomMoveMode" name="roomMoveMode"
            className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
            defaultValue={move ? move.retainFirstRoom ? "retain" : "release" : "none"}>
            <option value="none">No room move</option>
            <option value="release">Release the first room</option>
            <option value="retain">Keep the first room reserved</option>
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor="roomMoveMinutes">Move minutes after the appointment starts</Label>
          <Input type="number" id="roomMoveMinutes" name="roomMoveMinutes" min={1} defaultValue={move?.minutesAfterStart} />
        </div>
        {choices.map(({ name, label, roomId, poolId }) => (
          <div key={name} className="space-y-2">
            <Label htmlFor={name}>{label}</Label>
            <select id={name} name={name} className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm"
              defaultValue={roomId ? `room:${roomId}` : poolId ? `pool:${poolId}` : ""}>
              <option value="">Choose a room or pool</option>
              <optgroup label="Rooms">
                {resources.filter(({ id, active }) => active || id === roomId).map(({ id, name: resourceName, active }) =>
                  <option key={id} value={`room:${id}`}>{resourceName}{active ? "" : " (inactive)"}</option>)}
              </optgroup>
              {pools.length > 0 && <optgroup label="Resource pools">
                {pools.map(({ id, name: poolName }) => <option key={id} value={`pool:${id}`}>{poolName}</option>)}
              </optgroup>}
            </select>
          </div>
        ))}
        <p className="text-sm text-muted-foreground sm:col-span-2">
          Room moves apply to all variants of this service. The first room covers prep, and the second covers processing and cleanup. The therapist stays reserved for the whole service.
        </p>
      </CardContent>
    </Card>
  )
}

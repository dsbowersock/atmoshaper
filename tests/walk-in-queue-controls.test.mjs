import assert from "node:assert/strict"
import { readFile } from "node:fs/promises"
import test from "node:test"
import { createCompiledModuleLoader, createElement, elementText, findElement, findElements } from "./helpers/compiled-module.mjs"

const path = "../app/calendar/walk-ins/queue-controls.tsx"
const source = await readFile(new URL(path, import.meta.url), "utf8")

function mount(hooks, addWalkIn = async () => ({})) {
  return createCompiledModuleLoader(import.meta.url)(source, path, {
    react: hooks,
    "react/jsx-runtime": { jsx: createElement, jsxs: createElement },
    "next/link": { default: "a" },
    "@/components/ui/app-surface": { appInsetClassName: "" },
    "@/components/ui/button": { Button: "button" },
    "@/components/ui/input": { Input: "input" },
    "@/components/ui/label": { Label: "label" },
    "./actions": { addWalkIn },
  })
}

test("staff can correct a rejected walk-in without re-entering the other details", async (t) => {
  const slots = []
  let cursor
  let previousActionState
  let pending = false
  let effect
  let withinTransition = false
  let submission
  const NativeFormData = globalThis.FormData
  // Node's FormData has no HTML form constructor, so serialize the rendered controls here.
  t.mock.method(globalThis, "FormData", class extends NativeFormData {
    constructor(form) {
      super()
      assert.equal(form.type, "form")
      assert.equal(pending, false, "Capture the enabled controls before dispatching.")
      for (const { props } of findElements(form, (node) => node.props.name)) {
        this.set(props.name, props.value)
      }
    }
  })
  function useState(initial) {
    const slot = cursor++
    if (!(slot in slots)) slots[slot] = initial
    return [slots[slot], (value) => { slots[slot] = value }]
  }
  const attempted = []
  const { AddWalkInForm } = mount({
    useState,
    startTransition(callback) {
      withinTransition = true
      try {
        callback()
      } finally {
        withinTransition = false
      }
    },
    useActionState(action, initial) {
      const [state, setState] = useState(initial)
      return [state, (values) => {
        assert.equal(withinTransition, true, "Dispatch inside the React transition.")
        pending = true
        submission = action(state, values).then(setState).finally(() => {
          pending = false
        })
      }, pending]
    },
    useEffect(callback, [actionState]) {
      if (actionState === previousActionState) return
      previousActionState = actionState
      effect = callback
    },
  }, async (_previous, fields) => {
    const submitted = Object.fromEntries(fields)
    attempted.push(submitted)
    return submitted.countdownMinutes === "241" ? { error: "Choose a countdown from 1 to 240 minutes." } : { added: true }
  })
  const props = { practiceId: "practice", locations: [{ id: "north", name: "North" }, { id: "south", name: "South" }], canAddUnassigned: false }
  const render = () => {
    cursor = 0
    const form = AddWalkInForm(props)
    if (!effect) return form
    const flush = effect
    effect = undefined
    flush()
    cursor = 0
    return AddWalkInForm(props)
  }
  const field = (form, name) => findElement(form, (node) => node.props.name === name)
  const fill = (form, name, value) => field(form, name).props.onChange({ target: { value } })
  const submit = (form) => {
    submission = undefined
    let defaultPrevented = false
    form.props.onSubmit({ currentTarget: form, preventDefault() { defaultPrevented = true } })
    assert.equal(defaultPrevented, true)
    assert.ok(submission, "The submit handler dispatched the action.")
    return submission
  }

  const initial = render()
  assert.equal(field(initial, "fixedLocationId").props.value, "north")
  fill(initial, "clientName", "Fictional client")
  fill(initial, "countdownMinutes", "241")
  fill(initial, "fixedLocationId", "south")
  await submit(render())
  const failed = render()
  assert.match(elementText(failed), /Choose a countdown from 1 to 240 minutes/)
  assert.equal(field(failed, "clientName").props.value, "Fictional client")
  assert.equal(field(failed, "fixedLocationId").props.value, "south")
  assert.equal(field(failed, "countdownMinutes").props.value, "241")

  fill(failed, "countdownMinutes", "12")
  const correctedSubmission = submit(render())
  const pendingForm = render()
  const lockedFields = findElement(pendingForm, (node) => node.type === "fieldset" && node.props.disabled)
  assert.ok(lockedFields, "The submitted draft stays locked until the response arrives.")
  for (const name of ["clientName", "fixedLocationId", "countdownMinutes"]) assert.ok(field(lockedFields, name))
  await correctedSubmission
  assert.deepEqual(attempted, [
    { practiceId: "practice", clientName: "Fictional client", fixedLocationId: "south", countdownMinutes: "241" },
    { practiceId: "practice", clientName: "Fictional client", fixedLocationId: "south", countdownMinutes: "12" },
  ])
  const saved = render()
  assert.equal(field(saved, "clientName").props.value, "")
  assert.equal(field(saved, "fixedLocationId").props.value, "north")
  assert.equal(field(saved, "countdownMinutes").props.value, "")
})

test("a walk-in countdown uses elapsed time when the device wall clock is fast or changes", (t) => {
  const now = Date.parse("2031-01-06T12:00:00Z")
  const deadline = now + 60_000
  t.mock.timers.enable({ apis: ["Date"], now: now + 300_000 })
  let monotonic = 33_000
  t.mock.method(performance, "now", () => monotonic)
  const previousWindow = globalThis.window
  let tick
  let cleared = false
  globalThis.window = { setInterval(callback) { tick = callback; return 1 }, clearInterval() { cleared = true } }
  t.after(() => { globalThis.window = previousWindow })
  let current
  const { WalkInRow } = mount({
    useId: () => "id",
    useActionState: () => [{}, () => {}, false],
    useState(initial) { current ??= initial; return [current, (value) => { current = value }] },
    useEffect(callback) { if (!tick) callback() },
  })
  const timer = findElement(WalkInRow({
    id: "walkin", practiceId: "practice", clientName: "Fictional client", arrivalTime: "Noon",
    locationName: "North", status: "WAITING", countdownEndsAt: deadline, now,
  }), (node) => node.props.deadline === deadline)
  const text = () => elementText(timer.type(timer.props))
  assert.equal(text(), "1:00 remaining")
  monotonic += 1000
  tick()
  assert.equal(text(), "0:59 remaining")
  assert.equal(cleared, false)
  t.mock.timers.setTime(now - 3_600_000)
  monotonic += 59_000
  tick()
  assert.equal(text(), "Countdown ended")
  assert.equal(cleared, true)
})

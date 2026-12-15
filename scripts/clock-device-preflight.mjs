#!/usr/bin/env node
import { createConnection } from "node:net"
import { lstat } from "node:fs/promises"
import { pathToFileURL } from "node:url"

const allowedModels = new Set(["SM-N950U1", "SM-S908U1", "XT1575"])
const timeoutMs = 5_000
const allowedProbes = new Set(["getprop ro.product.model", "dumpsys battery", "dumpsys activity activities"])

function send(connection, service) {
  connection.write(Buffer.byteLength(service).toString(16).padStart(4, "0") + service)
}

/** Use the forwarded transport directly. A failed connect never invokes the adb CLI. */
export async function readDevice(socketPath, serial, command) {
  if (!socketPath?.startsWith("/") || !/^[a-zA-Z0-9._:[\]-]+$/.test(serial ?? "")) {
    throw new Error("Provide an absolute forwarded socket and an explicit device serial")
  }
  if (!allowedProbes.has(command)) throw new Error("Only the fixed read-only Android preflight probes are supported")
  if (!(await lstat(socketPath)).isSocket()) throw new Error("Forward path is not an existing Unix socket")
  const connection = createConnection(socketPath)
  connection.setTimeout(timeoutMs, () => connection.destroy(new Error("Forwarded ADB request timed out")))
  let phase = 0
  let reply = Buffer.alloc(0)
  try {
    send(connection, `host:transport:${serial}`)
    for await (const chunk of connection) {
      reply = Buffer.concat([reply, chunk])
      if (reply.length > 1_048_576) throw new Error("ADB response exceeded the preflight limit")
      if (phase === 2 || reply.length < 4) continue
      const result = reply.subarray(0, 4).toString()
      if (result === "FAIL") {
        if (reply.length < 8) continue
        const length = reply.subarray(4, 8).toString()
        if (!/^[a-f0-9]{4}$/i.test(length)) throw new Error("The forwarded ADB server returned an invalid failure frame")
        const end = 8 + Number.parseInt(length, 16)
        if (reply.length < end) continue
        const reason = reply.subarray(8, end).toString()
        if (/unauthorized/i.test(reason)) throw new Error("Device authorization is pending. Unlock it and accept the debugging prompt.")
        if (/offline/i.test(reason)) throw new Error("The authorized device transport is offline. Check its USB or wireless connection.")
        if (/not found|no devices/i.test(reason)) throw new Error("The authorized device is absent from the forwarded ADB server.")
        throw new Error(phase === 0 ? "The forward rejected the explicit device transport." : "The device rejected the read-only preflight command.")
      }
      if (result !== "OKAY") throw new Error("The forwarded ADB server returned an invalid status frame")
      reply = reply.subarray(4)
      phase += 1
      if (phase === 1) send(connection, `shell:${command}`)
    }
    if (phase !== 2) throw new Error("The ADB forward closed before returning the requested device state")
    return reply.toString().trim()
  } finally {
    connection.destroy()
  }
}

export function summarizeDevice(battery, activity, minBattery, maxTemperature) {
  const level = /^\s*level:\s*(\d+)\s*$/m.exec(battery)
  const temperature = /^\s*temperature:\s*(-?\d+)\s*$/m.exec(battery)
  const state = {
    charge: level ? Number(level[1]) : null,
    temperature: temperature ? Number(temperature[1]) / 10 : null,
    powered: /^\s*(?:AC|USB|Wireless) powered:\s*true\s*$/mi.test(battery),
    foreground: activity.match(/(?:mResumedActivity|topResumedActivity)[^\n]*?([\w.]+)\/[\w.$]+/)?.[1] ?? null,
  }
  const blockers = []
  if (state.charge === null || state.charge < minBattery) blockers.push(`Verify at least ${minBattery}% charge`)
  if (state.temperature === null || state.temperature > maxTemperature) blockers.push(`Verify temperature at or below ${maxTemperature} °C`)
  if (!state.foreground) blockers.push("Wake and unlock the handset and verify the intended foreground app")
  return { ...state, blockers }
}

async function main([socketPath, serial, model, minCharge, maxTemperature, extra]) {
  const minimum = Number(minCharge)
  const maximum = Number(maxTemperature)
  if (!allowedModels.has(model) || !minCharge || !maxTemperature || extra
      || !Number.isInteger(minimum) || minimum < 0 || minimum > 100 || !Number.isFinite(maximum)) {
    throw new Error("Usage: clock:device-preflight -- <socket> <authorized-serial> <model> <minimum-percent> <maximum-Celsius>")
  }
  try {
    const actual = await readDevice(socketPath, serial, "getprop ro.product.model")
    if (actual !== model) throw new Error("The authorized transport returned a different handset model")
    const battery = await readDevice(socketPath, serial, "dumpsys battery")
    const activities = await readDevice(socketPath, serial, "dumpsys activity activities")
    const state = summarizeDevice(battery, activities, minimum, maximum)
    console.log(JSON.stringify({ model, ...state }, null, 2))
    if (state.blockers.length) process.exitCode = 2
  } catch (error) {
    console.error(error.message)
    if (socketPath?.startsWith("/") && /^\/[\w./-]+$/.test(socketPath)) {
      console.error(`On dlaptop25, check \`adb devices -l\`, then replace the old SSH forward when its listener has stopped:\nssh -NT -o ExitOnForwardFailure=yes -o ServerAliveInterval=30 -R '${socketPath}:127.0.0.1:5037' derrick@daks`)
    }
    process.exitCode = 2
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error.message)
    process.exitCode = 1
  })
}

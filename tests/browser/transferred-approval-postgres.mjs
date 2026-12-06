// This fixture forwards only one local port to the disposable PostgreSQL container.
import { createConnection } from "node:net"
import { WebSocket, WebSocketServer } from "ws"

const server = new WebSocketServer({ host: "127.0.0.1", port: 35433, maxPayload: 16 * 1024 * 1024 })
server.on("connection", (client) => {
  const database = createConnection({ host: "127.0.0.1", port: 35432 })
  client.on("message", (bytes) => database.write(bytes))
  database.on("data", (bytes) => {
    if (client.readyState === WebSocket.OPEN) client.send(bytes)
  })
  client.on("error", () => database.destroy())
  client.on("close", () => database.destroy())
  database.on("error", () => client.close())
  database.on("close", () => client.close())
})
server.on("listening", () => console.log("Transferred approval PostgreSQL fixture is listening."))

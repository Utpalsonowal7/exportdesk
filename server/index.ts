import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app.js";
import { ExportQueue } from "./export-queue.js";

const host = process.env.HOST ?? "127.0.0.1";
const port = Number(process.env.PORT ?? "3001");
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error("PORT must be an integer between 1 and 65535.");
}

const directory = await mkdtemp(join(tmpdir(), "exportdesk-"));
const queue = new ExportQueue(directory);
const server = createApp(queue).listen(port, host);

server.once("listening", () => {
  const urlHost = host.includes(":") ? "[" + host + "]" : host;
  console.log("ExportDesk is listening on http://" + urlHost + ":" + port);
});

server.once("error", (error) => {
  console.error(error);
  process.exitCode = 1;
  void queue.close().catch(console.error);
});

function shutdown(): void {
  server.close((error) => {
    if (error) {
      console.error(error);
      process.exitCode = 1;
    }
    void queue.close().catch(console.error);
  });
}

process.once("SIGINT", shutdown);
process.once("SIGTERM", shutdown);

import { networkInterfaces } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { serve } from "@hono/node-server";
import { PhotoFiles } from "./photos.ts";
import { Store } from "./store.ts";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// Settings come first, because the AI reads them. Anything already set on the command line wins.
try {
  process.loadEnvFile(path.join(root, ".env"));
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== "ENOENT") console.warn(`The .env file couldn’t be read: ${(error as Error).message}`);
}
const { ai } = await import("./ai/index.ts");
const { createApp } = await import("./routes.ts");

const port = Number(process.env.PORT || 4310);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`PORT is set to “${process.env.PORT}”. It has to be a number from 1 to 65535.`);
  process.exit(1);
}
const dataDir = path.resolve(root, process.env.DATA_DIR || "data");
const store = await Store.open(dataDir);
const { app, assistant } = createApp({
  store,
  photos: await PhotoFiles.open(dataDir),
  ai,
  distDir: path.join(root, "dist"),
  accuracyFile: path.join(root, "eval", "results.json"),
  unclearFile: path.join(root, "eval", "unclear-results.json"),
  sampleFile: path.join(root, "sample", "maple-court-210.xlsx"),
  phoneUrl: () => (wifiAddress() ? `http://${wifiAddress()}:${port}` : undefined),
});

const server = serve({ fetch: app.fetch, port }, () => {
  const phone = wifiAddress();
  console.log(`Handover is running at http://localhost:${port}${phone ? `  ·  On a phone on the same Wi-Fi: http://${phone}:${port}` : ""}`);
});

server.on("error", (error: NodeJS.ErrnoException) => {
  console.error(error.code === "EADDRINUSE" ? `Port ${port} is already in use. Close the other copy, or set PORT to another number.` : error.message);
  process.exit(1);
});

/** The address a phone in the same home or office can reach. Skips VPNs and other addresses that only work here. */
function wifiAddress(): string | undefined {
  const all = Object.entries(networkInterfaces()).flatMap(([name, list]) => (list ?? []).map((a) => ({ name, ...a })));
  const usable = all.filter((a) => a.family === "IPv4" && !a.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(a.address));
  const likely = (name: string) => (/^(en|eth|wl|wi-?fi)/i.test(name) ? 0 : 1);
  return usable.sort((a, b) => likely(a.name) - likely(b.name))[0]?.address;
}

/** Lets a save that has started finish, so stopping the server never loses one. */
let stopping = false;
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, async () => {
    if (stopping) process.exit(1);
    stopping = true;
    assistant.stop();
    server.close();
    if ("closeAllConnections" in server) server.closeAllConnections();
    await store.idle();
    process.exit(0);
  });
}

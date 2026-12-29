import { spawn } from "node:child_process";

const run = (args: string[]) => spawn("npx", args, { stdio: "inherit" });
const jobs = [run(["tsx", "watch", "server/index.ts"]), run(["vite"])];
process.on("SIGINT", () => jobs.forEach((j) => j.kill()));

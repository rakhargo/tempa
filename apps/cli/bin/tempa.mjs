#!/usr/bin/env node
import { existsSync } from "node:fs";

const entry = new URL("../dist/index.js", import.meta.url);
if (!existsSync(entry)) {
  console.error("Build the Tempa workspace first with npm run build.");
  process.exitCode = 2;
} else {
  await import(entry.href);
}

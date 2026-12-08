#!/usr/bin/env node
/**
 * Build a reproducible OpenAI Developer Portal plugin ZIP from checked-in manifests
 * (`openai-plugin/plugin.json`, `openai-plugin/mcp.json`) plus shared icon and skill.
 *
 * Usage:
 *   node scripts/build-openai-plugin.mjs [--out <path/to/output.zip>]
 */

import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OPENAI_DIR = path.join(PKG_DIR, "openai-plugin");

export function buildOpenAiPluginZip({ outPath } = {}) {
  const pluginJson = JSON.parse(
    readFileSync(path.join(OPENAI_DIR, "plugin.json"), "utf8")
  );
  const version = pluginJson.version;
  if (typeof version !== "string" || !version.trim()) {
    throw new Error("openai-plugin/plugin.json must declare a non-empty version.");
  }

  const targetZip = path.resolve(
    outPath ?? path.join(PKG_DIR, `rentseek-openai-plugin-${version}.zip`)
  );
  const stageDir = mkdtempSync(path.join(os.tmpdir(), "rentseek-openai-plugin-"));

  try {
    cpSync(path.join(OPENAI_DIR, "plugin.json"), path.join(stageDir, "plugin.json"));
    cpSync(path.join(OPENAI_DIR, "mcp.json"), path.join(stageDir, "mcp.json"));
    mkdirSync(path.join(stageDir, "assets"), { recursive: true });
    cpSync(
      path.join(PKG_DIR, "assets", "icon.png"),
      path.join(stageDir, "assets", "icon.png")
    );
    mkdirSync(path.join(stageDir, "skills", "executive-compensation"), {
      recursive: true,
    });
    cpSync(
      path.join(PKG_DIR, "skills", "executive-compensation", "SKILL.md"),
      path.join(stageDir, "skills", "executive-compensation", "SKILL.md")
    );

    mkdirSync(path.dirname(targetZip), { recursive: true });
    rmSync(targetZip, { force: true });
    execFileSync(
      "zip",
      [
        "-q",
        "-X",
        targetZip,
        "plugin.json",
        "mcp.json",
        "assets/icon.png",
        "skills/executive-compensation/SKILL.md",
      ],
      { cwd: stageDir }
    );
    return { outPath: targetZip, version };
  } finally {
    rmSync(stageDir, { recursive: true, force: true });
  }
}

if (
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))
) {
  let outPath;
  for (let i = 2; i < process.argv.length; i += 1) {
    const arg = process.argv[i];
    if (arg === "--out" && i + 1 < process.argv.length) {
      outPath = process.argv[++i];
    } else if (arg.startsWith("--out=")) {
      outPath = arg.slice("--out=".length);
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  const result = buildOpenAiPluginZip({ outPath });
  console.log(JSON.stringify(result));
}

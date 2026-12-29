// Cross-platform tool discovery + a tiny spawn helper.
// Resolution order for every tool: config override -> on PATH -> common install locations.
import { spawnSync } from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";
import { homedir } from "node:os";

export const IS_WIN = process.platform === "win32";
const HOME = homedir();

// Run a command, capture output. Never throws.
export function run(cmd, args = [], opts = {}) {
  const r = spawnSync(cmd, args, {
    encoding: "utf8",
    shell: false,
    windowsHide: true,
    maxBuffer: 64 * 1024 * 1024,
    ...opts,
  });
  return {
    ok: r.status === 0,
    code: r.status,
    stdout: (r.stdout || "").toString(),
    stderr: (r.stderr || "").toString(),
    error: r.error || null,
  };
}

// Does spawning `cmd versionArgs` succeed (i.e. is it a real, runnable executable)?
function runnable(cmd, versionArgs) {
  const r = run(cmd, versionArgs);
  return r.ok || /version|usage/i.test(r.stdout + r.stderr);
}

function existing(p) {
  try {
    return p && fs.existsSync(p) ? p : "";
  } catch {
    return "";
  }
}

// Common, non-personal install locations per OS.
function candidatesFor(tool) {
  const exe = (n) => (IS_WIN ? `${n}.exe` : n);
  if (IS_WIN) {
    const local = process.env.LOCALAPPDATA || path.join(HOME, "AppData", "Local");
    switch (tool) {
      case "ffmpeg":
      case "ffprobe":
        return [
          `C:/ffmpeg/bin/${exe(tool)}`,
          path.join(local, "Microsoft", "WinGet", "Links", exe(tool)),
        ];
      case "heygen":
        return [
          path.join(HOME, "bin", "heygen.exe"),
          path.join(HOME, ".local", "bin", "heygen.exe"),
        ];
      default:
        return [];
    }
  }
  const dirs = ["/opt/homebrew/bin", "/usr/local/bin", "/usr/bin", path.join(HOME, ".local", "bin"), path.join(HOME, "bin")];
  switch (tool) {
    case "ffmpeg":
    case "ffprobe":
    case "heygen":
      return dirs.map((d) => path.join(d, tool));
    default:
      return [];
  }
}

// Find one tool. Returns { name, path, found, source }.
function findOne(name, { override, versionArgs }) {
  // 1. explicit override from config
  const ov = existing(override);
  if (ov) return { name, path: ov, found: true, source: "config" };
  // 2. on PATH (bare name)
  if (runnable(name, versionArgs)) return { name, path: name, found: true, source: "PATH" };
  // 3. common locations
  for (const c of candidatesFor(name)) {
    const p = existing(c);
    if (p && runnable(p, versionArgs)) return { name, path: p, found: true, source: "found" };
  }
  return { name, path: "", found: false, source: "" };
}

export function nodeMajor(nodePath = process.execPath) {
  const r = run(nodePath, ["--version"]);
  const m = (r.stdout || "").match(/v(\d+)\./);
  return m ? parseInt(m[1], 10) : 0;
}

// Resolve every tool the pipeline needs. Pass the config object (for overrides).
export function resolveTools(cfg = {}) {
  const ov = (cfg.tools || {});
  const ffmpeg = findOne("ffmpeg", { override: ov.ffmpeg, versionArgs: ["-version"] });
  const ffprobe = findOne("ffprobe", { override: ov.ffprobe, versionArgs: ["-version"] });
  const heygen = findOne("heygen", { override: ov.heygen, versionArgs: ["--version"] });

  // Node 22: prefer the running node if it's already >=22, else an explicit override, else a `node22` on PATH.
  let node22 = { name: "node22", path: "", found: false, source: "", major: 0 };
  if (nodeMajor(process.execPath) >= 22) {
    node22 = { name: "node22", path: process.execPath, found: true, source: "running", major: nodeMajor(process.execPath) };
  } else if (existing(ov.node22) && nodeMajor(ov.node22) >= 22) {
    node22 = { name: "node22", path: ov.node22, found: true, source: "config", major: nodeMajor(ov.node22) };
  } else {
    const probe = findOne("node22", { override: "", versionArgs: ["--version"] });
    if (probe.found && nodeMajor(probe.path) >= 22) {
      node22 = { ...probe, major: nodeMajor(probe.path) };
    }
  }

  return { ffmpeg, ffprobe, heygen, node22 };
}

// Convenience: get just the path of a resolved tool, throwing a clear error if missing.
export function requireTool(tools, key) {
  const t = tools[key];
  if (!t || !t.found) {
    throw new Error(
      `Required tool "${key}" not found. Run \`node setup.mjs\` to see how to install it, ` +
        `or set its path in config.json under "tools".`
    );
  }
  return t.path;
}

// Run `npx --yes hyperframes <args>` on any OS (Windows needs cmd.exe for npx, with quoted paths).
export function hyperframes(args, opts = {}) {
  if (!IS_WIN) return run("npx", ["--yes", "hyperframes", ...args], opts);
  const q = (a) => (/[\s"&|<>^]/.test(a) ? `"${String(a).replace(/"/g, '""')}"` : a);
  const line = ["npx", "--yes", "hyperframes", ...args].map(q).join(" ");
  return run(process.env.ComSpec || "cmd.exe", ["/d", "/s", "/c", `"${line}"`], { windowsVerbatimArguments: true, ...opts });
}

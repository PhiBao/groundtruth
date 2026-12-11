import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BoxHandle, BoxProvider } from "../providers/boxlite.js";
import type { EventLog } from "../events/eventLog.js";
import type { ArtifactRepo } from "../store/artifacts.js";

const EXCLUDED = new Set(["node_modules", "data", "package-lock.json", ".git", ".DS_Store"]);

export interface ReproEnvironment {
  box: BoxHandle;
  publicUrl: string | null;
}

export interface SetupDeps {
  runId: string;
  boxProvider: BoxProvider;
  events: EventLog;
  artifacts: ArtifactRepo;
  fixtureDir: string;
  image?: string;
}

function stageFixture(fixtureDir: string): string {
  const staged = mkdtempSync(join(tmpdir(), "gt-fixture-"));
  cpSync(fixtureDir, staged, {
    recursive: true,
    filter: (src) => {
      const name = src.split("/").pop() ?? "";
      return !EXCLUDED.has(name);
    },
  });
  return staged;
}

/**
 * SETUP stage: boot a fresh reproduction VM, copy the fixture repo in,
 * install dependencies and prove the baseline suite runs. Emits box_ready.
 */
export async function createReproBox(deps: SetupDeps): Promise<ReproEnvironment> {
  const { runId, events } = deps;
  const name = `gt-repro-${runId}`;
  events.append(runId, "command", { tool: "setup", step: "create box", name });
  const box = await deps.boxProvider.createBox({ name, image: deps.image ?? "node:22-alpine" });

  const staged = stageFixture(deps.fixtureDir);
  try {
    await box.copyIn(staged, "/workspace");
  } finally {
    rmSync(staged, { recursive: true, force: true });
  }

  const gitCheck = await box.exec("git", ["--version"]);
  if (gitCheck.exitCode !== 0) {
    const install = await box.exec("sh", [
      "-c",
      "if command -v apt-get >/dev/null; then apt-get update -qq && apt-get install -y -qq git; else apk add --no-cache git; fi",
    ]);
    events.append(runId, "output", {
      tool: "setup",
      step: "install git",
      exitCode: install.exitCode,
      stdout: install.stdout.slice(-800),
      stderr: install.stderr.slice(-800),
    });
    if (install.exitCode !== 0) throw new Error(`Could not install git in the reproduction box: ${install.stderr.slice(-400)}`);
  }

  const install = await box.exec("npm", ["install", "--no-audit", "--no-fund"], { cwd: "/workspace", timeoutSecs: 300 });
  events.append(runId, "output", {
    tool: "setup",
    step: "npm install",
    exitCode: install.exitCode,
    stdout: install.stdout.slice(-1500),
    stderr: install.stderr.slice(-1500),
  });
  if (install.exitCode !== 0) throw new Error(`npm install failed in the reproduction box: ${install.stderr.slice(-500)}`);

  const gitInit = await box.exec(
    "sh",
    ["-c", "git init -q && git add -A && git -c user.email=agent@groundtruth -c user.name=groundtruth commit -qm baseline"],
    { cwd: "/workspace" },
  );
  if (gitInit.exitCode !== 0) throw new Error(`Could not create the baseline commit: ${gitInit.stderr}`);

  const baseline = await box.exec("npm", ["test"], { cwd: "/workspace", timeoutSecs: 180 });
  deps.artifacts.create({
    runId,
    kind: "log",
    name: "baseline-tests.log",
    content: `$ npm test\nexit ${baseline.exitCode}\n\n${baseline.stdout}\n${baseline.stderr}`,
  });
  events.append(runId, "output", {
    tool: "setup",
    step: "baseline tests",
    exitCode: baseline.exitCode,
    stdout: baseline.stdout.slice(-1500),
    stderr: baseline.stderr.slice(-1500),
  });
  if (baseline.exitCode !== 0) throw new Error("The fixture's baseline test suite fails - the reproduction environment is not trustworthy");

  // Run the service and expose it on a public URL so external-vantage checks
  // (and customer scripts in probe sandboxes) can reach it.
  const started = await box.exec("sh", ["-c", "nohup node src/server.js > /tmp/tickets.log 2>&1 & sleep 1; cat /tmp/tickets.log"], { cwd: "/workspace" });
  let healthy = false;
  for (let i = 0; i < 15 && !healthy; i++) {
    const check = await box.exec("wget", ["-qO-", "http://127.0.0.1:4001/health"]);
    healthy = check.exitCode === 0 && check.stdout.includes("tickets-service");
    if (!healthy) await new Promise((r) => setTimeout(r, 500));
  }
  events.append(runId, "output", {
    tool: "setup",
    step: "start service",
    exitCode: started.exitCode,
    stdout: started.stdout.slice(-800),
    healthy,
  });
  if (!healthy) throw new Error("The tickets service did not become healthy in the reproduction box");

  const serviceUrl = await box.tunnel(4001);
  events.append(runId, "box_ready", { boxId: box.id, name, image: deps.image ?? "node:22-alpine", serviceUrl });
  return { box, publicUrl: serviceUrl };
}

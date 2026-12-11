import {
  ApiKeyCredential,
  BoxliteRestOptions,
  JsBoxlite,
  type Boxlite,
} from "@boxlite-ai/boxlite";

export interface BoxExecResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export interface BoxExecOptions {
  env?: Record<string, string>;
  cwd?: string;
  timeoutSecs?: number;
}

export interface BoxHandle {
  id: string;
  name: string;
  exec(cmd: string, args?: string[], opts?: BoxExecOptions): Promise<BoxExecResult>;
  copyIn(hostPath: string, dest: string): Promise<void>;
  tunnel(port: number): Promise<string>;
  stop(): Promise<void>;
  remove(): Promise<void>;
}

export interface CreateBoxOptions {
  name: string;
  image?: string;
  cpus?: number;
  memoryMib?: number;
  entrypoint?: string[];
  cmd?: string[];
}

export interface BoxProvider {
  kind: "boxlite" | "docker";
  createBox(opts: CreateBoxOptions): Promise<BoxHandle>;
  getBox(name: string): Promise<BoxHandle | null>;
}

type RuntimeBox = NonNullable<Awaited<ReturnType<Boxlite["get"]>>>;

async function collect(stream: { next(): Promise<string | null> }): Promise<string> {
  let out = "";
  for (let chunk = await stream.next(); chunk !== null; chunk = await stream.next()) {
    out += chunk;
  }
  return out;
}

function wrapBox(runtime: Boxlite, box: RuntimeBox, name: string): BoxHandle {
  const id = box.id;
  return {
    id,
    name,
    async exec(cmd, args = [], opts = {}) {
      const env = opts.env
        ? Object.entries(opts.env).map(([k, v]) => [k, v] as [string, string])
        : null;
      const execution = await box.exec(
        cmd,
        args,
        env,
        false,
        null,
        opts.timeoutSecs ?? null,
        opts.cwd ?? null,
      );
      // Non-interactive exec: close stdin so commands that read it (cat, grep,
      // node, ...) exit instead of hanging until the timeout.
      await execution.stdin().then((s) => s.close()).catch(() => undefined);
      const [stdout, stderr, result] = await Promise.all([
        execution.stdout().then(collect),
        execution.stderr().then(collect),
        execution.wait(),
      ]);
      return { exitCode: result.exitCode ?? 0, stdout, stderr };
    },
    async copyIn(hostPath, dest) {
      await box.copyIn(hostPath, dest);
    },
    async tunnel(port) {
      const tunnel = await box.network.tunnel({ address: "127.0.0.1", port, family: "ipv4", flowlabel: 0 } as never);
      const uri = tunnel.uri();
      if (!uri) throw new Error("BoxLite returned a local tunnel with no public URL");
      return uri;
    },
    async stop() {
      await box.stop();
    },
    async remove() {
      await runtime.remove(box.id, true).catch(async () => {
        await runtime.remove(name, true);
      });
    },
  };
}

/**
 * BoxLite Cloud box provider. The runtime is created lazily so importing this
 * module never requires credentials.
 */
export function createBoxliteProvider(opts: {
  apiKey?: string;
  restUrl: string;
}): BoxProvider {
  let runtime: Boxlite | null = null;
  const rt = (): Boxlite => {
    if (!runtime) {
      runtime = JsBoxlite.rest(
        new BoxliteRestOptions({
          url: opts.restUrl,
          credential: opts.apiKey ? new ApiKeyCredential(opts.apiKey) : undefined,
        }),
      );
    }
    return runtime;
  };

  return {
    kind: "boxlite",
    async getBox(name) {
      const box = await rt().get(name);
      return box ? wrapBox(rt(), box, name) : null;
    },
    async createBox(o) {
      const existing = await rt().get(o.name);
      if (existing) {
        await existing.start().catch(() => undefined);
        return wrapBox(rt(), existing, o.name);
      }
      const box = await rt().create(
        {
          image: o.image ?? "python:alpine",
          cpus: o.cpus,
          memoryMib: o.memoryMib,
          detach: true,
          autoStop: 0,
          autoDelete: 0,
          entrypoint: o.entrypoint,
          cmd: o.cmd,
          network: { inbound: { mode: "enabled" } },
        },
        o.name,
      );
      await box.start();
      const wrapped = wrapBox(rt(), box, o.name);
      // The VM may still be booting right after start; wait until it answers.
      for (let attempt = 0; attempt < 10; attempt++) {
        const probe = await wrapped.exec("true").catch(() => ({ exitCode: 1, stdout: "", stderr: "" }));
        if (probe.exitCode === 0) break;
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      return wrapped;
    },
  };
}

/**
 * Browser-verified UI check (no dependencies, CDP over WebSocket).
 * Launches headless Chrome, opens a URL at several widths and reports:
 * horizontal overflow, rendered headings, console errors, and text contrast.
 *
 * Usage: pnpm tsx scripts/ui-check.ts [url]
 */
import { spawn } from "node:child_process";

const URL_TO_CHECK = process.argv[2] ?? "http://localhost:3000/";
const EXTRA_EXPR = process.argv[3];
const CHROME = process.env.CHROME_BIN ?? "google-chrome";
const PORT = 9333;

interface Cdp {
  send(method: string, params?: Record<string, unknown>): Promise<Record<string, unknown>>;
  close(): void;
}

async function connect(wsUrl: string): Promise<Cdp> {
  const ws = new WebSocket(wsUrl);
  await new Promise<void>((resolve, reject) => {
    ws.onopen = () => resolve();
    ws.onerror = (e) => reject(e);
  });
  let nextId = 1;
  const pending = new Map<number, (v: Record<string, unknown>) => void>();
  ws.onmessage = (msg) => {
    const data = JSON.parse(String(msg.data)) as { id?: number; result?: Record<string, unknown> };
    if (data.id && pending.has(data.id)) {
      pending.get(data.id)!(data.result ?? {});
      pending.delete(data.id);
    }
  };
  return {
    send(method, params) {
      const id = nextId++;
      ws.send(JSON.stringify({ id, method, params }));
      return new Promise((resolve) => pending.set(id, resolve));
    },
    close() {
      ws.close();
    },
  };
}

async function waitForChrome(): Promise<string> {
  for (let i = 0; i < 50; i++) {
    try {
      const r = await fetch(`http://127.0.0.1:${PORT}/json/version`);
      if (r.ok) return ((await r.json()) as { webSocketDebuggerUrl: string }).webSocketDebuggerUrl;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("Chrome did not start");
}

const chrome = spawn(CHROME, [
  "--headless=new",
  "--no-sandbox",
  "--disable-gpu",
  "--disable-dev-shm-usage",
  `--remote-debugging-port=${PORT}`,
  "about:blank",
], { stdio: "ignore" });

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const evaluate = async (cdp: Cdp, expression: string): Promise<unknown> => {
  const res = await cdp.send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true });
  const result = res.result as { value?: unknown; description?: string };
  if ((res.exceptionDetails as unknown) !== undefined) throw new Error(result?.description ?? "evaluation failed");
  return result?.value;
};

try {
  await waitForChrome();
  const tab = await fetch(`http://127.0.0.1:${PORT}/json/new?${encodeURIComponent(URL_TO_CHECK)}`, { method: "PUT" }).then((r) => r.json() as Promise<{ webSocketDebuggerUrl: string }>);
  const cdp = await connect(tab.webSocketDebuggerUrl);
  await cdp.send("Runtime.enable");
  await cdp.send("Page.enable");

  const widths = [1440, 1024, 390];
  const report: Record<string, unknown>[] = [];

  for (const width of widths) {
    await cdp.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 500 });
    await cdp.send("Page.navigate", { url: URL_TO_CHECK });
    await sleep(2500);

    const data = await evaluate(
      cdp,
      `(() => {
        const doc = document.documentElement;
        const overflow = doc.scrollWidth - doc.clientWidth;
        const offenders = [...document.querySelectorAll('*')].filter(el => {
          const r = el.getBoundingClientRect();
          return r.width > 0 && r.right > doc.clientWidth + 1;
        }).slice(0, 8).map(el => el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0] + ' @' + Math.round(el.getBoundingClientRect().right));
        const headings = [...document.querySelectorAll('h1,h2,.eyebrow')].slice(0, 8).map(el => el.textContent.trim().slice(0, 60));
        const bg = getComputedStyle(document.body).backgroundColor;
        const fg = getComputedStyle(document.body).color;
        const parse = c => (c.match(/\\d+(\\.\\d+)?/g) || []).slice(0,3).map(Number);
        const lum = c => { const [r,g,b] = parse(c).map(v => { v/=255; return v <= 0.03928 ? v/12.92 : Math.pow((v+0.055)/1.055, 2.4); }); return 0.2126*r + 0.7152*g + 0.0722*b; };
        const l1 = lum(bg), l2 = lum(fg);
        const contrast = (Math.max(l1,l2)+0.05)/(Math.min(l1,l2)+0.05);
        const fonts = [...new Set([...document.querySelectorAll('h1,.wordmark,.stage,.event .ts')].map(el => getComputedStyle(el).fontFamily.split(',')[0]))];
        return { overflow, offenders, headings, bg, fg, contrast: Math.round(contrast*100)/100, fonts, root: document.getElementById('root')?.childElementCount ?? 0 };
      })()`,
    );
    report.push({ width, ...(data as Record<string, unknown>) });
    if (EXTRA_EXPR) {
      const extra = await evaluate(cdp, EXTRA_EXPR);
      report[report.length - 1]!.extra = extra;
    }
  }

  // console errors on the last page
  const logs = await evaluate(cdp, `JSON.stringify(window.__errors ?? [])`);
  cdp.close();
  console.log(JSON.stringify({ url: URL_TO_CHECK, report, logs }, null, 2));
} finally {
  chrome.kill();
}

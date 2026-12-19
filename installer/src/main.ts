import { exec, execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import http from "node:http";
import path from "node:path";
import { testConnection } from "./db";
import { checkLicense, install, isAdmin, newJob, payloadDir, portFree, removeMfaFile, type Job } from "./install";
import { COLLEGE_TYPES, type InstallRequest } from "./types";
import { resetAdminMfa } from "./reset-mfa";
import { normalizePhone, validateAdmin, validateAll, validateCollege, validateDb, validateServer } from "./validate";
import { encodeRequestCode } from "../../frontend/src/lib/license/format";
import { machineComponents } from "../../frontend/src/lib/license/fingerprint";
// @ts-expect-error esbuild "text" loader
import page from "../ui/index.html";

const dev = process.argv.includes("--dev");
const token = randomBytes(24).toString("hex");
let job: Job = newJob();
let mfaFile: string | null = null;

function send(res: http.ServerResponse, status: number, body: unknown, type = "application/json") {
  res.writeHead(status, { "Content-Type": `${type}; charset=utf-8`, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'" });
  res.end(typeof body === "string" ? body : JSON.stringify(body));
}

function readBody(req: http.IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let n = 0;
    const chunks: Buffer[] = [];
    req.on("data", (c: Buffer) => {
      n += c.length;
      if (n > 200_000) reject(new Error("too large"));
      else chunks.push(c);
    });
    req.on("end", () => {
      try {
        resolve(chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : {});
      } catch (e) {
        reject(e);
      }
    });
  });
}

const server = http.createServer(async (req, res) => {
  try {
    const host = req.headers.host ?? "";
    // DNS-rebinding guard: only ever answer to our own loopback address.
    if (!/^(127\.0\.0\.1|localhost):\d+$/.test(host)) return send(res, 403, { error: "forbidden" });
    const url = new URL(req.url ?? "/", `http://${host}`);
    if (req.method === "GET" && url.pathname === "/") return send(res, 200, (page as string).replace("__TOKEN__", token), "text/html");
    if (req.headers["x-setup-token"] !== token) return send(res, 403, { error: "forbidden" });

    if (req.method === "GET" && url.pathname === "/api/env") {
      const comps = await machineComponents();
      const programData = process.env.ProgramData ?? "C:\\ProgramData";
      const programFiles = process.env.ProgramFiles ?? "C:\\Program Files";
      return send(res, 200, {
        collegeTypes: COLLEGE_TYPES,
        admin: await isAdmin(),
        dev,
        payloadOk: existsSync(path.join(payloadDir(), "app", "server.js")),
        hardwareOk: comps.filter(Boolean).length >= 2,
        requestCode: encodeRequestCode({ v: 1, fp: comps, t: Date.now() }),
        defaults: { installDir: path.join(programFiles, "ColossusIQ"), dataDir: path.join(programData, "ColossusIQ"), port: 3000 },
      });
    }
    if (req.method === "POST") {
      const body = (await readBody(req)) as Record<string, unknown>;
      switch (url.pathname) {
        case "/api/validate/college":
          return send(res, 200, { errors: validateCollege(body as never) });
        case "/api/validate/server": {
          const errors = validateServer(body as never);
          if (!Object.keys(errors).length && !(await portFree(Number(body.port)))) {
            const running = await fetch(`http://127.0.0.1:${Number(body.port)}/api/license/status`).then((r) => r.ok, () => false);
            if (!running) errors.port = "This port is already in use on this server.";
          }
          return send(res, 200, { errors });
        }
        case "/api/db/test": {
          const errors = validateDb(body as never);
          if (Object.keys(errors).length) return send(res, 200, { ok: false, errors, error: "Fill in the highlighted fields.", warnings: [] });
          return send(res, 200, await testConnection(body as never));
        }
        case "/api/admin/validate":
          return send(res, 200, { errors: validateAdmin(body as never) });
        case "/api/license/check": {
          const st = await checkLicense(String(body.key ?? ""));
          return send(res, 200, { state: st.state, ok: st.state === "valid" || st.state === "expiring", message: st.message, college: st.payload?.college ?? null, id: st.payload?.id ?? null, expires: st.payload?.expires ?? null, maxStudents: st.payload?.maxStudents ?? null, maxStaff: st.payload?.maxStaff ?? null });
        }
        case "/api/license/save-request": {
          const comps = await machineComponents();
          const file = path.join(path.dirname(process.execPath), "request-code.txt");
          const target = dev ? path.join(process.cwd(), "request-code.txt") : file;
          writeFileSync(target, `${encodeRequestCode({ v: 1, fp: comps, t: Date.now() })}\r\n`);
          return send(res, 200, { file: target });
        }
        case "/api/install": {
          if (job.running) return send(res, 409, { error: "Installation is already running." });
          const errors = validateAll(body as Partial<InstallRequest>);
          if (Object.keys(errors).length) return send(res, 422, { errors });
          (body as unknown as InstallRequest).college.phone = normalizePhone((body as unknown as InstallRequest).college.phone);
          job = newJob();
          void install(job, body as unknown as InstallRequest, { dev }).then(() => {
            mfaFile = job.result?.mfaFile ?? null;
          });
          return send(res, 202, { started: true });
        }
        case "/api/finish": {
          if (body.mfaConfirmed) removeMfaFile(mfaFile);
          const open = String(body.openUrl ?? "");
          if (/^https?:\/\//.test(open) && process.platform === "win32") execFile("cmd", ["/c", "start", "", open], { windowsHide: true });
          send(res, 200, { ok: true });
          setTimeout(() => process.exit(0), 400);
          return;
        }
      }
    }
    if (req.method === "GET" && url.pathname === "/api/install") return send(res, 200, job);
    return send(res, 404, { error: "not_found" });
  } catch (e) {
    send(res, 500, { error: (e as Error).message });
  }
});

async function main() {
  // Recovery command: no wizard, no browser.
  if (process.argv.includes("--reset-admin-mfa")) {
    if (process.platform === "win32" && !dev && !(await isAdmin())) {
      console.log("Run this from an Administrator command prompt (right-click Command Prompt or PowerShell, choose Run as administrator).");
      process.exit(1);
    }
    process.exit(await resetAdminMfa(process.argv));
  }
  // Installing needs Administrator rights; ask Windows to relaunch elevated.
  if (process.platform === "win32" && !dev && !process.argv.includes("--elevated") && !(await isAdmin())) {
    const ps = `Start-Process -FilePath '${process.execPath.replace(/'/g, "''")}' -ArgumentList '--elevated' -Verb RunAs`;
    execFile("powershell.exe", ["-NoProfile", "-Command", ps], { windowsHide: true }, () => process.exit(0));
    return;
  }
  const port = Number(process.env.CIQ_SETUP_PORT) || 0;
  server.listen(port, "127.0.0.1", () => {
    const addr = server.address();
    const p = typeof addr === "object" && addr ? addr.port : 0;
    const url = `http://127.0.0.1:${p}/`;
    console.log(`ColossusIQ Setup is running at ${url}\nLeave this window open until setup finishes.`);
    if (!process.argv.includes("--no-browser") && process.platform === "win32") exec(`start "" "${url}"`, { windowsHide: true });
  });
}
void main();

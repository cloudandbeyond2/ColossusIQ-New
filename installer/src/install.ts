import { execFile, spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";
import { promisify } from "node:util";
import QRCode from "qrcode";
import { base32, bootstrapCollege, otpauthUri, slugify } from "./bootstrap";
import { applyMigrations, connectionUrl, ensureDatabase, newClient } from "./db";
import type { InstallRequest } from "./types";
import { machineComponents } from "../../frontend/src/lib/license/fingerprint";
import { licenseDir, writeLastSeen, writeLicenseKey } from "../../frontend/src/lib/license/store";
import { PUBLIC_KEY_B64 } from "../../frontend/src/lib/license/public-key";
import { publicKeyFromRaw } from "../../frontend/src/lib/license/format";
import { evaluateLicense, type LicenseStatus } from "../../frontend/src/lib/license/verify";

const run = promisify(execFile);
const TASK = "ColossusIQ";

export const payloadDir = () => process.env.CIQ_SETUP_PAYLOAD || path.join(path.dirname(process.execPath), "payload");

export async function isAdmin(): Promise<boolean> {
  if (process.platform !== "win32") return true;
  try {
    await run("net", ["session"], { windowsHide: true });
    return true;
  } catch {
    return false;
  }
}

export async function checkLicense(key: string): Promise<LicenseStatus> {
  return evaluateLicense({ key, now: Date.now(), components: await machineComponents(), publicKey: publicKeyFromRaw(PUBLIC_KEY_B64) });
}

export function portFree(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = net.createServer();
    s.once("error", () => resolve(false));
    s.once("listening", () => s.close(() => resolve(true)));
    s.listen(port, "0.0.0.0");
  });
}

export interface StepState { id: string; title: string; status: "pending" | "running" | "done" | "error" }
export interface InstallResult {
  url: string;
  adminEmail: string;
  totpSecret: string | null;
  totpUri: string | null;
  totpQrSvg: string | null;
  mfaFile: string | null;
  started: boolean;
  healthy: boolean;
  college: string;
}
export interface Job { running: boolean; steps: StepState[]; log: string[]; error: string | null; result: InstallResult | null }

const STEPS: Array<[string, string]> = [
  ["checks", "Checking this server"],
  ["files", "Copying application files"],
  ["config", "Writing secure settings"],
  ["database", "Connecting to the database"],
  ["schema", "Creating the database structure"],
  ["college", "Setting up your college and administrator"],
  ["license", "Installing the licence"],
  ["service", "Registering the ColossusIQ service"],
  ["start", "Starting ColossusIQ"],
];

export function newJob(): Job {
  return { running: false, steps: STEPS.map(([id, title]) => ({ id, title, status: "pending" })), log: [], error: null, result: null };
}

function parseEnv(file: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m?.[1]) out[m[1]] = (m[2] ?? "").replace(/^"|"$/g, "");
  }
  return out;
}

const q = (v: string) => (/[\s#"']/.test(v) ? `"${v.replace(/"/g, '\\"')}"` : v);

async function sh(cmd: string, args: string[]): Promise<string> {
  const { stdout } = await run(cmd, args, { windowsHide: true, maxBuffer: 10 * 1024 * 1024 });
  return stdout;
}

async function hashPassword(nodeExe: string, installDir: string, password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const p = spawn(nodeExe, [path.join(installDir, "hash-password.cjs")], { windowsHide: true });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("error", reject);
    p.on("close", (code) => (code === 0 && out.startsWith("$argon2") ? resolve(out) : reject(new Error(`Could not hash the password: ${err.trim() || `exit ${code}`}`))));
    p.stdin.end(password);
  });
}

export async function install(job: Job, req: InstallRequest, opts: { dev: boolean }): Promise<void> {
  job.running = true;
  job.error = null;
  const setStep = (id: string, status: StepState["status"]) => {
    const s = job.steps.find((x) => x.id === id);
    if (s) s.status = status;
  };
  const log = (m: string) => job.log.push(m);
  let current = "checks";
  const step = async (id: string, fn: () => Promise<void>) => {
    current = id;
    setStep(id, "running");
    await fn();
    setStep(id, "done");
  };

  const { college, server, db, admin } = req;
  const payload = payloadDir();
  const installDir = path.resolve(server.installDir);
  const dataDir = path.resolve(server.dataDir);
  const configDir = path.join(dataDir, "config");
  const envFile = path.join(configDir, "app.env");
  const nodeExe = path.join(installDir, "runtime", "node.exe");
  const win = process.platform === "win32";
  let started = false, healthy = false;
  let boot: Awaited<ReturnType<typeof bootstrapCollege>> | null = null;
  let mfaFile: string | null = null;

  try {
    await step("checks", async () => {
      if (!existsSync(path.join(payload, "app", "server.js"))) throw new Error(`The application files were not found next to the installer (${payload}). Keep the "payload" folder beside the setup program.`);
      if (win && !opts.dev && !(await isAdmin())) throw new Error("Setup must run as Administrator. Close it, right-click the setup program and choose \"Run as administrator\".");
      const existing = win ? await sh("schtasks", ["/Query", "/TN", TASK]).then(() => true, () => false) : false;
      if (!existing && !(await portFree(server.port))) throw new Error(`Port ${server.port} is already in use on this server. Choose another port.`);
      const lic = await checkLicense(req.licenseKey);
      if (lic.state !== "valid" && lic.state !== "expiring") throw new Error(`The licence is not valid for this server: ${lic.message}`);
      log("Server checks passed.");
    });

    await step("files", async () => {
      if (win) await sh("schtasks", ["/End", "/TN", TASK]).catch(() => undefined);
      await new Promise((r) => setTimeout(r, 1500));
      mkdirSync(installDir, { recursive: true });
      rmSync(path.join(installDir, "app"), { recursive: true, force: true });
      log("Copying the application…");
      cpSync(path.join(payload, "app"), path.join(installDir, "app"), { recursive: true });
      mkdirSync(path.join(installDir, "runtime"), { recursive: true });
      cpSync(path.join(payload, "runtime"), path.join(installDir, "runtime"), { recursive: true });
      for (const f of ["launcher.cjs", "hash-password.cjs"]) cpSync(path.join(payload, f), path.join(installDir, f));
      // Keep a copy of this program so support tools still work after the setup folder is deleted.
      if (/ColossusIQ-Setup\.exe$/i.test(process.execPath)) {
        mkdirSync(path.join(installDir, "tools"), { recursive: true });
        cpSync(process.execPath, path.join(installDir, "tools", "ColossusIQ-Tools.exe"));
        writeFileSync(path.join(installDir, "reset-admin-mfa.cmd"), `@echo off\r\nREM Issues a new authenticator key for an administrator who lost theirs. Run as Administrator.\r\nif "%~1"=="" (echo Usage: reset-admin-mfa.cmd admin@yourcollege.edu & exit /b 2)\r\n"%~dp0tools\\ColossusIQ-Tools.exe" --reset-admin-mfa %*\r\n`);
      }
      log("Files installed.");
    });

    const prior = existsSync(envFile) ? parseEnv(envFile) : {};
    const sessionSecret = prior.SESSION_SECRET || randomBytes(48).toString("base64");
    const mfaKey = prior.MFA_ENCRYPTION_KEY || randomBytes(48).toString("base64");
    const slug = slugify(college.shortName || college.name);

    await step("config", async () => {
      mkdirSync(configDir, { recursive: true });
      mkdirSync(path.join(dataDir, "logs"), { recursive: true });
      const lines = [
        "# ColossusIQ settings. Written by setup. Contains secrets: keep this file private and back it up.",
        "NODE_ENV=production",
        `PORT=${server.port}`,
        "HOSTNAME=0.0.0.0",
        `PUBLIC_APP_URL=${q(server.publicUrl.replace(/\/+$/, ""))}`,
        `SESSION_SECRET=${q(sessionSecret)}`,
        `MFA_ENCRYPTION_KEY=${q(mfaKey)}`,
        "DATA_BACKEND=postgres",
        `DATABASE_URL=${q(connectionUrl(db))}`,
        "NEXT_PUBLIC_API_MODE=mock",
        `INSTITUTION_ID=uni-${slug}`,
        `INSTITUTION_NAME=${q(college.universityName || college.name)}`,
        `INSTITUTION_SHORT_NAME=${q(college.shortName)}`,
        "LICENSE_ENFORCE=1",
        `LICENSE_DIR=${q(path.join(dataDir, "license"))}`,
        "",
      ];
      writeFileSync(envFile, lines.join("\r\n"), { encoding: "utf8", mode: 0o600 });
      if (win && !(opts.dev && process.env.CIQ_SETUP_NO_SERVICE === "1")) {
        await sh("icacls", [dataDir, "/inheritance:r", "/grant:r", "*S-1-5-32-544:(OI)(CI)F", "*S-1-5-18:(OI)(CI)F"]).catch(() => log("Warning: could not restrict folder permissions; restrict the data folder to Administrators manually."));
      }
      log(prior.SESSION_SECRET ? "Existing secrets were kept." : "New secrets generated.");
    });

    const client = newClient(db);
    try {
      await step("database", async () => {
        await ensureDatabase(db, log);
        await client.connect();
        log("Connected to PostgreSQL.");
      });

      await step("schema", async () => {
        const n = await applyMigrations(client, path.join(payload, "db", "migrations"), log);
        log(n === 0 ? "Database structure is already up to date." : `${n} migration(s) applied.`);
      });

      await step("college", async () => {
        const hash = await hashPassword(nodeExe, installDir, admin.password);
        // The authenticator secret is written to disk first: if anything fails after the database commit it can still be recovered.
        const totpSecret = new Uint8Array(randomBytes(20));
        const adminEmail = admin.email.trim().toLowerCase();
        mfaFile = path.join(configDir, "admin-authenticator-setup.txt");
        writeFileSync(mfaFile, `Authenticator setup for ${adminEmail}\r\nAdd this account in an authenticator app (scan the QR in setup, or enter the key manually).\r\nKey: ${base32(totpSecret)}\r\nURI: ${otpauthUri(totpSecret, adminEmail)}\r\n\r\nDelete this file once the authenticator is working.\r\n`, { mode: 0o600 });
        boot = await bootstrapCollege(client, { college, adminName: admin.fullName, adminEmail, passwordHash: hash, mfaKey, seedFile: path.join(payload, "db", "seed-0001.sql"), totpSecret }, log);
        if (boot.skipped) {
          removeMfaFile(mfaFile);
          mfaFile = null;
        }
      });
    } finally {
      await client.end().catch(() => undefined);
    }

    await step("license", async () => {
      process.env.LICENSE_DIR = path.join(dataDir, "license");
      if (licenseDir() !== path.resolve(process.env.LICENSE_DIR)) throw new Error("Licence folder mismatch.");
      await writeLicenseKey(req.licenseKey);
      await writeLastSeen(await machineComponents(), Date.now());
      log(`Licence saved to ${process.env.LICENSE_DIR}.`);
    });

    await step("service", async () => {
      const logFile = path.join(dataDir, "logs", "colossusiq.log");
      const startCmd = path.join(installDir, "start-colossusiq.cmd");
      writeFileSync(startCmd, `@echo off\r\n"${nodeExe}" "${path.join(installDir, "launcher.cjs")}" "${envFile}" >> "${logFile}" 2>&1\r\n`);
      writeFileSync(path.join(installDir, "uninstall-service.cmd"), `@echo off\r\nschtasks /End /TN ${TASK}\r\nschtasks /Delete /TN ${TASK} /F\r\nnetsh advfirewall firewall delete rule name="ColossusIQ (port ${server.port})"\r\necho The service was removed. Your data and database were kept.\r\n`);
      const noService = opts.dev && process.env.CIQ_SETUP_NO_SERVICE === "1"; // test harness only (never set by customers)
      if (noService) log("Test mode: service registration skipped.");
      else if (win) {
        await sh("schtasks", ["/Create", "/TN", TASK, "/SC", "ONSTART", "/RU", "SYSTEM", "/RL", "HIGHEST", "/F", "/TR", `"${startCmd}"`]);
        log("Scheduled task created (starts at every boot).");
        if (server.openFirewall) {
          await sh("netsh", ["advfirewall", "firewall", "delete", "rule", `name=ColossusIQ (port ${server.port})`]).catch(() => undefined);
          await sh("netsh", ["advfirewall", "firewall", "add", "rule", `name=ColossusIQ (port ${server.port})`, "dir=in", "action=allow", "protocol=TCP", `localport=${server.port}`]);
          log(`Firewall opened for TCP ${server.port}.`);
        }
      } else log("Not Windows: service registration skipped.");
    });

    await step("start", async () => {
      if (opts.dev && process.env.CIQ_SETUP_NO_SERVICE === "1" && server.autoStart) {
        const child = spawn(nodeExe, [path.join(installDir, "launcher.cjs"), envFile], { detached: true, stdio: "ignore", windowsHide: true });
        child.unref();
        writeFileSync(path.join(dataDir, "test-server.pid"), String(child.pid));
        started = true;
      } else if (!server.autoStart || !win) {
        log("Start skipped. Start it with: schtasks /Run /TN ColossusIQ");
        return;
      } else {
        await sh("schtasks", ["/Run", "/TN", TASK]);
        started = true;
      }
      for (let i = 0; i < 60; i++) {
        await new Promise((r) => setTimeout(r, 2000));
        try {
          const res = await fetch(`http://127.0.0.1:${server.port}/api/license/status`);
          if (res.ok && ((await res.json()) as { usable?: boolean }).usable) {
            healthy = true;
            break;
          }
        } catch {
          /* still starting */
        }
      }
      log(healthy ? "ColossusIQ is running." : "ColossusIQ was started but did not answer within 2 minutes. See the log: " + path.join(dataDir, "logs", "colossusiq.log"));
    });

    const b = boot as Awaited<ReturnType<typeof bootstrapCollege>> | null;
    job.result = {
      url: server.publicUrl,
      adminEmail: admin.email,
      totpSecret: b?.totpSecretBase32 ?? null,
      totpUri: b?.totpUri ?? null,
      totpQrSvg: b?.totpUri ? await QRCode.toString(b.totpUri, { type: "svg", margin: 1, width: 220 }) : null,
      mfaFile,
      started,
      healthy,
      college: college.name,
    };
  } catch (e) {
    setStep(current, "error");
    job.error = (e as Error).message;
    log(`ERROR: ${job.error}`);
  } finally {
    job.running = false;
  }
}

export function removeMfaFile(file: string | null | undefined) {
  if (file) rmSync(file, { force: true });
}

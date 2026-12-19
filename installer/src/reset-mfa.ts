import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import readline from "node:readline";
import { Client } from "pg";
import QRCode from "qrcode";
import { base32, encryptSecret, otpauthUri } from "./bootstrap";
import { friendlyDbError } from "./db";

/*
 * ColossusIQ-Tools.exe --reset-admin-mfa <email> [--env <app.env>] [--yes]
 *
 * For an administrator who lost their authenticator. Runs on the server (needs Administrator rights to read the settings file),
 * issues a NEW authenticator key for that account and invalidates the old one. The password is not touched.
 */

function parseEnv(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of text.split(/\r?\n/)) {
    const m = /^([A-Z0-9_]+)=(.*)$/.exec(line);
    if (m?.[1]) out[m[1]] = (m[2] ?? "").replace(/^"|"$/g, "").replace(/\\"/g, '"');
  }
  return out;
}

function clientFromUrl(url: string): Client {
  const u = new URL(url);
  const mode = u.searchParams.get("sslmode");
  const strict = u.searchParams.get("sslaccept") === "strict";
  return new Client({
    host: u.hostname,
    port: Number(u.port) || 5432,
    user: decodeURIComponent(u.username),
    password: decodeURIComponent(u.password),
    database: decodeURIComponent(u.pathname.slice(1)),
    ssl: !mode || mode === "disable" ? false : { rejectUnauthorized: strict },
    connectionTimeoutMillis: 10_000,
  });
}

const ask = (q: string) =>
  new Promise<string>((resolve) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(q, (a) => {
      rl.close();
      resolve(a);
    });
  });

export async function resetAdminMfa(argv: string[]): Promise<number> {
  const at = argv.indexOf("--reset-admin-mfa");
  const email = (argv[at + 1] ?? "").trim().toLowerCase();
  const envIdx = argv.indexOf("--env");
  const envFile = envIdx >= 0 ? (argv[envIdx + 1] ?? "") : path.join(process.env.ProgramData ?? "C:\\ProgramData", "ColossusIQ", "config", "app.env");
  const say = (s = "") => console.log(s);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    say("Usage: ColossusIQ-Tools.exe --reset-admin-mfa <administrator-email> [--env <path to app.env>] [--yes]");
    return 2;
  }
  let settings: Record<string, string>;
  try {
    settings = parseEnv(readFileSync(envFile, "utf8"));
  } catch {
    say(`Cannot read the settings file:\n  ${envFile}\n\nRun this from an Administrator command prompt on the ColossusIQ server.${existsSync(envFile) ? "" : " (The file does not exist; use --env to point to it.)"}`);
    return 1;
  }
  const mfaKey = settings.MFA_ENCRYPTION_KEY;
  if (!settings.DATABASE_URL || !mfaKey || mfaKey.length < 32) {
    say("The settings file is incomplete (DATABASE_URL or MFA_ENCRYPTION_KEY missing).");
    return 1;
  }

  const db = clientFromUrl(settings.DATABASE_URL);
  try {
    await db.connect();
  } catch (e) {
    say(`Cannot connect to the database: ${friendlyDbError(e)}`);
    return 1;
  }
  try {
    const u = await db.query(
      `SELECT u.id, u.full_name, u.status, EXISTS (SELECT 1 FROM role_assignments r WHERE r.user_id = u.id AND r.role = 'admin') AS is_admin
       FROM users u WHERE u.email = $1`,
      [email],
    );
    const user = u.rows[0] as { id: string; full_name: string; status: string; is_admin: boolean } | undefined;
    if (!user) {
      say(`No account with the email ${email}.`);
      return 1;
    }
    if (!user.is_admin) {
      say(`${email} is not a Super Admin. This tool only resets administrator accounts.`);
      return 1;
    }
    say(`Account: ${user.full_name} <${email}> (${user.status})`);
    say("This issues a NEW authenticator key. The old authenticator entry will stop working. The password is unchanged.");
    if (!argv.includes("--yes") && (await ask('Type YES to continue: ')).trim() !== "YES") {
      say("Cancelled. Nothing was changed.");
      return 1;
    }

    const secret = new Uint8Array(randomBytes(20));
    const uri = otpauthUri(secret, email);
    // Save the key to disk before touching the database, so it cannot be lost.
    const outFile = path.join(path.dirname(envFile), "admin-authenticator-setup.txt");
    writeFileSync(outFile, `Authenticator setup for ${email}\r\nAdd this account in an authenticator app (enter the key manually, or scan the QR shown by the tool).\r\nKey: ${base32(secret)}\r\nURI: ${uri}\r\n\r\nDelete this file once the authenticator is working.\r\n`, { mode: 0o600 });

    await db.query("BEGIN");
    await db.query(
      `INSERT INTO user_mfa (user_id, totp_secret_encrypted, recovery_code_hashes, enabled_at) VALUES ($1, $2, '{}', now())
       ON CONFLICT (user_id) DO UPDATE SET totp_secret_encrypted = EXCLUDED.totp_secret_encrypted, recovery_code_hashes = '{}', enabled_at = now()`,
      [user.id, encryptSecret(secret, mfaKey)],
    );
    await db.query("UPDATE user_credentials SET failed_attempts = 0, locked_until = NULL WHERE user_id = $1", [user.id]);
    await db.query("COMMIT");

    try {
      const logDir = path.join(path.dirname(path.dirname(envFile)), "logs");
      mkdirSync(logDir, { recursive: true });
      appendFileSync(path.join(logDir, "admin-actions.log"), `${new Date().toISOString()} reset-admin-mfa ${email} by ${process.env.USERNAME ?? "unknown"}\r\n`);
    } catch {
      /* the log is best-effort */
    }

    say();
    say(await QRCode.toString(uri, { type: "terminal", small: true }));
    say("Scan the QR code above with an authenticator app, or add an account manually with this key:");
    say();
    say(`    ${base32(secret)}`);
    say();
    say(`A copy was saved to ${outFile}. Delete it once the authenticator works.`);
    say("Sign in at your ColossusIQ address with the password and the new 6-digit code.");
    return 0;
  } catch (e) {
    await db.query("ROLLBACK").catch(() => undefined);
    say(`Reset failed: ${(e as Error).message}`);
    return 1;
  } finally {
    await db.end().catch(() => undefined);
  }
}

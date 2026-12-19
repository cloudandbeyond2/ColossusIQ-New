/*
 * Builds the on-premise setup package:
 *
 *   dist/ColossusIQ-Setup/
 *     ColossusIQ-Setup.exe     the wizard (a single Node executable; the customer double-clicks this)
 *     payload/                 app (production build) + bundled Node runtime + database migrations
 *     README.txt
 *
 *   node build.mjs                    full build (rebuilds the app)
 *   node build.mjs --skip-app-build   reuse the existing frontend/.next-build
 *   node build.mjs --wizard-only      only bundle the wizard script (dev)
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build } from "esbuild";

const here = path.dirname(fileURLToPath(import.meta.url));
const frontend = path.resolve(here, "..", "frontend");
const dist = path.join(here, "dist");
const pkgDir = path.join(dist, "ColossusIQ-Setup");
const args = new Set(process.argv.slice(2));
const sh = (cmd, a, opts = {}) => {
  const r = spawnSync(cmd, a, { stdio: "inherit", ...opts });
  if (r.status !== 0) throw new Error(`${cmd} ${a.join(" ")} failed (${r.status})`);
};

function buildApp() {
  const envLocal = path.join(frontend, ".env.local");
  const tsconfig = path.join(frontend, "tsconfig.json");
  const savedTs = readFileSync(tsconfig, "utf8");
  const aside = path.join(frontend, ".env.local.build-aside");
  // The customer's build must not bake in this developer machine's settings.
  if (existsSync(envLocal)) renameSync(envLocal, aside);
  try {
    rmSync(path.join(frontend, ".next-build"), { recursive: true, force: true });
    sh("npx", ["next", "build", "--webpack"], { shell: process.platform === "win32", cwd: frontend, env: { ...process.env, CIQ_STANDALONE: "1", NEXT_PUBLIC_API_MODE: "mock", NODE_ENV: "production" } });
  } finally {
    if (existsSync(aside)) renameSync(aside, envLocal);
    writeFileSync(tsconfig, savedTs); // next build rewrites tsconfig.json
  }
}

function stagePayload() {
  const payload = path.join(pkgDir, "payload");
  const app = path.join(payload, "app");
  const standalone = path.join(frontend, ".next-build", "standalone");
  if (!existsSync(path.join(standalone, "server.js"))) throw new Error("No standalone build found. Run without --skip-app-build.");
  rmSync(pkgDir, { recursive: true, force: true });
  mkdirSync(app, { recursive: true });
  cpSync(standalone, app, { recursive: true });
  cpSync(path.join(frontend, ".next-build", "static"), path.join(app, ".next-build", "static"), { recursive: true });
  cpSync(path.join(frontend, "public"), path.join(app, "public"), { recursive: true });
  // Tracing leftovers: readable source that the compiled server does not need.
  rmSync(path.join(app, "src"), { recursive: true, force: true });
  for (const f of readdirSync(app)) if (f.startsWith(".env")) rmSync(path.join(app, f), { force: true });
  cpSync(process.execPath, path.join(payload, "runtime", "node.exe"));
  cpSync(path.join(frontend, "prisma", "migrations"), path.join(payload, "db", "migrations"), { recursive: true });
  cpSync(path.join(frontend, "db", "seed", "0001_seed.sql"), path.join(payload, "db", "seed-0001.sql"));
  for (const f of ["launcher.cjs", "hash-password.cjs"]) cpSync(path.join(here, "payload-src", f), path.join(payload, f));
}

async function bundleWizard() {
  const out = path.join(dist, "wizard");
  mkdirSync(out, { recursive: true });
  await build({
    entryPoints: [path.join(here, "src", "main.ts")],
    outfile: path.join(out, "wizard.cjs"),
    bundle: true,
    platform: "node",
    target: "node20",
    format: "cjs",
    loader: { ".html": "text" },
    external: ["pg-native"],
    minify: true,
    legalComments: "none",
    logLevel: "info",
  });
  return out;
}

function makeExe(wizardDir) {
  const blob = path.join(wizardDir, "sea-prep.blob");
  const cfg = path.join(wizardDir, "sea-config.json");
  writeFileSync(cfg, JSON.stringify({ main: path.join(wizardDir, "wizard.cjs"), output: blob, disableExperimentalSEAWarning: true }));
  sh(process.execPath, ["--experimental-sea-config", cfg]);
  const exe = path.join(pkgDir, "ColossusIQ-Setup.exe");
  mkdirSync(pkgDir, { recursive: true });
  cpSync(process.execPath, exe);
  const postject = path.join(here, "node_modules", "postject", "dist", "cli.js");
  sh(process.execPath, [postject, exe, "NODE_SEA_BLOB", blob, "--sentinel-fuse", "NODE_SEA_FUSE_fce680ab2cc467b6e072b8b5df1996b2"]);
}

if (args.has("--wizard-only")) {
  await bundleWizard();
} else {
  if (!args.has("--skip-app-build")) buildApp();
  stagePayload();
  const wizardDir = await bundleWizard();
  makeExe(wizardDir);
  writeFileSync(
    path.join(pkgDir, "README.txt"),
    `ColossusIQ - on-premise installation\r\n\r\n1. Copy this whole folder to the college server (keep ColossusIQ-Setup.exe and the payload folder together).\r\n2. Right-click ColossusIQ-Setup.exe and choose "Run as administrator".\r\n3. Follow the wizard: college details, server and database, licence.\r\n\r\nYou need: Windows Server 2016 or newer, PostgreSQL 15+ (on this server or in the cloud), and an activation key from your ColossusIQ provider.\r\n`,
  );
  console.log(`\nPackage ready: ${pkgDir}`);
}

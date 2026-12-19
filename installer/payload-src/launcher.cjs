/* ColossusIQ service launcher: loads the machine's settings, then starts the production server. */
const path = require("node:path");
const fs = require("node:fs");
const envFile = process.argv[2] || path.join(process.env.ProgramData || "C:\\ProgramData", "ColossusIQ", "config", "app.env");
if (!fs.existsSync(envFile)) {
  console.error(`[ColossusIQ] Settings file not found: ${envFile}`);
  process.exit(1);
}
process.loadEnvFile(envFile);
process.chdir(path.join(__dirname, "app"));
require(path.join(__dirname, "app", "server.js"));

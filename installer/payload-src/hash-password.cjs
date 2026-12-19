/* Hashes a password (read from stdin) with the app's own argon2id settings. Run with the bundled node.exe from the installed app folder. */
const path = require("node:path");
const { hash } = require(require.resolve("@node-rs/argon2", { paths: [path.join(__dirname, "app")] }));
let data = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (d) => (data += d));
process.stdin.on("end", async () => {
  process.stdout.write(await hash(data, { memoryCost: 19456, timeCost: 2, parallelism: 1 }));
});

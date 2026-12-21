import fs from "node:fs";
import path from "node:path";
import { randomUUID } from "node:crypto";

// Deployment paths are configurable. Callers choose a known artifact, never a relative path.
const files = ["license.key", "clock.json", "private.pem", "ledger.jsonl"] as const;
type Artifact = typeof files[number];

export function licenseFiles(directory: string, disk: typeof fs = fs) {
  const root = path.resolve(directory);
  function resolve(name: Artifact) {
    if (!files.includes(name)) throw new Error("Unknown license file");
    const file = path.join(root, name);
    const info = disk.lstatSync(file, { throwIfNoEntry: false });
    if (info && !info.isFile()) throw new Error("Expected a regular license file");
    return file;
  }

  return {
    exists: (name: Artifact) => disk.existsSync(resolve(name)),
    read: (name: Artifact) => disk.readFileSync(resolve(name), "utf8"),
    appendIssue(line: string) {
      disk.appendFileSync(resolve("ledger.jsonl"), line, { mode: 0o600 });
    },
    savePrivateKey(pem: string | Buffer, force: boolean) {
      disk.mkdirSync(root, { recursive: true, mode: 0o700 });
      const file = resolve("private.pem");
      disk.writeFileSync(file, pem, { mode: 0o600, flag: force ? "w" : "wx" });
      if (process.platform !== "win32") disk.chmodSync(file, 0o600);
    },
    async write(name: "license.key" | "clock.json", data: string) {
      await disk.promises.mkdir(root, { recursive: true, mode: 0o700 });
      const file = resolve(name);
      const temporary = path.join(root, randomUUID() + ".tmp");
      await disk.promises.writeFile(temporary, data, { encoding: "utf8", mode: 0o600, flag: "wx" });
      try {
        await disk.promises.rename(temporary, file);
      } catch (error) {
        await disk.promises.unlink(temporary).catch(() => undefined);
        throw error;
      }
    },
    readAsync: (name: "license.key" | "clock.json") => disk.promises.readFile(resolve(name), "utf8"),
  };
}

/* Run on the college server: prints the request code to send to the developer. (The app's /activate page shows the same code.) */
import { encodeRequestCode } from "../src/lib/license/format";
import { machineComponents } from "../src/lib/license/fingerprint";

machineComponents().then((fp) => {
  if (fp.filter(Boolean).length < 2) console.error("\nWARNING: fewer than 2 hardware components could be read. Run this as Administrator on the real server.\n");
  console.log(`\n${encodeRequestCode({ v: 1, fp, t: Date.now() })}\n`);
});

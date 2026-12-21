import "server-only";
import { ALL_COLLEGES } from "@/config/tenancy";
import { getStore, withRequestContext } from "@/lib/data";
import { randomToken, verifySession } from "./session";

// Separate from editable security policy so saving settings cannot revive old cookies.
const SESSION_SCOPE = "auth-session-generation";

export async function collegeGeneration(college: string): Promise<string | undefined> {
  if (college === ALL_COLLEGES) return undefined;
  return withRequestContext({ scope: college, readOnly: true }, async () => {
    const setting = await getStore().settings.get(college, SESSION_SCOPE);
    if (!setting) return undefined;
    if (typeof setting.generation !== "string") throw new Error("Invalid college session state");
    return setting.generation;
  });
}

export async function activeSession(token: string | undefined) {
  const session = await verifySession(token);
  // University admins can switch into a college without becoming college accounts.
  if (!session || session.role === "admin" || session.college === ALL_COLLEGES) return session;
  return session.generation === await collegeGeneration(session.college) ? session : null;
}

export async function revokeCollegeSessions(college: string) {
  if (college === ALL_COLLEGES) throw new Error("Select a college first");
  await getStore().settings.save(college, SESSION_SCOPE, { generation: randomToken() });
}

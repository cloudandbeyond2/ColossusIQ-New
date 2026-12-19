import { createCipheriv, createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import type { Client } from "pg";
import type { CollegeInfo } from "./types";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export function base32(bytes: Uint8Array): string {
  let bits = 0, value = 0, out = "";
  for (const b of bytes) {
    value = (value << 8) | b;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

/** Same format as the app's src/lib/auth/totp.ts: iv(12) ‖ tag(16) ‖ AES-256-GCM ciphertext, key = sha256(MFA_ENCRYPTION_KEY). */
export function encryptSecret(secret: Uint8Array, mfaKey: string): Buffer {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", createHash("sha256").update(mfaKey).digest(), iv);
  const body = Buffer.concat([c.update(secret), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]);
}

export const otpauthUri = (secret: Uint8Array, account: string) =>
  `otpauth://totp/${encodeURIComponent(`ColossusIQ:${account}`)}?secret=${base32(secret)}&issuer=ColossusIQ&algorithm=SHA1&digits=6&period=30`;

const STREAM: Record<string, string> = {
  Engineering: "engineering",
  "Arts & Science": "artsScience",
  Management: "management",
  Polytechnic: "polytechnic",
  "Medical College & Hospital": "medical",
  "Dental College": "medical",
  "Nursing & Allied Health Sciences": "medical",
};
const TAGLINE: Record<string, string> = { medical: "Healing hands, thinking minds.", artsScience: "Where ideas find their voice.", management: "Leaders for a changing economy.", engineering: "Engineering the future, responsibly.", polytechnic: "Skills that build careers." };
const HERO: Record<string, string> = { medical: "/campus/hospital.svg", artsScience: "/campus/library.svg" };
const MODULE_GROUPS = ["Career", "Communication & Skills", "Project & Innovation", "Campus Life", "Placement", "Incubation", "Admissions", "Recruiter"];

/** Reference data (streams, departments, programmes, terms, designations): the part of the demo seed that is not demo people. */
export function referenceDataSql(seedFile: string): string {
  const text = readFileSync(seedFile, "utf8");
  const from = text.indexOf("-- ── Streams and lookups");
  const to = text.indexOf("-- ── Colleges");
  if (from < 0 || to < from) throw new Error("The reference-data block was not found in the seed file.");
  return text.slice(from, to);
}

export const slugify = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40) || "college";

export interface BootstrapInput {
  college: CollegeInfo;
  adminName: string;
  adminEmail: string;
  passwordHash: string;
  mfaKey: string;
  seedFile: string;
  /** Authenticator secret, generated (and already saved to disk) by the caller BEFORE the database commit, so it can never be lost. */
  totpSecret: Uint8Array;
}
export interface BootstrapResult {
  skipped: boolean;
  universitySlug: string;
  collegePublicId?: string;
  totpSecretBase32?: string;
  totpUri?: string;
}

/** Creates the university, the college, its modules and website, and the Super Admin (with an authenticator secret). One transaction. */
export async function bootstrapCollege(c: Client, b: BootstrapInput, log: (m: string) => void): Promise<BootstrapResult> {
  const slug = slugify(b.college.shortName || b.college.name);
  const have = await c.query("select (select count(*) from colleges) as n");
  if (Number(have.rows[0]?.n) > 0) {
    log("Existing college data found. It was left untouched.");
    return { skipped: true, universitySlug: (await c.query("select slug from universities limit 1")).rows[0]?.slug ?? slug };
  }
  const col = b.college;
  const stream = STREAM[col.type] ?? "engineering";
  await c.query("BEGIN");
  try {
    await c.query("SET LOCAL client_encoding = 'UTF8'");
    await c.query(referenceDataSql(b.seedFile));
    const uni = await c.query("INSERT INTO universities (slug, name, short_name) VALUES ($1, $2, $3) RETURNING id", [slug, col.universityName || col.name, col.shortName]);
    const universityId = uni.rows[0].id as string;
    await c.query("SELECT setval('seq_college_public', 1000)");
    const ins = await c.query(
      `INSERT INTO colleges (university_id, name, code, type, city, established, student_capacity, principal, email, phone, plan, status, admissions_open)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'University Enterprise','Active',true) RETURNING id, public_id`,
      [universityId, col.name, col.code, col.type, col.city, col.established, col.studentCapacity, col.principal, col.email, col.phone],
    );
    const collegeId = ins.rows[0].id as string;
    const publicId = ins.rows[0].public_id as string;
    await c.query("INSERT INTO college_modules (college_id, module) SELECT $1, m::module_group FROM unnest($2::text[]) AS m", [collegeId, MODULE_GROUPS]);
    await c.query(
      `INSERT INTO college_websites (college_id, tagline, hero_builtin, announcement, about, principal_message, highlights, address, phone, email, office_hours)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        collegeId,
        TAGLINE[stream] ?? TAGLINE.engineering,
        HERO[stream] ?? "/campus/campus.svg",
        "Admissions are open.",
        `${col.name} is located in ${col.city}, ${col.state}.`,
        `Welcome to ${col.name}. ${col.principal}, Principal.`,
        "Experienced faculty\nActive placement cell\nModern learning platform",
        [col.address, col.city, col.state].filter(Boolean).join(", "),
        col.phone,
        col.email,
        "Mon–Sat, 9:00 am – 5:00 pm",
      ],
    );
    await c.query(
      `INSERT INTO college_departments (college_id, department_id, head_name, established, email)
       SELECT c.id, d.id, NULL, c.established, NULL
       FROM colleges c JOIN college_types ct ON ct.name = c.type
       JOIN departments d ON d.stream_key = ct.stream_key AND d.name NOT LIKE '%Administration'
       WHERE c.id = $1 ON CONFLICT (college_id, department_id) DO NOTHING`,
      [collegeId],
    );
    const user = await c.query("INSERT INTO users (university_id, email, full_name, status, mfa_required) VALUES ($1,$2,$3,'Active',true) RETURNING id", [universityId, b.adminEmail, b.adminName]);
    const userId = user.rows[0].id as string;
    await c.query("INSERT INTO role_assignments (user_id, role) VALUES ($1,'admin')", [userId]);
    await c.query("INSERT INTO user_credentials (user_id, password_hash) VALUES ($1,$2)", [userId, b.passwordHash]);
    const secret = b.totpSecret;
    await c.query("INSERT INTO user_mfa (user_id, totp_secret_encrypted) VALUES ($1,$2)", [userId, encryptSecret(secret, b.mfaKey)]);
    await c.query("COMMIT");
    log(`College ${publicId} and administrator ${b.adminEmail} created.`);
    return { skipped: false, universitySlug: slug, collegePublicId: publicId, totpSecretBase32: base32(secret), totpUri: otpauthUri(secret, b.adminEmail) };
  } catch (e) {
    await c.query("ROLLBACK").catch(() => undefined);
    throw new Error(`Could not create the college: ${(e as Error).message}`);
  }
}

import { COLLEGE_TYPES, type AdminInfo, type CollegeInfo, type DbInfo, type InstallRequest, type ServerInfo } from "./types";

type Errors = Record<string, string>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

/** The database only accepts 10-digit Indian mobile numbers (starting 6-9). Accept common ways of writing one. */
export function normalizePhone(p: unknown): string {
  let d = str(p).replace(/\D/g, "");
  if (d.length === 12 && d.startsWith("91")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  return d;
}

export function validateCollege(c: Partial<CollegeInfo>): Errors {
  const e: Errors = {};
  if (str(c.name).length < 3 || str(c.name).length > 100) e.name = "3 to 100 characters.";
  if (str(c.shortName).length < 2 || str(c.shortName).length > 12) e.shortName = "2 to 12 characters, e.g. AIT.";
  if (!/^\d{4}$/.test(str(c.code))) e.code = "A 4-digit college code.";
  if (!(COLLEGE_TYPES as readonly string[]).includes(str(c.type))) e.type = "Choose the college type.";
  if (str(c.city).length < 2 || str(c.city).length > 60) e.city = "Enter the city (2 to 60 characters).";
  if (str(c.state).length < 2) e.state = "Enter the state.";
  if (str(c.principal).length < 2 || str(c.principal).length > 80) e.principal = "Enter the principal's name (2 to 80 characters).";
  if (!EMAIL.test(str(c.email)) || str(c.email).length > 120) e.email = "Enter a valid official email.";
  if (!/^[6-9]\d{9}$/.test(normalizePhone(c.phone))) e.phone = "Enter a 10-digit mobile number (starting 6 to 9).";
  const cap = Number(c.studentCapacity);
  if (!Number.isInteger(cap) || cap < 60 || cap > 50000) e.studentCapacity = "Between 60 and 50,000.";
  if (c.established != null && c.established !== ("" as unknown)) {
    const y = Number(c.established);
    if (!Number.isInteger(y) || y < 1850 || y > 2030) e.established = "Enter a valid year.";
  }
  return e;
}

export function validateServer(s: Partial<ServerInfo>): Errors {
  const e: Errors = {};
  if (!/^[A-Za-z]:\\/.test(str(s.installDir))) e.installDir = "Use a full Windows path such as C:\\Program Files\\ColossusIQ.";
  if (!/^[A-Za-z]:\\/.test(str(s.dataDir))) e.dataDir = "Use a full Windows path such as C:\\ProgramData\\ColossusIQ.";
  const port = Number(s.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) e.port = "Port 1 to 65535.";
  try {
    const u = new URL(str(s.publicUrl));
    if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error();
  } catch {
    e.publicUrl = "Enter the address people will use, e.g. http://192.168.1.20:3000";
  }
  return e;
}

export function validateDb(d: Partial<DbInfo>): Errors {
  const e: Errors = {};
  if (!str(d.host) || /[\s/\\@]/.test(str(d.host))) e.host = "Enter the server host name or IP address.";
  const port = Number(d.port);
  if (!Number.isInteger(port) || port < 1 || port > 65535) e.port = "Port 1 to 65535.";
  if (!/^[A-Za-z_][A-Za-z0-9_\-]{0,62}$/.test(str(d.database))) e.database = "Letters, digits, - and _ only.";
  if (!str(d.user)) e.user = "Enter the database user.";
  if (!d.password) e.password = "Enter the database password.";
  if (!["disable", "require", "verify-full"].includes(String(d.ssl))) e.ssl = "Choose an SSL mode.";
  return e;
}

export function validateAdmin(a: Partial<AdminInfo>): Errors {
  const e: Errors = {};
  if (str(a.fullName).length < 2 || str(a.fullName).length > 80) e.fullName = "Enter the administrator's name (2 to 80 characters).";
  if (!EMAIL.test(str(a.email)) || str(a.email).length > 120) e.email = "Enter a valid email; it is the sign-in name.";
  const p = a.password ?? "";
  if (p.length < 12) e.password = "At least 12 characters.";
  else if (!/[a-z]/.test(p) || !/[A-Z]/.test(p) || !/\d/.test(p)) e.password = "Use upper-case, lower-case and a digit.";
  return e;
}

export function validateAll(r: Partial<InstallRequest>): Errors {
  const prefix = (p: string, e: Errors) => Object.fromEntries(Object.entries(e).map(([k, v]) => [`${p}.${k}`, v]));
  return {
    ...prefix("college", validateCollege(r.college ?? {})),
    ...prefix("server", validateServer(r.server ?? {})),
    ...prefix("db", validateDb(r.db ?? {})),
    ...prefix("admin", validateAdmin(r.admin ?? {})),
    ...(str(r.licenseKey).length < 20 ? { licenseKey: "Enter the activation key." } : {}),
  };
}

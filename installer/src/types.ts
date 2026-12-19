export const COLLEGE_TYPES = [
  "Engineering",
  "Arts & Science",
  "Management",
  "Polytechnic",
  "Medical College & Hospital",
  "Dental College",
  "Nursing & Allied Health Sciences",
] as const;

export interface CollegeInfo {
  name: string;
  shortName: string;
  /** 4-digit college code (university / AICTE code). */
  code: string;
  type: string;
  universityName: string;
  city: string;
  state: string;
  address: string;
  established: number | null;
  studentCapacity: number;
  principal: string;
  email: string;
  phone: string;
}

export interface ServerInfo {
  installDir: string;
  dataDir: string;
  port: number;
  /** Address people will type, e.g. https://iq.college.edu or http://192.168.1.20:3000 */
  publicUrl: string;
  openFirewall: boolean;
  autoStart: boolean;
}

export interface DbInfo {
  /** "local" = PostgreSQL on this server; "remote" = cloud / another server. Same fields; only the defaults differ. */
  mode: "local" | "remote";
  host: string;
  port: number;
  database: string;
  user: string;
  password: string;
  ssl: "disable" | "require" | "verify-full";
  createDatabase: boolean;
}

export interface AdminInfo {
  fullName: string;
  email: string;
  password: string;
}

export interface InstallRequest {
  college: CollegeInfo;
  server: ServerInfo;
  db: DbInfo;
  admin: AdminInfo;
  licenseKey: string;
}

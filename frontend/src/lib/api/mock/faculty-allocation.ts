import "server-only";
import fs from "node:fs";
import path from "node:path";
import type { Stream } from "@/config/streams";
import type { SessionPayload } from "@/lib/auth/session";
import { collegeStream } from "./records";
import { dataBackend } from "@/lib/data";
import { db } from "@/lib/data/postgres/db";
import { studentStateStore } from "./student-state-store";

export interface AllocatedClassSection {
  id: string;
  courseCode: string;
  courseTitle: string;
  shortName: string;
  section: string;
  studentsCount: number;
  attendancePercent: number;
  averageScore: number;
  nextClass: string;
  room: string;
  hoursPerWeek: number;
  units: Array<{
    id: string;
    unit: string;
    title: string;
    classMastery: number;
    submittedCount?: number;
  }>;
}

export interface ClassTimetableSlot {
  id: string;
  day: "Monday" | "Tuesday" | "Wednesday" | "Thursday" | "Friday" | "Saturday";
  period: number;
  time: string;
  courseCode: string;
  courseTitle: string;
  shortName: string;
  section: string;
  sectionId: string;
  room: string;
  isLab?: boolean;
  topic?: string;
}

export interface StudentRosterItem {
  id: string;
  name: string;
  rollNo: string;
  section: string;
  attendancePercent: number;
  classesAttended: number;
  totalClasses: number;
  averageScore: number;
  status: "Present" | "Absent" | "Late" | "OD";
  riskSignal: "Normal" | "Attendance Warning" | "Low Mastery" | "Top Performer";
  email?: string;
  phone?: string;
}

export interface AttendanceSessionRecord {
  id: string;
  sectionId: string;
  courseCode: string;
  courseTitle: string;
  section: string;
  date: string;
  timeSlot: string;
  period: number;
  topicTaught: string;
  totalStudents: number;
  presentCount: number;
  absentCount: number;
  lateCount: number;
  odCount: number;
  attendancePercent: number;
  absentRolls: string[];
  records: Array<{
    studentId: string;
    rollNo: string;
    name: string;
    status: "Present" | "Absent" | "Late" | "OD";
    remark?: string;
  }>;
  createdAt: string;
}

export interface FacultyAllocationProfile {
  facultyId: string;
  name: string;
  designation: string;
  department: string;
  departmentCode: string;
  stream: Stream;
  totalTeachingLoad: number;
  totalStudents: number;
  averageAttendance: number;
  assignedSections: AllocatedClassSection[];
  timetable?: ClassTimetableSlot[];
  recentAttendance?: AttendanceSessionRecord[];
}

const STREAM_FACULTY_ALLOCATIONS: Record<
  Stream,
  {
    facultyName: string;
    designation: string;
    department: string;
    departmentCode: string;
    sections: AllocatedClassSection[];
  }
> = {
  engineering: {
    facultyName: "Dr. Meena Raghavan",
    designation: "Associate Professor",
    department: "Computer Science & Engineering",
    departmentCode: "CSE",
    sections: [
      {
        id: "sec-cse-a-dbms",
        courseCode: "CS3492",
        courseTitle: "Database Management Systems",
        shortName: "DBMS",
        section: "CSE-A · Sem 5",
        studentsCount: 64,
        attendancePercent: 88,
        averageScore: 68,
        nextClass: "Today 09:00",
        room: "LH-204",
        hoursPerWeek: 4,
        units: [
          { id: "cs3492-u1", unit: "Unit 1", title: "ER Model & Relational Algebra", classMastery: 78 },
          { id: "cs3492-u2", unit: "Unit 2", title: "SQL Queries & Joins", classMastery: 82 },
          { id: "cs3492-u3", unit: "Unit 3", title: "Normalization & Functional Dependencies", classMastery: 46 },
          { id: "cs3492-u4", unit: "Unit 4", title: "Transaction Processing & ACID", classMastery: 58 },
          { id: "cs3492-u5", unit: "Unit 5", title: "NoSQL & Distributed Databases", classMastery: 36 },
        ],
      },
      {
        id: "sec-cse-b-dbms",
        courseCode: "CS3492",
        courseTitle: "Database Management Systems",
        shortName: "DBMS",
        section: "CSE-B · Sem 5",
        studentsCount: 62,
        attendancePercent: 84,
        averageScore: 64,
        nextClass: "Today 14:00",
        room: "LH-206",
        hoursPerWeek: 4,
        units: [
          { id: "cs3492-u1", unit: "Unit 1", title: "ER Model & Relational Algebra", classMastery: 74 },
          { id: "cs3492-u2", unit: "Unit 2", title: "SQL Queries & Joins", classMastery: 78 },
          { id: "cs3492-u3", unit: "Unit 3", title: "Normalization & Functional Dependencies", classMastery: 42 },
          { id: "cs3492-u4", unit: "Unit 4", title: "Transaction Processing & ACID", classMastery: 54 },
          { id: "cs3492-u5", unit: "Unit 5", title: "NoSQL & Distributed Databases", classMastery: 32 },
        ],
      },
      {
        id: "sec-aids-dbms-lab",
        courseCode: "CS3492L",
        courseTitle: "DBMS Laboratory & SQL Studio",
        shortName: "DBMS Lab",
        section: "AI&DS · Sem 5",
        studentsCount: 58,
        attendancePercent: 91,
        averageScore: 74,
        nextClass: "Tomorrow 10:00",
        room: "Computing Lab 3",
        hoursPerWeek: 3,
        units: [
          { id: "cs3492l-u1", unit: "Unit 1", title: "DDL & DML Implementation", classMastery: 88 },
          { id: "cs3492l-u2", unit: "Unit 2", title: "Nested Queries & Views", classMastery: 80 },
          { id: "cs3492l-u3", unit: "Unit 3", title: "PL/SQL Procedures & Triggers", classMastery: 62 },
        ],
      },
      {
        id: "sec-cse-a-adv-db",
        courseCode: "CS3551",
        courseTitle: "Advanced Database Architectures",
        shortName: "Adv. Databases",
        section: "CSE-A · Sem 7",
        studentsCount: 60,
        attendancePercent: 79,
        averageScore: 71,
        nextClass: "Thu 11:00",
        room: "LH-301",
        hoursPerWeek: 3,
        units: [
          { id: "cs3551-u1", unit: "Unit 1", title: "Distributed Query Processing", classMastery: 76 },
          { id: "cs3551-u2", unit: "Unit 2", title: "Columnar & Graph Databases", classMastery: 70 },
          { id: "cs3551-u3", unit: "Unit 3", title: "CAP Theorem & Partitioning", classMastery: 65 },
        ],
      },
    ],
  },
  medical: {
    facultyName: "Dr. K. Vasanth, MD",
    designation: "Professor & HOD",
    department: "Pathology",
    departmentCode: "MED",
    sections: [
      {
        id: "sec-mbbs-p2-a-path",
        courseCode: "PA201",
        courseTitle: "General & Systemic Pathology",
        shortName: "Pathology",
        section: "MBBS Phase II · Batch A",
        studentsCount: 75,
        attendancePercent: 92,
        averageScore: 72,
        nextClass: "Today 08:30",
        room: "Pathology Lecture Hall",
        hoursPerWeek: 5,
        units: [
          { id: "pa201-u1", unit: "Unit 1", title: "Cell Injury & Adaptation", classMastery: 82 },
          { id: "pa201-u2", unit: "Unit 2", title: "Inflammation & Healing", classMastery: 76 },
          { id: "pa201-u3", unit: "Unit 3", title: "Neoplasia (PA 7.1–7.5)", classMastery: 48 },
          { id: "pa201-u4", unit: "Unit 4", title: "Cardiovascular Pathology", classMastery: 62 },
        ],
      },
      {
        id: "sec-mbbs-p2-b-path",
        courseCode: "PA201",
        courseTitle: "General & Systemic Pathology",
        shortName: "Pathology",
        section: "MBBS Phase II · Batch B",
        studentsCount: 75,
        attendancePercent: 89,
        averageScore: 70,
        nextClass: "Today 11:00",
        room: "Pathology Lecture Hall",
        hoursPerWeek: 5,
        units: [
          { id: "pa201-u1", unit: "Unit 1", title: "Cell Injury & Adaptation", classMastery: 78 },
          { id: "pa201-u2", unit: "Unit 2", title: "Inflammation & Healing", classMastery: 72 },
          { id: "pa201-u3", unit: "Unit 3", title: "Neoplasia (PA 7.1–7.5)", classMastery: 44 },
          { id: "pa201-u4", unit: "Unit 4", title: "Cardiovascular Pathology", classMastery: 58 },
        ],
      },
      {
        id: "sec-mbbs-path-histo-lab",
        courseCode: "PA201L",
        courseTitle: "Histopathology & Haematology Practical",
        shortName: "Histo Lab",
        section: "Skills Lab · Unit 1",
        studentsCount: 40,
        attendancePercent: 95,
        averageScore: 78,
        nextClass: "Tomorrow 14:00",
        room: "Central Skills Lab",
        hoursPerWeek: 4,
        units: [
          { id: "pa201l-u1", unit: "Unit 1", title: "Slide Examination & Gram Stain", classMastery: 86 },
          { id: "pa201l-u2", unit: "Unit 2", title: "Peripheral Blood Smear", classMastery: 75 },
        ],
      },
    ],
  },
  artsScience: {
    facultyName: "Dr. V. Murugan",
    designation: "Associate Professor",
    department: "Commerce & Accountancy",
    departmentCode: "COM",
    sections: [
      {
        id: "sec-bcom-a-fa",
        courseCode: "UCO301",
        courseTitle: "Financial Accounting",
        shortName: "Financial Accounts",
        section: "B.Com-A · Sem 5",
        studentsCount: 60,
        attendancePercent: 91,
        averageScore: 74,
        nextClass: "Today 09:30",
        room: "Commerce Hall 1",
        hoursPerWeek: 5,
        units: [
          { id: "uco301-u1", unit: "Unit 1", title: "Final Accounts Preparation", classMastery: 84 },
          { id: "uco301-u2", unit: "Unit 2", title: "Depreciation (WDV & SLM)", classMastery: 48 },
          { id: "uco301-u3", unit: "Unit 3", title: "Branch & Departmental Accounts", classMastery: 65 },
        ],
      },
      {
        id: "sec-bcom-b-fa",
        courseCode: "UCO301",
        courseTitle: "Financial Accounting",
        shortName: "Financial Accounts",
        section: "B.Com-B · Sem 5",
        studentsCount: 58,
        attendancePercent: 87,
        averageScore: 69,
        nextClass: "Today 11:30",
        room: "Commerce Hall 2",
        hoursPerWeek: 5,
        units: [
          { id: "uco301-u1", unit: "Unit 1", title: "Final Accounts Preparation", classMastery: 80 },
          { id: "uco301-u2", unit: "Unit 2", title: "Depreciation (WDV & SLM)", classMastery: 42 },
          { id: "uco301-u3", unit: "Unit 3", title: "Branch & Departmental Accounts", classMastery: 60 },
        ],
      },
      {
        id: "sec-bcom-a-ca",
        courseCode: "UCO303",
        courseTitle: "Corporate Accounting & Auditing",
        shortName: "Corporate Accounts",
        section: "B.Com-A · Sem 3",
        studentsCount: 62,
        attendancePercent: 89,
        averageScore: 71,
        nextClass: "Tomorrow 10:00",
        room: "Commerce Hall 1",
        hoursPerWeek: 4,
        units: [
          { id: "uco303-u1", unit: "Unit 1", title: "Issue of Shares & Debentures", classMastery: 78 },
          { id: "uco303-u2", unit: "Unit 2", title: "Redemption of Preference Shares", classMastery: 70 },
        ],
      },
    ],
  },
  management: {
    facultyName: "Prof. Rajesh Kumar",
    designation: "Assistant Professor",
    department: "Management Studies",
    departmentCode: "BBA",
    sections: [
      {
        id: "sec-bba-a-mkt",
        courseCode: "BA301",
        courseTitle: "Marketing Management",
        shortName: "Marketing",
        section: "BBA-A · Sem 5",
        studentsCount: 55,
        attendancePercent: 88,
        averageScore: 76,
        nextClass: "Today 10:00",
        room: "Management Hall 101",
        hoursPerWeek: 4,
        units: [
          { id: "ba301-u1", unit: "Unit 1", title: "STP & Market Segmentation", classMastery: 82 },
          { id: "ba301-u2", unit: "Unit 2", title: "Product Life Cycle & Pricing", classMastery: 75 },
        ],
      },
      {
        id: "sec-bba-b-mkt",
        courseCode: "BA301",
        courseTitle: "Marketing Management",
        shortName: "Marketing",
        section: "BBA-B · Sem 5",
        studentsCount: 52,
        attendancePercent: 85,
        averageScore: 72,
        nextClass: "Today 14:00",
        room: "Management Hall 102",
        hoursPerWeek: 4,
        units: [
          { id: "ba301-u1", unit: "Unit 1", title: "STP & Market Segmentation", classMastery: 78 },
          { id: "ba301-u2", unit: "Unit 2", title: "Product Life Cycle & Pricing", classMastery: 70 },
        ],
      },
    ],
  },
  polytechnic: {
    facultyName: "Prof. T. Selvam",
    designation: "Lecturer",
    department: "Computer Engineering",
    departmentCode: "DCE",
    sections: [
      {
        id: "sec-dce-a-arch",
        courseCode: "CE301",
        courseTitle: "Computer Architecture & Maintenance",
        shortName: "Architecture",
        section: "DCE-A · Sem 5",
        studentsCount: 50,
        attendancePercent: 89,
        averageScore: 72,
        nextClass: "Today 09:00",
        room: "Polytechnic Lab 1",
        hoursPerWeek: 4,
        units: [
          { id: "ce301-u1", unit: "Unit 1", title: "Processor Architecture & Buses", classMastery: 78 },
          { id: "ce301-u2", unit: "Unit 2", title: "Memory & Storage Troubleshooting", classMastery: 66 },
        ],
      },
      {
        id: "sec-dce-a-web-lab",
        courseCode: "CE302",
        courseTitle: "Web Development & PHP Laboratory",
        shortName: "Web Lab",
        section: "DCE-A · Sem 5",
        studentsCount: 48,
        attendancePercent: 92,
        averageScore: 78,
        nextClass: "Today 13:30",
        room: "Software Lab 2",
        hoursPerWeek: 4,
        units: [
          { id: "ce302-u1", unit: "Unit 1", title: "HTML5 & CSS Grid Layouts", classMastery: 88 },
          { id: "ce302-u2", unit: "Unit 2", title: "PHP MySQL Database Integration", classMastery: 72 },
        ],
      },
    ],
  },
};

// ── Weekly Timetable Data ──────────────────────────────────────
const TIMETABLE_SLOTS_CACHE: Record<string, ClassTimetableSlot[]> = {};
const EXTRA_TIMETABLE_SLOTS: Record<string, ClassTimetableSlot[]> = {};

function getDefaultTimetableForStream(_stream: Stream, allocSections: AllocatedClassSection[]): ClassTimetableSlot[] {
  const s1 = allocSections[0];
  if (!s1) return [];

  const s2 = allocSections[1] || s1;
  const s3 = allocSections[2] || s1;

  return [
    { id: "tt-1", day: "Monday", period: 1, time: "09:00 - 10:00", courseCode: s1.courseCode, courseTitle: s1.courseTitle, shortName: s1.shortName, section: s1.section, sectionId: s1.id, room: s1.room, topic: `${s1.units[0]?.title || "Fundamental Concepts"}` },
    { id: "tt-2", day: "Monday", period: 3, time: "11:15 - 12:15", courseCode: s2.courseCode, courseTitle: s2.courseTitle, shortName: s2.shortName, section: s2.section, sectionId: s2.id, room: s2.room, topic: `${s2.units[0]?.title || "Architecture & Core Methods"}` },
    { id: "tt-3", day: "Monday", period: 5, time: "14:15 - 15:15", courseCode: s3.courseCode, courseTitle: s3.courseTitle, shortName: s3.shortName, section: s3.section, sectionId: s3.id, room: s3.room, topic: `${s3.units[0]?.title || "Practical Case Studies"}` },
    { id: "tt-4", day: "Tuesday", period: 2, time: "10:00 - 11:00", courseCode: s1.courseCode, courseTitle: s1.courseTitle, shortName: s1.shortName, section: s1.section, sectionId: s1.id, room: s1.room, topic: `${s1.units[1]?.title || "Problem Solving & Analysis"}` },
    { id: "tt-5", day: "Tuesday", period: 4, time: "13:15 - 15:15", courseCode: s3.courseCode, courseTitle: s3.courseTitle, shortName: s3.shortName, section: s3.section, sectionId: s3.id, room: s3.room, isLab: true, topic: `${s3.shortName} Practical Studio Session` },
    { id: "tt-6", day: "Wednesday", period: 1, time: "09:00 - 10:00", courseCode: s2.courseCode, courseTitle: s2.courseTitle, shortName: s2.shortName, section: s2.section, sectionId: s2.id, room: s2.room, topic: `${s2.units[1]?.title || "Advanced Methods & Algorithms"}` },
    { id: "tt-7", day: "Wednesday", period: 3, time: "11:15 - 12:15", courseCode: s1.courseCode, courseTitle: s1.courseTitle, shortName: s1.shortName, section: s1.section, sectionId: s1.id, room: s1.room, topic: `${s1.units[2]?.title || "Design Principles & Applications"}` },
    { id: "tt-8", day: "Thursday", period: 2, time: "10:00 - 11:00", courseCode: s2.courseCode, courseTitle: s2.courseTitle, shortName: s2.shortName, section: s2.section, sectionId: s2.id, room: s2.room, topic: `${s2.units[2]?.title || "Industry Applications & Review"}` },
    { id: "tt-9", day: "Thursday", period: 4, time: "13:15 - 14:15", courseCode: s1.courseCode, courseTitle: s1.courseTitle, shortName: s1.shortName, section: s1.section, sectionId: s1.id, room: s1.room, topic: `${s1.units[2]?.title || "Formulations & Decomposition"}` },
    { id: "tt-10", day: "Friday", period: 1, time: "09:00 - 10:00", courseCode: s2.courseCode, courseTitle: s2.courseTitle, shortName: s2.shortName, section: s2.section, sectionId: s2.id, room: s2.room, topic: `${s2.units[3]?.title || "Integrations & Evaluation"}` },
    { id: "tt-11", day: "Friday", period: 3, time: "11:15 - 12:15", courseCode: s1.courseCode, courseTitle: s1.courseTitle, shortName: s1.shortName, section: s1.section, sectionId: s1.id, room: s1.room, topic: `${s1.units[3]?.title || "Transaction & System Modeling"}` },
    { id: "tt-12", day: "Friday", period: 4, time: "13:15 - 15:15", courseCode: s3.courseCode, courseTitle: s3.courseTitle, shortName: s3.shortName, section: s3.section, sectionId: s3.id, room: s3.room, isLab: true, topic: `${s3.shortName} Laboratory Execution` },
  ];
}

// ── Attendance Session Records Store ──────────────────────────
const INITIAL_ATTENDANCE_HISTORY: AttendanceSessionRecord[] = [
  {
    id: "att-rec-101",
    sectionId: "sec-CSE101",
    courseCode: "CSE101",
    courseTitle: "Database Management Systems",
    section: "CSE-A · Term 4",
    date: "2026-10-06",
    timeSlot: "09:00 - 10:00",
    period: 1,
    topicTaught: "Relational Algebra, SQL DDL & Functional Dependencies",
    totalStudents: 30,
    presentCount: 28,
    absentCount: 2,
    lateCount: 1,
    odCount: 0,
    attendancePercent: 93.3,
    absentRolls: ["110124002", "27549861"],
    records: [],
    createdAt: "2026-10-06T09:55:00Z",
  },
  {
    id: "att-rec-102",
    sectionId: "sec-AID102",
    courseCode: "AID102",
    courseTitle: "AI Ethics, Bias, and Governance",
    section: "AI&DS-A · Term 1",
    date: "2026-10-06",
    timeSlot: "11:15 - 12:15",
    period: 3,
    topicTaught: "Algorithmic Fairness, Demographic Parity & Equal Opportunity",
    totalStudents: 30,
    presentCount: 29,
    absentCount: 1,
    lateCount: 0,
    odCount: 1,
    attendancePercent: 96.7,
    absentRolls: ["110124003"],
    records: [],
    createdAt: "2026-10-06T12:10:00Z",
  },
  {
    id: "att-rec-103",
    sectionId: "sec-CSE106",
    courseCode: "CSE106",
    courseTitle: "Web Technologies",
    section: "CSE-A · Term 1",
    date: "2026-10-05",
    timeSlot: "13:15 - 14:15",
    period: 4,
    topicTaught: "Client-Server Architecture, REST APIs & Responsive Layouts",
    totalStudents: 30,
    presentCount: 27,
    absentCount: 3,
    lateCount: 2,
    odCount: 0,
    attendancePercent: 90.0,
    absentRolls: ["110124001", "110124003"],
    records: [],
    createdAt: "2026-10-05T14:10:00Z",
  },
];

const localFile = path.join(process.cwd(), ".attendance-data.json");
const nestedFile = path.join(process.cwd(), "frontend", ".attendance-data.json");
const nested = fs.existsSync(path.join(process.cwd(), "frontend"));

function loadAttendanceStore(): AttendanceSessionRecord[] {
  try {
    if (nested ? fs.existsSync(nestedFile) : fs.existsSync(localFile)) {
      const data = nested ? fs.readFileSync(nestedFile, "utf-8") : fs.readFileSync(localFile, "utf-8");
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed;
      }
    }
  } catch (err) {
    console.warn("[attendance] Failed to load from disk:", err);
  }
  return [...INITIAL_ATTENDANCE_HISTORY];
}

function persistAttendanceStore(records: AttendanceSessionRecord[]): void {
  try {
    const json = JSON.stringify(records, null, 2);
    if (nested) fs.writeFileSync(nestedFile, json, "utf-8");
    else fs.writeFileSync(localFile, json, "utf-8");
  } catch (err) {
    console.warn("[attendance] Failed to write to disk:", err);
  }
}

const globalHolder = globalThis as unknown as { __ciqAttendanceStore?: AttendanceSessionRecord[] };

export function getAttendanceStore(): AttendanceSessionRecord[] {
  if (!globalHolder.__ciqAttendanceStore) {
    globalHolder.__ciqAttendanceStore = loadAttendanceStore();
  }
  return globalHolder.__ciqAttendanceStore;
}

export function setAttendanceStore(records: AttendanceSessionRecord[]): void {
  globalHolder.__ciqAttendanceStore = records;
  persistAttendanceStore(records);
}

export function matchesSection(session: AttendanceSessionRecord, targetSectionId: string, courseCode?: string): boolean {
  if (!targetSectionId && !courseCode) return false;
  if (targetSectionId) {
    if (session.sectionId === targetSectionId) return true;
    if (targetSectionId.startsWith("sec-") && session.sectionId === targetSectionId.slice(4)) return true;
    if (!targetSectionId.startsWith("sec-") && session.sectionId === `sec-${targetSectionId}`) return true;
    if (session.sectionId.includes(targetSectionId) || targetSectionId.includes(session.sectionId)) return true;
  }
  if (courseCode) {
    if (session.courseCode && session.courseCode.toLowerCase() === courseCode.toLowerCase()) return true;
    if (targetSectionId && targetSectionId.toLowerCase().includes(courseCode.toLowerCase())) return true;
    if (session.sectionId && session.sectionId.toLowerCase().includes(courseCode.toLowerCase())) return true;
  }
  return false;
}

// ── Realistic Student Names Roster ─────────────────────────────
const INDIAN_STUDENT_NAMES = [
  "Aaditya Raj", "Abinaya S", "Adarsh Nair", "Aishwarya R", "Akash V",
  "Anandhakumar K", "Ananya Iyer", "Anitha M", "Arun Prasath", "Balamurugan P",
  "Charumathi S", "Deepak Roshan", "Devika Nair", "Dinesh Karthik", "Divya Bharathi",
  "Gokulnath R", "Hariharan M", "Harini Priya", "Hemant Kumar", "Ilanchezhian M",
  "Janani S", "Jeeva Anand", "Karthikeyan P", "Kavya Subramanian", "Kiruthika N",
  "Lokesh Kumar", "Madhavan R", "Manish Kumar", "Meenakshi S", "Mithun S",
  "Mohamed Farooq", "Mridula R", "Mukesh K", "Nandhini P", "Naveen Prasath",
  "Nithya Shree", "Pavithra M", "Poornima R", "Pradeep Chandran", "Praveen Raj",
  "Priyadharshini K", "Raghavan S", "Rahul Rajesh", "Rakshitha V", "Ramesh Babu",
  "Rithika Sri", "Rohit Verma", "Sachin V", "Sai Prasanth", "Sandhya R",
  "Sanjay Kumar", "Saravanan M", "Sathish Kumar", "Shalini Devi", "Shankar Ganesh",
  "Shivani M", "Siddharth Menon", "Siva Sankaran", "Sneha Latha", "Sowmiya R",
  "Sri Hari", "Subhashree K", "Sudharsan M", "Sujith Kumar", "Swetha B",
  "Tarun Adithya", "Udhaya Kumar", "Varun Teja", "Vigneshwaran K", "Yashwanth R"
];

async function resolveCollegeUuid(
  t: ReturnType<typeof db>,
  collegeScope?: string
): Promise<string | null> {
  if (!collegeScope || collegeScope === "all") return null;
  const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(collegeScope);
  const col = await t.college.findFirst({
    where: {
      OR: [
        { publicId: collegeScope },
        ...(isUuid ? [{ id: collegeScope }] : []),
        { name: collegeScope },
      ],
    },
    select: { id: true },
  });
  return col?.id || null;
}

export async function getSectionRoster(sectionId: string, collegeId?: string): Promise<StudentRosterItem[]> {
  const sectionSessions =
    dataBackend() === "postgres"
      ? await getAttendanceHistory(sectionId, collegeId)
      : getAttendanceStore().filter((s) => matchesSection(s, sectionId));
  const latestSession = sectionSessions[0] || null;

  const studentLastStatusMap = new Map<string, "Present" | "Absent" | "Late" | "OD">();
  if (latestSession && latestSession.records && latestSession.records.length > 0) {
    for (const r of latestSession.records) {
      if (r.studentId) studentLastStatusMap.set(r.studentId, r.status);
      if (r.rollNo) studentLastStatusMap.set(r.rollNo, r.status);
    }
  } else if (latestSession && latestSession.absentRolls) {
    for (const roll of latestSession.absentRolls) {
      studentLastStatusMap.set(roll, "Absent");
    }
  }

  const studentStats = new Map<string, { attended: number; total: number }>();
  if (sectionSessions.length > 0) {
    for (const sess of sectionSessions) {
      if (sess.records && sess.records.length > 0) {
        for (const r of sess.records) {
          const keys = [r.studentId, r.rollNo].filter(Boolean) as string[];
          for (const key of keys) {
            const curr = studentStats.get(key) || { attended: 0, total: 0 };
            curr.total += 1;
            if (r.status !== "Absent") curr.attended += 1;
            studentStats.set(key, curr);
          }
        }
      } else if (sess.absentRolls) {
        for (const roll of sess.absentRolls) {
          const curr = studentStats.get(roll) || { attended: 0, total: 0 };
          curr.total += 1;
          studentStats.set(roll, curr);
        }
      }
    }
  }

  if (dataBackend() === "postgres") {
    try {
      const t = db();
      const collegeUuid = await resolveCollegeUuid(t, collegeId);
      let departmentId: number | undefined;
      if (sectionId.startsWith("sec-")) {
        const maybeCourseId = sectionId.slice(4);
        if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(maybeCourseId)) {
          const course = await t.course.findUnique({
            where: { id: maybeCourseId },
            select: { departmentId: true },
          });
          departmentId = course?.departmentId;
        }
      }

      const studentRows = await t.student.findMany({
        where: {
          status: "Active",
          ...(collegeUuid ? { collegeId: collegeUuid } : {}),
          ...(departmentId !== undefined ? { departmentId } : {}),
        },
        include: {
          user: true,
          department: true,
          college: true,
        },
        orderBy: { rollNo: "asc" },
      });

      if (studentRows.length === 0) {
        if (collegeUuid || departmentId !== undefined) {
          return [];
        }
      } else {
        return studentRows.map((s, idx) => {
          let notes: { section?: string; averageScore?: number; attendancePercent?: number } = {};
          try {
            if (s.user?.notes) notes = JSON.parse(s.user.notes);
          } catch {}

          const deptCode = s.department?.name?.includes("Computer")
            ? "CSE"
            : s.department?.name?.includes("Artificial") || s.department?.name?.includes("Data")
            ? "AI&DS"
            : s.department?.name?.slice(0, 4).toUpperCase() || "GEN";

          const section = notes.section || `${deptCode}-A`;
          const baseCgpa = 7.2 + ((idx * 7) % 25) / 10;
          const avgScore = notes.averageScore !== undefined ? notes.averageScore : Math.round(baseCgpa * 9.5);

          const lastStatus = studentLastStatusMap.get(s.id) || studentLastStatusMap.get(s.rollNo);
          const finalStatus = lastStatus || "Present";

          const stats = studentStats.get(s.id) || studentStats.get(s.rollNo);
          let finalAttPct = notes.attendancePercent !== undefined ? Number(notes.attendancePercent) : 100;
          let finalAttended = 0;
          let finalTotalClasses = 0;

          if (stats && stats.total > 0) {
            finalTotalClasses = stats.total;
            finalAttended = stats.attended;
            finalAttPct = Math.round((finalAttended / finalTotalClasses) * 100);
          }

          let signal: StudentRosterItem["riskSignal"] = "Normal";
          if (finalTotalClasses > 0 && finalAttPct < 75) signal = "Attendance Warning";
          else if (avgScore < 50) signal = "Low Mastery";
          else if (avgScore >= 85 && finalAttPct >= 90) signal = "Top Performer";

          return {
            id: s.id,
            name: s.user?.fullName || `Student ${s.rollNo}`,
            rollNo: s.rollNo,
            section,
            attendancePercent: finalAttPct,
            classesAttended: finalAttended,
            totalClasses: finalTotalClasses,
            averageScore: avgScore,
            status: finalStatus,
            riskSignal: signal,
            email: s.user?.email,
            phone: s.college?.phone,
          };
        });
      }
    } catch (err) {
      console.error("[getSectionRoster] Postgres error:", err);
      throw err;
    }
  }

  // Fallback to in-memory fixtures
  let count = 60;
  let prefix = "22CS";
  let sectionName = "CSE-A";

  for (const streamKey of Object.keys(STREAM_FACULTY_ALLOCATIONS) as Stream[]) {
    const found = STREAM_FACULTY_ALLOCATIONS[streamKey]?.sections.find((s) => s.id === sectionId);
    if (found) {
      count = found.studentsCount || 60;
      sectionName = found.section;
      if (found.courseCode.startsWith("CE")) prefix = "22CE";
      else if (found.courseCode.startsWith("PA")) prefix = "23MB";
      else if (found.courseCode.startsWith("UC")) prefix = "23CO";
      else if (found.section.includes("AI")) prefix = "22AD";
      else prefix = "22CS";
      break;
    }
  }

  const roster: StudentRosterItem[] = [];
  for (let i = 0; i < count; i++) {
    const num = (i + 1).toString().padStart(3, "0");
    const name = INDIAN_STUDENT_NAMES[i % INDIAN_STUDENT_NAMES.length] + (i >= INDIAN_STUDENT_NAMES.length ? ` ${Math.floor(i / INDIAN_STUDENT_NAMES.length) + 1}` : "");
    const totalClasses = 32;
    const baseVariance = (i * 17) % 36;
    const attPct = Math.min(98, Math.max(64, 98 - baseVariance));
    const attended = Math.round((attPct / 100) * totalClasses);
    const avgScore = Math.min(98, Math.max(45, 50 + ((i * 13) % 48)));

    const studentId = `std-${sectionId}-${num}`;
    const rollNo = `${prefix}${num}`;
    const lastStatus = studentLastStatusMap.get(studentId) || studentLastStatusMap.get(rollNo);
    const defaultStatus = attPct < 75 ? (i % 3 === 0 ? "Absent" : "Present") : "Present";
    const finalStatus = lastStatus || defaultStatus;

    const stats = studentStats.get(studentId) || studentStats.get(rollNo);
    let finalAttPct = attPct;
    let finalAttended = attended;
    let finalTotalClasses = totalClasses;

    if (stats && stats.total > 0) {
      finalTotalClasses = totalClasses + stats.total;
      finalAttended = attended + stats.attended;
      finalAttPct = Math.round((finalAttended / finalTotalClasses) * 100);
    }

    let signal: StudentRosterItem["riskSignal"] = "Normal";
    if (finalAttPct < 75) signal = "Attendance Warning";
    else if (avgScore < 50) signal = "Low Mastery";
    else if (avgScore >= 88 && finalAttPct >= 90) signal = "Top Performer";

    roster.push({
      id: studentId,
      name,
      rollNo,
      section: sectionName,
      attendancePercent: finalAttPct,
      classesAttended: finalAttended,
      totalClasses: finalTotalClasses,
      averageScore: avgScore,
      status: finalStatus,
      riskSignal: signal,
      email: `${name.toLowerCase().replace(/[^a-z]/g, "")}.${prefix.toLowerCase()}${num}@campus.edu`,
      phone: `+91 98${((i * 123456) % 90000000 + 10000000).toString().slice(0, 8)}`,
    });
  }
  return roster;
}

export async function getAttendanceHistory(sectionId?: string, collegeScope?: string): Promise<AttendanceSessionRecord[]> {
  if (dataBackend() === "postgres") {
    try {
      const t = db();
      const collegeUuid = await resolveCollegeUuid(t, collegeScope);
      const rows = collegeUuid
        ? await t.$queryRaw<Omit<AttendanceSessionRecord, "absentRolls" | "records">[]>`
            SELECT 
              s.id::text,
              s.public_id as "publicId",
              s.section_id as "sectionId",
              s.course_code as "courseCode",
              s.course_title as "courseTitle",
              s.section_name as "section",
              to_char(s.class_date, 'YYYY-MM-DD') as "date",
              s.time_slot as "timeSlot",
              s.period,
              s.topic_taught as "topicTaught",
              s.total_students as "totalStudents",
              s.present_count as "presentCount",
              s.absent_count as "absentCount",
              s.late_count as "lateCount",
              s.od_count as "odCount",
              s.attendance_percent::float as "attendancePercent",
              s.created_at as "createdAt"
            FROM attendance_sessions s
            WHERE s.college_id = ${collegeUuid}::uuid
            ORDER BY s.class_date DESC, s.created_at DESC
            LIMIT 100
          `
        : await t.$queryRaw<Omit<AttendanceSessionRecord, "absentRolls" | "records">[]>`
            SELECT 
              s.id::text,
              s.public_id as "publicId",
              s.section_id as "sectionId",
              s.course_code as "courseCode",
              s.course_title as "courseTitle",
              s.section_name as "section",
              to_char(s.class_date, 'YYYY-MM-DD') as "date",
              s.time_slot as "timeSlot",
              s.period,
              s.topic_taught as "topicTaught",
              s.total_students as "totalStudents",
              s.present_count as "presentCount",
              s.absent_count as "absentCount",
              s.late_count as "lateCount",
              s.od_count as "odCount",
              s.attendance_percent::float as "attendancePercent",
              s.created_at as "createdAt"
            FROM attendance_sessions s
            ORDER BY s.class_date DESC, s.created_at DESC
            LIMIT 100
          `;

      if (!rows || rows.length === 0) {
        if (collegeUuid) return [];
      } else {
        const sessionIds = rows.map((r) => r.id);
        const subRecords = await t.$queryRaw<Array<AttendanceSessionRecord["records"][number] & { sessionId: string }>>`
          SELECT 
            session_id::text as "sessionId",
            student_id::text as "studentId",
            roll_no as "rollNo",
            name,
            status,
            remark
          FROM attendance_records
          WHERE session_id::text = ANY(${sessionIds})
        `;

        const recordsBySession = new Map<string, AttendanceSessionRecord["records"]>();
        subRecords.forEach((sr) => {
          const list = recordsBySession.get(sr.sessionId) || [];
          list.push(sr);
          recordsBySession.set(sr.sessionId, list);
        });

        const fullSessions: AttendanceSessionRecord[] = rows.map((r) => {
          const recs = recordsBySession.get(r.id) || [];
          const absentRolls = recs.filter((sr) => sr.status === "Absent").map((sr) => sr.rollNo);

          return {
            ...r,
            absentRolls,
            records: recs,
          };
        });

        if (sectionId && sectionId !== "all") {
          return fullSessions.filter((s) => matchesSection(s, sectionId));
        }
        return fullSessions;
      }
    } catch (e) {
      console.warn("[faculty-allocation] Postgres attendance query error:", e);
    }
  }

  const store = getAttendanceStore();
  if (sectionId && sectionId !== "all") {
    return store.filter((s) => matchesSection(s, sectionId));
  }
  return [...store];
}

/** Saves a register, or returns null when that class, date and period already has one. */
export async function saveAttendanceSession(
  record: Omit<AttendanceSessionRecord, "id" | "createdAt">,
  collegeScope?: string,
  facultyId?: string,
  facultyName?: string
): Promise<AttendanceSessionRecord | null> {
  const newId = `att-rec-${Date.now()}`;
  const fullRecord: AttendanceSessionRecord = {
    ...record,
    id: newId,
    createdAt: new Date().toISOString(),
  };

  if (dataBackend() === "postgres") {
    try {
      const t = db();
      const collegeUuid = await resolveCollegeUuid(t, collegeScope);

      // Held until the request's transaction ends, so two simultaneous saves cannot both pass the check below.
      const slotKey = ["attendance", collegeUuid, record.sectionId, record.date, record.period].join("|");
      await t.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${slotKey}, 0))`;
      const existing = await t.attendanceSession.findFirst({
        where: { collegeId: collegeUuid, sectionId: record.sectionId, classDate: new Date(`${record.date}T00:00:00Z`), period: record.period },
        select: { id: true },
      });
      if (existing) return null;

      const inserted = await t.$queryRaw<Array<{ id: string }>>`
        INSERT INTO attendance_sessions (
          public_id,
          college_id,
          faculty_id,
          faculty_name,
          section_id,
          section_name,
          course_code,
          course_title,
          class_date,
          time_slot,
          period,
          topic_taught,
          total_students,
          present_count,
          absent_count,
          late_count,
          od_count,
          attendance_percent
        ) VALUES (
          ${newId},
          ${collegeUuid}::uuid,
          ${facultyId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(facultyId) ? facultyId : null}::uuid,
          ${facultyName || "Faculty"},
          ${record.sectionId},
          ${record.section},
          ${record.courseCode || null},
          ${record.courseTitle || null},
          ${record.date}::date,
          ${record.timeSlot || "09:00 - 10:00"},
          ${record.period || 1},
          ${record.topicTaught || "Lecture Topic"},
          ${record.totalStudents || 60},
          ${record.presentCount || 0},
          ${record.absentCount || 0},
          ${record.lateCount || 0},
          ${record.odCount || 0},
          ${record.attendancePercent || 0}
        ) RETURNING id::text
      `;

      const sessionDbId = inserted[0]?.id;
      if (!sessionDbId) throw new Error("Missing saved attendance session ID");
      // History and deletion use the database UUID, not the public display ID.
      fullRecord.id = sessionDbId;
      if (record.records && record.records.length > 0) {
        for (const sr of record.records) {
          await t.$executeRaw`
            INSERT INTO attendance_records (
              session_id,
              student_id,
              roll_no,
              name,
              status,
              remark
            ) VALUES (
              ${sessionDbId}::uuid,
              ${sr.studentId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(sr.studentId) ? sr.studentId : null}::uuid,
              ${sr.rollNo || ""},
              ${sr.name || ""},
              ${sr.status || "Present"},
              ${sr.remark || null}
            )
          `;
        }
      }
    } catch (e) {
      console.warn("[faculty-allocation] Error saving attendance to PostgreSQL:", e);
      throw e;
    }
  } else {
    const store = getAttendanceStore();
    if (store.some((s) => s.sectionId === record.sectionId && s.date === record.date && s.period === record.period)) return null;
    setAttendanceStore([fullRecord, ...store]);
  }

  // Update section average attendance dynamically in allocation table
  for (const streamKey of Object.keys(STREAM_FACULTY_ALLOCATIONS) as Stream[]) {
    const sec = STREAM_FACULTY_ALLOCATIONS[streamKey]?.sections.find(
      (s) => matchesSection(fullRecord, s.id, s.courseCode)
    );
    if (sec) {
      sec.attendancePercent = Math.round((sec.attendancePercent * 4 + record.attendancePercent) / 5);
      break;
    }
  }

  return fullRecord;
}

export async function deleteAttendanceSession(id: string, collegeScope?: string): Promise<boolean> {
  if (dataBackend() === "postgres") {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      return false;
    }
    const t = db();
    const collegeUuid = await resolveCollegeUuid(t, collegeScope);
    const res = await t.attendanceSession.deleteMany({
      where: {
        id,
        ...(collegeUuid ? { collegeId: collegeUuid } : {}),
      },
    });
    return res.count > 0;
  }

  const store = getAttendanceStore();
  const idx = store.findIndex((s) => s.id === id);
  if (idx === -1) return false;
  store.splice(idx, 1);
  return true;
}

export async function deleteAllAttendanceSessions(collegeScope?: string, courseCode?: string, section?: string): Promise<number> {
  if (dataBackend() === "postgres") {
    const t = db();
    const collegeUuid = await resolveCollegeUuid(t, collegeScope);
    const res = await t.attendanceSession.deleteMany({
      where: {
        ...(collegeUuid ? { collegeId: collegeUuid } : {}),
        ...(courseCode && courseCode !== "all" ? { courseCode } : {}),
        ...(section ? { sectionName: { equals: section, mode: "insensitive" as const } } : {}),
      },
    });
    return res.count;
  }

  const store = getAttendanceStore();
  const before = store.length;
  for (let i = store.length - 1; i >= 0; i--) {
    const s = store[i]!;
    const courseMatches = !courseCode || courseCode === "all" || s.courseCode === courseCode;
    const sectionMatches = !section || s.section.toLowerCase() === section.toLowerCase();
    if (courseMatches && sectionMatches) store.splice(i, 1);
  }
  return before - store.length;
}

const EXTRA_TIMETABLE_STATE_KEY = "extra-timetable-slots";

export async function scheduleExtraClass(
  slot: Omit<ClassTimetableSlot, "id">,
  stream: Stream = "engineering",
  collegeId?: string,
  facultySub?: string
): Promise<ClassTimetableSlot> {
  const newSlot: ClassTimetableSlot = {
    ...slot,
    id: `tt-extra-${Date.now()}`,
  };

  const facultyKey = collegeId && facultySub ? `${collegeId}:${facultySub}` : undefined;
  if (facultyKey) {
    if (!EXTRA_TIMETABLE_SLOTS[facultyKey]) EXTRA_TIMETABLE_SLOTS[facultyKey] = [];
    EXTRA_TIMETABLE_SLOTS[facultyKey].push(newSlot);
  }

  if (collegeId && facultySub) {
    try {
      const existing = await studentStateStore().get(facultySub, EXTRA_TIMETABLE_STATE_KEY);
      const prevSlots = Array.isArray((existing as { slots?: ClassTimetableSlot[] } | null)?.slots)
        ? ((existing as { slots: ClassTimetableSlot[] }).slots)
        : [];
      await studentStateStore().save(collegeId, facultySub, EXTRA_TIMETABLE_STATE_KEY, {
        slots: [...prevSlots, newSlot],
      });
    } catch (e) {
      console.warn("[faculty-allocation] Failed to persist extra timetable slot:", e);
    }
  }

  if (!TIMETABLE_SLOTS_CACHE[stream]) {
    const alloc = STREAM_FACULTY_ALLOCATIONS[stream] || STREAM_FACULTY_ALLOCATIONS.engineering;
    TIMETABLE_SLOTS_CACHE[stream] = getDefaultTimetableForStream(stream, alloc.sections);
  }

  TIMETABLE_SLOTS_CACHE[stream].push(newSlot);
  return newSlot;
}

export async function getFacultyAllocationProfile(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<FacultyAllocationProfile> {
  if (dataBackend() === "postgres") {
    try {
      const t = db();
      const collegeScope = session.college;

      const college = await t.college.findFirst({
        where: {
          OR: [
            { publicId: collegeScope },
            { id: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(collegeScope) ? collegeScope : undefined },
            { name: collegeScope },
          ],
        },
      });

      if (college) {
        const allCollegeCourses = await t.course.findMany({
          where: {
            collegeId: college.id,
          },
          include: {
            department: true,
            term: true,
          },
          orderBy: { code: "asc" },
        });

        const allCollegeStudents = await t.student.findMany({
          where: {
            collegeId: college.id,
            status: "Active",
          },
          include: {
            user: true,
            department: true,
          },
          orderBy: { rollNo: "asc" },
        });

        const facultyNameSearch = session.name || "Meena Raghavan";
        let facCourses = allCollegeCourses.filter((c) =>
          c.facultyName && (
            c.facultyName.toLowerCase().includes(facultyNameSearch.toLowerCase()) ||
            facultyNameSearch.toLowerCase().includes(c.facultyName.toLowerCase()) ||
            (facultyNameSearch.includes("Meena") && c.facultyName.includes("Meena"))
          )
        );

        if (facCourses.length === 0) {
          facCourses = allCollegeCourses.filter((c) => c.status === "Active");
        }
        if (facCourses.length === 0) {
          facCourses = allCollegeCourses;
        }

        if (facCourses.length > 0) {
          const streamName = (await collegeStream(session.college)) || "engineering";
          const store = await getAttendanceHistory(undefined, session.college);

          // Fetch real course units from LearningCourse linked by courseRecordId or course code
          const courseIds = facCourses.map((c) => c.id);
          const courseCodes = facCourses.map((c) => c.code);
          const learningCourses = await t.learningCourse.findMany({
            where: {
              collegeId: college.id,
              OR: [{ courseRecordId: { in: courseIds } }, { code: { in: courseCodes } }],
            },
            include: {
              courseUnits: { orderBy: { position: "asc" } },
            },
          });

          // Fetch real graded assignment submissions & evaluation items scoped to this college
          const realSubs = await t.assignmentSubmission.findMany({
            where: { collegeId: college.id, marks: { not: null } },
            select: { userId: true, marks: true, assignment: { select: { maxMarks: true, course: true } } },
          });
          const evalRows = await t.evaluationItem.findMany({
            where: { collegeId: college.id },
            select: { studentId: true, assessment: true, question: true, aiScore: true, finalScore: true, maxScore: true },
          });
          const quizAttempts = await t.quizAttempt.findMany({
            where: { collegeId: college.id, submittedAt: { not: null } },
            select: {
              studentId: true,
              percentage: true,
              score: true,
              total: true,
              quiz: { select: { title: true, subject: true, learningCourseId: true } },
            },
          });

          // Load persisted extra timetable slots first so sections can reflect real rooms/schedules
          const facultyKey = `${session.college}:${session.sub}`;
          const memExtraSlots = EXTRA_TIMETABLE_SLOTS[facultyKey] ?? [];
          let persistedExtraSlots: ClassTimetableSlot[] = [];
          try {
            const savedState = await studentStateStore().get(session.sub, EXTRA_TIMETABLE_STATE_KEY);
            if (Array.isArray((savedState as { slots?: ClassTimetableSlot[] } | null)?.slots)) {
              persistedExtraSlots = (savedState as { slots: ClassTimetableSlot[] }).slots;
            }
          } catch {
            // fallback to in-memory extra slots
          }
          const extraSlots = [...persistedExtraSlots, ...memExtraSlots];

          const sections: AllocatedClassSection[] = facCourses.map((c) => {
            const deptStudents = allCollegeStudents.filter((s) => s.departmentId === c.departmentId);
            const studentCount = deptStudents.length;
            const deptCode = c.department.name.includes("Computer")
              ? "CSE"
              : c.department.name.includes("Artificial") || c.department.name.includes("Data")
              ? "AI&DS"
              : c.department.name.includes("Mechanical")
              ? "MECH"
              : c.department.name.slice(0, 4).toUpperCase();

            const sectionLabel = `${deptCode}-A · Term ${c.term?.name || "1"}`;
            const hoursPerWeek = c.credits || 4;
            const secId = `sec-${c.id}`;

            const secSessions = store.filter((s) => matchesSection(s, secId, c.code));
            let attendancePercent = 0;
            if (secSessions.length > 0) {
              const totalPct = secSessions.reduce((sum, s) => sum + s.attendancePercent, 0);
              attendancePercent = Math.round(totalPct / secSessions.length);
            }

            const codeLower = c.code.toLowerCase();
            const titleLower = c.title.toLowerCase();
            const courseScores: number[] = [];
            for (const s of realSubs) {
              const ac = (s.assignment?.course || "").toLowerCase();
              if (ac === codeLower || ac === titleLower || ac.includes(codeLower)) {
                courseScores.push((s.marks! / (s.assignment?.maxMarks || 10)) * 100);
              }
            }
            for (const ev of evalRows) {
              const txt = `${ev.assessment || ""} ${ev.question || ""}`.toLowerCase();
              if (txt.includes(codeLower) || txt.includes(titleLower)) {
                const max = Number(ev.maxScore) || 100;
                const raw = Number(ev.finalScore ?? ev.aiScore) || 0;
                courseScores.push((raw / max) * 100);
              }
            }
            const matchedLc = learningCourses.find(
              (lc) => lc.courseRecordId === c.id || lc.code.toLowerCase() === codeLower
            );
            const matchedQuizAttempts = quizAttempts.filter((qa) => {
              if (matchedLc && qa.quiz?.learningCourseId === matchedLc.id) return true;
              const qTxt = `${qa.quiz?.title || ""} ${qa.quiz?.subject || ""}`.toLowerCase();
              return qTxt.includes(codeLower) || qTxt.includes(titleLower);
            });
            for (const qa of matchedQuizAttempts) {
              const pct =
                qa.percentage !== null && qa.percentage !== undefined
                  ? Number(qa.percentage)
                  : qa.total && qa.total > 0
                  ? ((qa.score ?? 0) / qa.total) * 100
                  : null;
              if (pct !== null && !Number.isNaN(pct)) courseScores.push(Math.round(pct));
            }
            const courseAvgScore =
              courseScores.length > 0
                ? Math.round(courseScores.reduce((acc, v) => acc + v, 0) / courseScores.length)
                : 0;

            const cUnits = matchedLc?.courseUnits ?? [];
            const rawUnits =
              cUnits.length > 0
                ? cUnits.map((u) => ({ id: u.id, unit: `Unit ${u.position}`, title: u.title }))
                : [
                    { id: `u-${c.id}-1`, unit: "Unit 1", title: `${c.title} Fundamentals & Principles` },
                    { id: `u-${c.id}-2`, unit: "Unit 2", title: "Methods, Architectures & Operations" },
                    { id: `u-${c.id}-3`, unit: "Unit 3", title: "Advanced Analysis & Core Theorems" },
                    { id: `u-${c.id}-4`, unit: "Unit 4", title: "Industry Applications & Optimization" },
                    { id: `u-${c.id}-5`, unit: "Unit 5", title: "Emerging Frameworks & System Design" },
                  ];
            // Identify unit-specific vs course-wide quiz scores so a Unit 1 quiz doesn't inflate Units 2-5
            const isUnitSpecificQuiz = (qa: (typeof matchedQuizAttempts)[number]) => {
              const qTxt = `${qa.quiz?.title || ""} ${qa.quiz?.subject || ""}`.toLowerCase();
              return rawUnits.some((u) => qTxt.includes(u.title.toLowerCase()) || qTxt.includes(u.unit.toLowerCase()));
            };
            const generalScores: number[] = [];
            const generalStudentIds = new Set<string>();
            for (const s of realSubs) {
              const ac = (s.assignment?.course || "").toLowerCase();
              if (ac === codeLower || ac === titleLower || ac.includes(codeLower)) {
                generalScores.push((s.marks! / (s.assignment?.maxMarks || 10)) * 100);
                if (s.userId) generalStudentIds.add(s.userId);
              }
            }
            for (const ev of evalRows) {
              const txt = `${ev.assessment || ""} ${ev.question || ""}`.toLowerCase();
              if (txt.includes(codeLower) || txt.includes(titleLower)) {
                const max = Number(ev.maxScore) || 100;
                const raw = Number(ev.finalScore ?? ev.aiScore) || 0;
                generalScores.push((raw / max) * 100);
                if (ev.studentId) generalStudentIds.add(ev.studentId);
              }
            }
            for (const qa of matchedQuizAttempts) {
              if (isUnitSpecificQuiz(qa)) continue;
              const pct =
                qa.percentage !== null && qa.percentage !== undefined
                  ? Number(qa.percentage)
                  : qa.total && qa.total > 0
                  ? ((qa.score ?? 0) / qa.total) * 100
                  : null;
              if (pct !== null && !Number.isNaN(pct)) {
                generalScores.push(Math.round(pct));
                if (qa.studentId) generalStudentIds.add(qa.studentId);
              }
            }
            const generalAvgScore =
              generalScores.length > 0
                ? Math.round(generalScores.reduce((acc, v) => acc + v, 0) / generalScores.length)
                : 0;

            const unitsList = rawUnits.map((u) => {
              const uTitleLower = u.title.toLowerCase();
              const unitQuizScores: number[] = [];
              const unitStudentIds = new Set<string>();
              for (const qa of matchedQuizAttempts) {
                const qTxt = `${qa.quiz?.title || ""} ${qa.quiz?.subject || ""}`.toLowerCase();
                if (qTxt.includes(uTitleLower) || qTxt.includes(u.unit.toLowerCase())) {
                  const pct =
                    qa.percentage !== null && qa.percentage !== undefined
                      ? Number(qa.percentage)
                      : qa.total && qa.total > 0
                      ? ((qa.score ?? 0) / qa.total) * 100
                      : null;
                  if (pct !== null && !Number.isNaN(pct)) {
                    unitQuizScores.push(Math.round(pct));
                    if (qa.studentId) unitStudentIds.add(qa.studentId);
                  }
                }
              }
              const hasUnitSpecific = unitQuizScores.length > 0;
              const unitMastery = hasUnitSpecific
                ? Math.round(unitQuizScores.reduce((acc, v) => acc + v, 0) / unitQuizScores.length)
                : generalAvgScore;
              const submittedCount = hasUnitSpecific ? unitStudentIds.size : generalStudentIds.size;
              return { ...u, classMastery: unitMastery, submittedCount };
            });

            const secExtraSlot = extraSlots.find((es) => es.sectionId === secId || es.courseCode === c.code);
            const room = secExtraSlot?.room || "Room TBA";
            const nextClass = secExtraSlot
              ? `${secExtraSlot.day} ${secExtraSlot.time}`
              : secSessions[0]?.date
              ? `Last: ${secSessions[0].date}`
              : "Schedule TBA";

            return {
              id: secId,
              courseCode: c.code,
              courseTitle: c.title,
              shortName: c.code,
              section: sectionLabel,
              studentsCount: studentCount,
              attendancePercent,
              averageScore: courseAvgScore,
              nextClass,
              room,
              hoursPerWeek,
              units: unitsList,
            };
          });

          const totalTeachingLoad = sections.reduce((sum, s) => sum + s.hoursPerWeek, 0);
          const totalStudents = sections.reduce((sum, s) => sum + s.studentsCount, 0);
          const averageAttendance = Math.round(
            sections.reduce((sum, s) => sum + s.attendancePercent, 0) / (sections.length || 1)
          );

          const timetable: ClassTimetableSlot[] = [];
          const times = [
            { p: 1, t: "09:00 - 10:00" },
            { p: 2, t: "10:00 - 11:00" },
            { p: 3, t: "11:15 - 12:15" },
            { p: 4, t: "13:15 - 14:15" },
            { p: 5, t: "14:15 - 15:15" },
          ];

          const daysList = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday"] as const;
          daysList.forEach((day, dayIdx) => {
            sections.forEach((sec, secIdx) => {
              const timeSlot = times[(dayIdx + secIdx) % times.length]!;
              timetable.push({
                id: `tt-${sec.id}-${day}`,
                day,
                period: timeSlot.p,
                time: timeSlot.t,
                courseCode: sec.courseCode,
                courseTitle: sec.courseTitle,
                shortName: sec.shortName,
                section: sec.section,
                sectionId: sec.id,
                room: sec.room,
                topic: `${sec.courseTitle} Lecture Session`,
              });
            });
          });

          const seenSlotIds = new Set(timetable.map((s) => s.id));
          for (const es of extraSlots) {
            if (!seenSlotIds.has(es.id)) {
              seenSlotIds.add(es.id);
              timetable.push(es);
            }
          }

          const sessionDept =
            "department" in session && typeof session.department === "string" && session.department.trim()
              ? session.department.trim()
              : undefined;
          const resolvedDept = sessionDept || facCourses[0]?.department?.name || "Computer Science & Engineering";

          return {
            facultyId: session.sub,
            name: session.name || facCourses[0]?.facultyName || "Faculty",
            designation: "Associate Professor",
            department: resolvedDept,
            departmentCode: resolvedDept.includes("Computer") ? "CSE" : "DEPT",
            stream: streamName,
            totalTeachingLoad,
            totalStudents,
            averageAttendance,
            assignedSections: sections,
            timetable,
            recentAttendance: store,
          };
        }
      }
    } catch (err) {
      console.error("[faculty-allocation] Postgres query error:", err);
      throw err;
    }
  }

  // Fallback to in-memory fixtures
  const stream = (await collegeStream(session.college)) || "engineering";
  const alloc = STREAM_FACULTY_ALLOCATIONS[stream] || STREAM_FACULTY_ALLOCATIONS.engineering;
  const store = getAttendanceStore();

  const sections = alloc.sections.map((sec) => {
    const secSessions = store.filter((s) => matchesSection(s, sec.id, sec.courseCode));
    if (secSessions.length > 0) {
      const totalPct = secSessions.reduce((sum, s) => sum + s.attendancePercent, 0);
      return {
        ...sec,
        attendancePercent: Math.round(totalPct / secSessions.length),
      };
    }
    return sec;
  });

  const totalTeachingLoad = sections.reduce((sum, s) => sum + s.hoursPerWeek, 0);
  const totalStudents = sections.reduce((sum, s) => sum + s.studentsCount, 0);
  const averageAttendance = Math.round(
    sections.reduce((sum, s) => sum + s.attendancePercent, 0) / (sections.length || 1)
  );

  if (!TIMETABLE_SLOTS_CACHE[stream]) {
    TIMETABLE_SLOTS_CACHE[stream] = getDefaultTimetableForStream(stream, sections);
  }

  return {
    facultyId: session.sub,
    name: session.name || alloc.facultyName,
    designation: alloc.designation,
    department: alloc.department,
    departmentCode: alloc.departmentCode,
    stream,
    totalTeachingLoad,
    totalStudents,
    averageAttendance,
    assignedSections: sections,
    timetable: TIMETABLE_SLOTS_CACHE[stream],
    recentAttendance: store.slice(0, 20),
  };
}

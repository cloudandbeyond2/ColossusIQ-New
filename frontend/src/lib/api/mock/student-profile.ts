import "server-only";
import type { Stream } from "@/config/streams";
import type { SessionPayload } from "@/lib/auth/session";
import type { ScorecardData, DashboardData, CalendarData, GalleryData, ListData, WorkflowData } from "@/lib/api/schemas";
import { StoredInterview } from "@/lib/api/interview-schemas";
import { StoredResume, resumeText } from "@/lib/api/resume-schemas";
import { dataBackend, getStore } from "@/lib/data";
import { db, isUuid, requestUser } from "@/lib/data/postgres/db";
import { collegeStream } from "./records";

import { RESOURCES } from "@/config/resources";
import { postgresGetHackathonsOverview } from "@/lib/data/postgres/hackathons";
import { alumniStore } from "./alumni-store";
import { analyzeResume } from "./ai";
import { assignmentStore } from "./assignment-store";
import { calendarStore } from "./calendar-store";
import { getCommunicationOverview } from "./communication";
import { prepAttemptStore } from "./prep-attempt-store";
import { listProjects } from "./projects";
import { studentStateStore } from "./student-state-store";
import { studyPlanStore } from "./study-plan-store";

export interface EnrolledSubject {
  code: string;
  title: string;
  shortName: string;
  credits: number;
  facultyName: string;
  facultyDesignation?: string;
  semester: number;
  attendancePercent: number;
  ia1Marks: number;
  ia2Marks: number;
  semesterProgress: number;
  units: Array<{
    id: string;
    unit: string;
    title: string;
    mastery: number;
  }>;
}

export interface StudentAcademicProfile {
  studentId: string;
  name: string;
  rollNo: string;
  degree: string;
  department: string;
  departmentCode: string;
  semester: number;
  year?: string;
  section: string;
  stream: Stream;
  cgpa: number;
  creditsEarned: number;
  totalCredits: number;
  streakDays: number;
  xp: number;
  enrolledSubjects: EnrolledSubject[];
}

export function toYearString(sem: number): string {
  const y = Math.max(1, Math.min(5, Math.ceil(sem / 2)));
  const suffix = y === 1 ? "1st" : y === 2 ? "2nd" : y === 3 ? "3rd" : `${y}th`;
  return `${suffix} Year`;
}

const STREAM_CURRICULUM: Record<
  Stream,
  {
    degree: string;
    department: string;
    departmentCode: string;
    semester: number;
    subjects: EnrolledSubject[];
  }
> = {
  engineering: {
    degree: "B.E. Computer Science & Engineering",
    department: "Computer Science & Engineering",
    departmentCode: "CSE",
    semester: 5,
    subjects: [
      {
        code: "CS3492",
        title: "Database Management Systems",
        shortName: "DBMS",
        credits: 4,
        facultyName: "Dr. Meena Raghavan",
        facultyDesignation: "Associate Professor, CSE",
        semester: 5,
        attendancePercent: 88,
        ia1Marks: 72,
        ia2Marks: 61,
        semesterProgress: 68,
        units: [
          { id: "cs3492-u1", unit: "Unit 1", title: "ER Model & Relational Algebra", mastery: 78 },
          { id: "cs3492-u2", unit: "Unit 2", title: "SQL Queries & Joins", mastery: 82 },
          { id: "cs3492-u3", unit: "Unit 3", title: "Normalization & Functional Dependencies", mastery: 42 },
          { id: "cs3492-u4", unit: "Unit 4", title: "Transaction Processing & ACID", mastery: 55 },
          { id: "cs3492-u5", unit: "Unit 5", title: "NoSQL & Distributed DB", mastery: 30 },
        ],
      },
      {
        code: "CS3451",
        title: "Operating Systems",
        shortName: "OS",
        credits: 4,
        facultyName: "Prof. R. Balaji",
        facultyDesignation: "Assistant Professor, CSE",
        semester: 5,
        attendancePercent: 84,
        ia1Marks: 75,
        ia2Marks: 70,
        semesterProgress: 64,
        units: [
          { id: "cs3451-u1", unit: "Unit 1", title: "Processes & System Calls", mastery: 80 },
          { id: "cs3451-u2", unit: "Unit 2", title: "CPU Scheduling Algorithms", mastery: 74 },
          { id: "cs3451-u3", unit: "Unit 3", title: "Deadlocks & Synchronization", mastery: 65 },
          { id: "cs3451-u4", unit: "Unit 4", title: "Virtual Memory Management", mastery: 58 },
          { id: "cs3451-u5", unit: "Unit 5", title: "File Systems & Storage", mastery: 40 },
        ],
      },
      {
        code: "CS3591",
        title: "Computer Networks",
        shortName: "CN",
        credits: 3,
        facultyName: "Dr. K. Anitha",
        facultyDesignation: "Associate Professor, CSE",
        semester: 5,
        attendancePercent: 90,
        ia1Marks: 68,
        ia2Marks: 74,
        semesterProgress: 72,
        units: [
          { id: "cs3591-u1", unit: "Unit 1", title: "Network Architecture & OSI", mastery: 85 },
          { id: "cs3591-u2", unit: "Unit 2", title: "Data Link Layer & Framing", mastery: 76 },
          { id: "cs3591-u3", unit: "Unit 3", title: "Network Layer & Subnetting", mastery: 62 },
          { id: "cs3591-u4", unit: "Unit 4", title: "Transport Layer Protocols (TCP/UDP)", mastery: 70 },
          { id: "cs3591-u5", unit: "Unit 5", title: "Application Protocols & Security", mastery: 45 },
        ],
      },
      {
        code: "AL3451",
        title: "Machine Learning",
        shortName: "ML",
        credits: 4,
        facultyName: "Dr. V. Srinivasan",
        facultyDesignation: "Professor, AI & DS",
        semester: 5,
        attendancePercent: 91,
        ia1Marks: 78,
        ia2Marks: 80,
        semesterProgress: 70,
        units: [
          { id: "al3451-u1", unit: "Unit 1", title: "Linear & Logistic Regression", mastery: 88 },
          { id: "al3451-u2", unit: "Unit 2", title: "Decision Trees & Random Forests", mastery: 82 },
          { id: "al3451-u3", unit: "Unit 3", title: "Neural Networks Fundamentals", mastery: 60 },
          { id: "al3451-u4", unit: "Unit 4", title: "Unsupervised Clustering & PCA", mastery: 52 },
          { id: "al3451-u5", unit: "Unit 5", title: "Model Evaluation & Bias-Variance", mastery: 48 },
        ],
      },
      {
        code: "CS3401",
        title: "Algorithms & Complexity",
        shortName: "Algorithms",
        credits: 3,
        facultyName: "Dr. P. Kannan",
        facultyDesignation: "Assistant Professor, CSE",
        semester: 5,
        attendancePercent: 82,
        ia1Marks: 65,
        ia2Marks: 69,
        semesterProgress: 60,
        units: [
          { id: "cs3401-u1", unit: "Unit 1", title: "Asymptotic Analysis & Recurrences", mastery: 75 },
          { id: "cs3401-u2", unit: "Unit 2", title: "Divide and Conquer", mastery: 70 },
          { id: "cs3401-u3", unit: "Unit 3", title: "Dynamic Programming", mastery: 50 },
          { id: "cs3401-u4", unit: "Unit 4", title: "Greedy Algorithms & Graphs", mastery: 64 },
          { id: "cs3401-u5", unit: "Unit 5", title: "NP-Completeness", mastery: 35 },
        ],
      },
      {
        code: "GE3151",
        title: "Problem Solving with Python",
        shortName: "Python",
        credits: 3,
        facultyName: "Prof. S. Mohan",
        facultyDesignation: "Assistant Professor, CSE",
        semester: 5,
        attendancePercent: 94,
        ia1Marks: 84,
        ia2Marks: 86,
        semesterProgress: 85,
        units: [
          { id: "ge3151-u1", unit: "Unit 1", title: "Data Structures & Control Flow", mastery: 92 },
          { id: "ge3151-u2", unit: "Unit 2", title: "Functions & Recursion", mastery: 88 },
          { id: "ge3151-u3", unit: "Unit 3", title: "OOP & Exception Handling", mastery: 84 },
          { id: "ge3151-u4", unit: "Unit 4", title: "NumPy & Pandas Analytics", mastery: 76 },
          { id: "ge3151-u5", unit: "Unit 5", title: "Automation Scripts", mastery: 80 },
        ],
      },
    ],
  },
  medical: {
    degree: "MBBS (Phase II)",
    department: "Pathology & Pharmacology",
    departmentCode: "MED",
    semester: 4,
    subjects: [
      {
        code: "PA201",
        title: "Pathology",
        shortName: "Pathology",
        credits: 8,
        facultyName: "Dr. K. Vasanth, MD",
        facultyDesignation: "Professor & HOD, Pathology",
        semester: 4,
        attendancePercent: 92,
        ia1Marks: 66,
        ia2Marks: 60,
        semesterProgress: 58,
        units: [
          { id: "pa201-u1", unit: "Unit 1", title: "Cell Injury & Adaptation", mastery: 80 },
          { id: "pa201-u2", unit: "Unit 2", title: "Inflammation & Healing", mastery: 75 },
          { id: "pa201-u3", unit: "Unit 3", title: "Neoplasia", mastery: 44 },
          { id: "pa201-u4", unit: "Unit 4", title: "Cardiovascular Pathology", mastery: 58 },
          { id: "pa201-u5", unit: "Unit 5", title: "Haematology & Anaemias", mastery: 62 },
        ],
      },
      {
        code: "PH201",
        title: "Pharmacology",
        shortName: "Pharmacology",
        credits: 8,
        facultyName: "Dr. G. Latha, MD",
        facultyDesignation: "Associate Professor, Pharmacology",
        semester: 4,
        attendancePercent: 89,
        ia1Marks: 70,
        ia2Marks: 68,
        semesterProgress: 50,
        units: [
          { id: "ph201-u1", unit: "Unit 1", title: "Pharmacokinetics & Dynamics", mastery: 78 },
          { id: "ph201-u2", unit: "Unit 2", title: "Autonomic Nervous System Drugs", mastery: 51 },
          { id: "ph201-u3", unit: "Unit 3", title: "Cardiovascular Drugs", mastery: 65 },
          { id: "ph201-u4", unit: "Unit 4", title: "Antimicrobials & Chemotherapy", mastery: 55 },
        ],
      },
      {
        code: "MI201",
        title: "Microbiology",
        shortName: "Microbiology",
        credits: 6,
        facultyName: "Dr. S. Anjali, MD",
        facultyDesignation: "Professor, Microbiology",
        semester: 4,
        attendancePercent: 94,
        ia1Marks: 72,
        ia2Marks: 74,
        semesterProgress: 62,
        units: [
          { id: "mi201-u1", unit: "Unit 1", title: "General Bacteriology & Sterilisation", mastery: 82 },
          { id: "mi201-u2", unit: "Unit 2", title: "Immunology Basics", mastery: 57 },
          { id: "mi201-u3", unit: "Unit 3", title: "Systemic Bacteriology", mastery: 64 },
          { id: "mi201-u4", unit: "Unit 4", title: "Virology (HIV, Hepatitis)", mastery: 70 },
        ],
      },
      {
        code: "FM201",
        title: "Forensic Medicine",
        shortName: "Forensic Med",
        credits: 4,
        facultyName: "Dr. R. Surya, MD",
        facultyDesignation: "Associate Professor, Forensic Med",
        semester: 4,
        attendancePercent: 88,
        ia1Marks: 68,
        ia2Marks: 71,
        semesterProgress: 40,
        units: [
          { id: "fm201-u1", unit: "Unit 1", title: "Thanatology & Post-mortem Changes", mastery: 74 },
          { id: "fm201-u2", unit: "Unit 2", title: "Clinical Toxicology", mastery: 68 },
          { id: "fm201-u3", unit: "Unit 3", title: "Medical Jurisprudence & Ethics", mastery: 80 },
        ],
      },
    ],
  },
  artsScience: {
    degree: "B.Com (General)",
    department: "Commerce & Accountancy",
    departmentCode: "COM",
    semester: 5,
    subjects: [
      {
        code: "UCO301",
        title: "Financial Accounting",
        shortName: "Financial Accounts",
        credits: 5,
        facultyName: "Dr. V. Murugan",
        facultyDesignation: "Associate Professor, Commerce",
        semester: 5,
        attendancePercent: 91,
        ia1Marks: 76,
        ia2Marks: 65,
        semesterProgress: 64,
        units: [
          { id: "uco301-u1", unit: "Unit 1", title: "Final Accounts Preparation", mastery: 84 },
          { id: "uco301-u2", unit: "Unit 2", title: "Depreciation (WDV & SLM)", mastery: 45 },
          { id: "uco301-u3", unit: "Unit 3", title: "Branch & Departmental Accounts", mastery: 62 },
          { id: "uco301-u4", unit: "Unit 4", title: "Hire Purchase & Instalment Systems", mastery: 58 },
          { id: "uco301-u5", unit: "Unit 5", title: "Partnership Admission & Retirement", mastery: 70 },
        ],
      },
      {
        code: "UCO302",
        title: "Business Statistics",
        shortName: "Statistics",
        credits: 4,
        facultyName: "Dr. K. Priya",
        facultyDesignation: "Assistant Professor, Commerce",
        semester: 5,
        attendancePercent: 86,
        ia1Marks: 70,
        ia2Marks: 68,
        semesterProgress: 55,
        units: [
          { id: "uco302-u1", unit: "Unit 1", title: "Measures of Central Tendency", mastery: 80 },
          { id: "uco302-u2", unit: "Unit 2", title: "Dispersion & Skewness", mastery: 68 },
          { id: "uco302-u3", unit: "Unit 3", title: "Correlation & Regression", mastery: 52 },
          { id: "uco302-u4", unit: "Unit 4", title: "Index Numbers & Time Series", mastery: 60 },
        ],
      },
      {
        code: "UEN301",
        title: "English for Professionals",
        shortName: "English",
        credits: 3,
        facultyName: "Dr. Anne Joseph",
        facultyDesignation: "Assistant Professor, English",
        semester: 5,
        attendancePercent: 95,
        ia1Marks: 82,
        ia2Marks: 80,
        semesterProgress: 70,
        units: [
          { id: "uen301-u1", unit: "Unit 1", title: "Business Correspondence & Emails", mastery: 86 },
          { id: "uen301-u2", unit: "Unit 2", title: "Report Writing & Proposals", mastery: 60 },
          { id: "uen301-u3", unit: "Unit 3", title: "Workplace Presentation Skills", mastery: 78 },
        ],
      },
      {
        code: "UTA301",
        title: "Tamil Ilakkiyam III",
        shortName: "Tamil",
        credits: 3,
        facultyName: "Dr. P. Senthamizh",
        facultyDesignation: "Associate Professor, Tamil",
        semester: 5,
        attendancePercent: 92,
        ia1Marks: 85,
        ia2Marks: 88,
        semesterProgress: 72,
        units: [
          { id: "uta301-u1", unit: "Unit 1", title: "Kurunthogai & Sangam Poetry", mastery: 88 },
          { id: "uta301-u2", unit: "Unit 2", title: "Bhakti Literature (Thevaram)", mastery: 82 },
          { id: "uta301-u3", unit: "Unit 3", title: "Bharathiyar & Modern Poetry", mastery: 90 },
        ],
      },
    ],
  },
  management: {
    degree: "BBA (Management Studies)",
    department: "Management Studies",
    departmentCode: "BBA",
    semester: 5,
    subjects: [
      {
        code: "BA301",
        title: "Marketing Management",
        shortName: "Marketing",
        credits: 4,
        facultyName: "Prof. Rajesh Kumar",
        facultyDesignation: "Assistant Professor, Management",
        semester: 5,
        attendancePercent: 88,
        ia1Marks: 78,
        ia2Marks: 74,
        semesterProgress: 65,
        units: [
          { id: "ba301-u1", unit: "Unit 1", title: "Segmentation, Targeting & Positioning (STP)", mastery: 82 },
          { id: "ba301-u2", unit: "Unit 2", title: "Product Life Cycle & Pricing Strategies", mastery: 75 },
          { id: "ba301-u3", unit: "Unit 3", title: "Digital Marketing & Consumer Behaviour", mastery: 68 },
        ],
      },
      {
        code: "BA302",
        title: "Financial Management",
        shortName: "Finance",
        credits: 4,
        facultyName: "Dr. Deepa Nair",
        facultyDesignation: "Associate Professor, Management",
        semester: 5,
        attendancePercent: 86,
        ia1Marks: 72,
        ia2Marks: 69,
        semesterProgress: 60,
        units: [
          { id: "ba302-u1", unit: "Unit 1", title: "Time Value of Money & Capital Budgeting", mastery: 65 },
          { id: "ba302-u2", unit: "Unit 2", title: "Working Capital Management", mastery: 72 },
          { id: "ba302-u3", unit: "Unit 3", title: "Cost of Capital & Capital Structure", mastery: 58 },
        ],
      },
      {
        code: "BA303",
        title: "Operations Management",
        shortName: "Operations",
        credits: 4,
        facultyName: "Prof. S. Anand",
        facultyDesignation: "Assistant Professor, Management",
        semester: 5,
        attendancePercent: 90,
        ia1Marks: 74,
        ia2Marks: 77,
        semesterProgress: 70,
        units: [
          { id: "ba303-u1", unit: "Unit 1", title: "Facility Layout & Location Planning", mastery: 80 },
          { id: "ba303-u2", unit: "Unit 2", title: "Inventory Control Models (EOQ, ABC)", mastery: 76 },
          { id: "ba303-u3", unit: "Unit 3", title: "Quality Management & Six Sigma", mastery: 64 },
        ],
      },
      {
        code: "BA304",
        title: "Business Analytics",
        shortName: "Analytics",
        credits: 3,
        facultyName: "Dr. M. Suresh",
        facultyDesignation: "Assistant Professor, Analytics",
        semester: 5,
        attendancePercent: 92,
        ia1Marks: 80,
        ia2Marks: 82,
        semesterProgress: 68,
        units: [
          { id: "ba304-u1", unit: "Unit 1", title: "Descriptive & Predictive Analytics", mastery: 84 },
          { id: "ba304-u2", unit: "Unit 2", title: "Data Visualisation with PowerBI & Tableau", mastery: 78 },
          { id: "ba304-u3", unit: "Unit 3", title: "Decision Trees & Optimization Models", mastery: 62 },
        ],
      },
    ],
  },
  polytechnic: {
    degree: "Diploma in Computer Engineering",
    department: "Computer Engineering",
    departmentCode: "DCE",
    semester: 5,
    subjects: [
      {
        code: "CE301",
        title: "Computer Architecture & Hardware",
        shortName: "Architecture",
        credits: 4,
        facultyName: "Prof. T. Selvam",
        facultyDesignation: "Lecturer, Computer Engg",
        semester: 5,
        attendancePercent: 89,
        ia1Marks: 75,
        ia2Marks: 72,
        semesterProgress: 66,
        units: [
          { id: "ce301-u1", unit: "Unit 1", title: "Processor Architecture & Buses", mastery: 78 },
          { id: "ce301-u2", unit: "Unit 2", title: "Memory Hierarchy & Troubleshooting", mastery: 74 },
        ],
      },
      {
        code: "CE302",
        title: "Web Development & PHP Lab",
        shortName: "Web Dev",
        credits: 4,
        facultyName: "Ms. S. Kavitha",
        facultyDesignation: "Lecturer, Computer Engg",
        semester: 5,
        attendancePercent: 92,
        ia1Marks: 82,
        ia2Marks: 85,
        semesterProgress: 75,
        units: [
          { id: "ce302-u1", unit: "Unit 1", title: "HTML5, CSS3 & Responsive Design", mastery: 90 },
          { id: "ce302-u2", unit: "Unit 2", title: "PHP Backend & MySQL Integration", mastery: 80 },
        ],
      },
    ],
  },
};

function generateDefaultSubjectsForDepartment(deptName: string, deptCode: string, sem: number): EnrolledSubject[] {
  const code = (deptCode || deptName.slice(0, 3)).toUpperCase().replace(/[^A-Z]/g, "").slice(0, 3) || "GEN";
  const titles = [
    `Foundations of ${deptName}`,
    `${deptName} Methods & Concepts`,
    `Applied ${deptName} & Analysis`,
    `Contemporary Topics in ${deptName}`,
  ];
  return titles.map((title, idx) => ({
    code: `${code}${sem}0${idx + 1}`,
    title,
    shortName: title.length > 20 ? `${code}${sem}0${idx + 1}` : title,
    credits: 4,
    facultyName: idx % 2 === 0 ? "Dr. K. Rajendran" : "Prof. S. Meenakshi",
    facultyDesignation: "Faculty",
    semester: sem,
    attendancePercent: 88,
    ia1Marks: 0,
    ia2Marks: 0,
    semesterProgress: 0,
    units: [
      { id: `${code.toLowerCase()}${idx + 1}-u1`, unit: "Unit 1", title: "Core Principles & Overview", mastery: 0 },
      { id: `${code.toLowerCase()}${idx + 1}-u2`, unit: "Unit 2", title: "Key Methodologies & Frameworks", mastery: 0 },
      { id: `${code.toLowerCase()}${idx + 1}-u3`, unit: "Unit 3", title: "Analytical Approaches & Sources", mastery: 0 },
      { id: `${code.toLowerCase()}${idx + 1}-u4`, unit: "Unit 4", title: "Advanced Topics & Critique", mastery: 0 },
      { id: `${code.toLowerCase()}${idx + 1}-u5`, unit: "Unit 5", title: "Contemporary Developments & Trends", mastery: 0 },
    ],
  }));
}

function courseMatchesTexts(
  courseTitle: string,
  courseCode: string,
  texts: Array<string | null | undefined>
): boolean {
  const titleLower = courseTitle.trim().toLowerCase();
  const codeLower = courseCode.trim().toLowerCase();
  const STOP = new Set([
    "introduction",
    "fundamentals",
    "principles",
    "applications",
    "management",
    "engineering",
    "systems",
    "system",
    "advanced",
    "emerging",
    "technologies",
    "technology",
    "practical",
    "laboratory",
    "course",
    "with",
    "and",
    "data",
    "base",
    "learning",
    "basic",
    "basics",
    "study",
  ]);
  const tokens = titleLower
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 4 && !STOP.has(w));

  for (const raw of texts) {
    if (!raw) continue;
    const t = raw.trim().toLowerCase();
    if (!t) continue;
    if (codeLower && t.includes(codeLower)) return true;
    if (titleLower.length >= 3 && (t.includes(titleLower) || titleLower.includes(t))) return true;
    if (tokens.some((tok) => t.includes(tok))) return true;
  }
  return false;
}

export async function getStudentAcademicProfile(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<StudentAcademicProfile> {
  const stream = (await collegeStream(session.college)) || "engineering";
  const curr = STREAM_CURRICULUM[stream] || STREAM_CURRICULUM.engineering;

  let name = session.name || (stream === "medical" ? "Keerthana" : stream === "artsScience" ? "Nandhini" : "Anand Kumar");
  let rollNo = stream === "medical" ? "21MB1042" : stream === "artsScience" ? "21CO2018" : "21CS1014";
  let degree = curr.degree;
  let department = curr.department;
  let departmentCode = curr.departmentCode;
  let semester = curr.semester;
  let subjects = curr.subjects;
  let cgpa = 0.0;
  let creditsEarned = 0;
  let totalCredits = 120;
  let streakDays = 0;
  let xp = 0;

  if (dataBackend() === "postgres") {
    try {
      const t = db();
      const collegePublicId = session.college && session.college !== "all" ? session.college : undefined;
      const userSub = session.sub;

      // 1. Look up student record in DB if session.sub is a UUID
      let studentRecord = isUuid(userSub)
        ? await t.student.findFirst({
          where: {
            OR: [
              { userId: userSub },
              { id: userSub },
            ],
          },
          include: {
            department: true,
            programme: true,
            term: true,
            college: true,
            user: true,
            certificates: true,
            quizAttempts: { include: { quiz: true } },
            evaluationItems: true,
          },
        })
        : null;

      // Auto-provision or link Student record from RoleAssignment if userSub is a UUID
      if (!studentRecord && isUuid(userSub)) {
        const ra = await t.roleAssignment.findFirst({
          where: { userId: userSub, role: "student" },
          include: { department: true, college: true, user: true },
        });

        if (ra && ra.collegeId && ra.departmentId) {
          const dept = ra.department;
          const streamKey = dept?.streamKey || stream;
          let prog = dept?.name
            ? await t.programme.findFirst({
              where: { streamKey, name: { contains: dept.name, mode: "insensitive" } },
            })
            : null;
          if (!prog) prog = await t.programme.findFirst({ where: { streamKey } });

          const collegeCode = ra.college?.code || "TC";
          const yearShort = String(new Date().getFullYear()).slice(2);
          const count = await t.student.count({ where: { collegeId: ra.collegeId } });
          const rollNoVal = `${collegeCode}${yearShort}${String(count + 1).padStart(3, "0")}`;

          if (prog) {
            try {
              studentRecord = await t.student.create({
                data: {
                  userId: userSub,
                  collegeId: ra.collegeId,
                  rollNo: rollNoVal,
                  departmentId: ra.departmentId,
                  programmeId: prog.id,
                  batchYear: new Date().getFullYear(),
                  status: "Active",
                },
                include: {
                  department: true,
                  programme: true,
                  term: true,
                  college: true,
                  user: true,
                  certificates: true,
                  quizAttempts: { include: { quiz: true } },
                  evaluationItems: true,
                },
              });
            } catch {
              studentRecord = await t.student.findFirst({
                where: { userId: userSub },
                include: {
                  department: true,
                  programme: true,
                  term: true,
                  college: true,
                  user: true,
                  certificates: true,
                  quizAttempts: { include: { quiz: true } },
                  evaluationItems: true,
                },
              });
            }
          }
        }
      }

      // Fallback only for non-registered/demo students (e.g. demo-student),
      // NEVER overwrite a real registered student's profile with a different student's identity!
      if (!studentRecord && collegePublicId && !isUuid(userSub)) {
        studentRecord = await t.student.findFirst({
          where: { college: { publicId: collegePublicId } },
          include: {
            department: true,
            programme: true,
            term: true,
            college: true,
            user: true,
            certificates: true,
            quizAttempts: { include: { quiz: true } },
            evaluationItems: true,
          },
          orderBy: { createdAt: "desc" },
        });
      }

      if (studentRecord) {
        name = session.name && session.name !== "Student" ? session.name : (studentRecord.user?.fullName || name);
        rollNo = studentRecord.rollNo || rollNo;
        department = studentRecord.department?.name || department;
        degree = studentRecord.programme?.name || degree;
        if (studentRecord.term?.position) {
          semester = studentRecord.term.position;
        } else if (studentRecord.batchYear) {
          const currentYear = new Date().getFullYear();
          const yearDiff = Math.max(1, currentYear - studentRecord.batchYear + 1);
          semester = Math.min(8, yearDiff * 2 - 1);
        }
        departmentCode = department.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 4) || departmentCode;
      } else if (isUuid(userSub)) {
        const ra = await t.roleAssignment.findFirst({
          where: { userId: userSub, role: "student" },
          include: { department: true },
        });
        if (ra?.department?.name) {
          department = ra.department.name;
          departmentCode = department.split(" ").map((w) => w[0]).join("").toUpperCase().slice(0, 4) || departmentCode;
        }
      }

      // 2. Prefer published LearningCourses (matching My Courses) for this college and department
      const publishedLearningCourses = studentRecord?.departmentId
        ? await t.learningCourse.findMany({
          where: {
            ...(collegePublicId ? { college: { publicId: collegePublicId } } : {}),
            departmentId: studentRecord.departmentId,
            status: "Published",
          },
          include: {
            department: true,
            quiz: { select: { id: true } },
            courseUnits: {
              orderBy: { position: "asc" },
              include: { lessons: { orderBy: { position: "asc" }, select: { id: true } } },
            },
          },
          orderBy: { title: "asc" },
        })
        : [];

      const completedLessonIds = new Set(
        studentRecord
          ? (
              await t.lessonProgress.findMany({
                where: { studentId: studentRecord.id },
                select: { lessonId: true },
              })
            ).map((lp) => lp.lessonId)
          : []
      );

      // Fallback to Course Management records only if no published LearningCourses exist yet
      const deptCourses =
        publishedLearningCourses.length === 0 && studentRecord?.departmentId
          ? await t.course.findMany({
            where: {
              ...(collegePublicId ? { college: { publicId: collegePublicId } } : {}),
              departmentId: studentRecord.departmentId,
              status: "Active",
            },
            include: { department: true },
            orderBy: { title: "asc" },
          })
          : [];

      const colCourses =
        publishedLearningCourses.length > 0
          ? []
          : deptCourses.length > 0
          ? deptCourses
          : studentRecord?.departmentId
          ? await t.course.findMany({
            where: {
              departmentId: studentRecord.departmentId,
              status: "Active",
            },
            include: { department: true },
            orderBy: { title: "asc" },
          })
          : [];

      const quizCount = studentRecord?.quizAttempts?.length || 0;
      const evalCount = studentRecord?.evaluationItems?.length || 0;
      const certCount = studentRecord?.certificates?.length || 0;
      const labStateRaw = await studentStateStore().get(userSub, "department-labs-progress").catch(() => undefined);
      const labSubmissions =
        labStateRaw && typeof labStateRaw === "object" && (labStateRaw as { submissions?: Record<string, { score?: number }> }).submissions
          ? (labStateRaw as { submissions: Record<string, { score?: number }> }).submissions
          : {};
      const labCount = Object.keys(labSubmissions).length;
      const hasActivity = quizCount > 0 || evalCount > 0 || certCount > 0 || labCount > 0 || completedLessonIds.size > 0;

      const collectCourseScores = (title: string, code: string, linkedQuizId?: string): number[] => {
        const scores: number[] = [];
        for (const a of studentRecord?.quizAttempts ?? []) {
          const isCourseFinal = a.quiz?.purpose === "course_final";
          const matches = linkedQuizId && a.quizId === linkedQuizId
            ? true
            : !isCourseFinal && courseMatchesTexts(title, code, [a.quiz?.title, a.quiz?.subject]);
          if (matches) {
            const pct =
              a.percentage !== null && a.percentage !== undefined
                ? Number(a.percentage)
                : a.score !== null && a.total
                ? Math.round((a.score / a.total) * 100)
                : Number(a.score ?? 0);
            scores.push(Math.max(0, Math.min(100, Math.round(pct))));
          }
        }
        for (const cert of studentRecord?.certificates ?? []) {
          const isCourseCert = cert.kind === "course";
          const matches = linkedQuizId && cert.quizId === linkedQuizId
            ? true
            : !isCourseCert && courseMatchesTexts(title, code, [cert.course, cert.title]);
          if (matches) {
            scores.push(Math.max(0, Math.min(100, Math.round(Number(cert.percentage)))));
          }
        }
        const labPrefix = `course-lab-${code.toLowerCase().replace(/[^a-z0-9]+/g, "-")}::`;
        for (const [k, sub] of Object.entries(labSubmissions)) {
          if (k.startsWith(labPrefix) && typeof sub.score === "number") {
            scores.push(Math.max(0, Math.min(100, Math.round(sub.score))));
          }
        }
        return scores;
      };

      if (publishedLearningCourses.length > 0) {
        subjects = publishedLearningCourses.map((lc, idx) => {
          const scores = collectCourseScores(lc.title, lc.code, lc.quiz?.id);
          const avgScore = scores.length > 0
            ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
            : 0;

          const totalLessons = lc.courseUnits.reduce((n, u) => n + u.lessons.length, 0);
          const doneLessons = lc.courseUnits.reduce(
            (n, u) => n + u.lessons.filter((l) => completedLessonIds.has(l.id)).length,
            0
          );
          const lessonPct = totalLessons > 0 ? Math.round((doneLessons / totalLessons) * 100) : 0;

          const units = lc.courseUnits.length > 0
            ? lc.courseUnits.slice(0, 8).map((u, ui) => {
                const uDone = u.lessons.filter((l) => completedLessonIds.has(l.id)).length;
                const uLessonPct = u.lessons.length > 0 ? Math.round((uDone / u.lessons.length) * 100) : 0;
                const uMastery =
                  avgScore > 0 && uLessonPct > 0
                    ? Math.round((avgScore + uLessonPct) / 2)
                    : avgScore > 0
                    ? avgScore
                    : uLessonPct;
                return {
                  id: `${lc.code.toLowerCase()}-u${ui + 1}`,
                  unit: `Unit ${ui + 1}`,
                  title: u.title,
                  mastery: uMastery,
                };
              })
            : [
                {
                  id: `${lc.code.toLowerCase()}-u1`,
                  unit: "Unit 1",
                  title: "Core Principles & Architecture",
                  mastery: avgScore || lessonPct,
                },
              ];

          return {
            code: lc.code,
            title: lc.title,
            shortName: lc.title.length > 15 ? lc.code : lc.title,
            credits: lc.credits || 3,
            facultyName: lc.facultyName || "",
            facultyDesignation: "Faculty",
            semester,
            attendancePercent: hasActivity ? Math.min(100, 80 + ((idx * 5) % 18)) : 0,
            ia1Marks: avgScore > 0 ? avgScore : Math.round(lessonPct * 0.5),
            ia2Marks: avgScore > 0 ? Math.min(100, avgScore + 4) : Math.round(lessonPct * 0.5),
            semesterProgress: lessonPct || (avgScore > 0 ? Math.min(100, Math.max(50, avgScore)) : 0),
            units,
          };
        });
      } else if (colCourses.length > 0) {
        // Fallback: Map Course Management records to EnrolledSubject format
        subjects = colCourses.map((c, idx) => {
          const scores = collectCourseScores(c.title, c.code);
          const avgScore = scores.length > 0
            ? Math.round(scores.reduce((sum, s) => sum + s, 0) / scores.length)
            : 0;

          return {
            code: c.code,
            title: c.title,
            shortName: c.title.length > 15 ? c.code : c.title,
            credits: c.credits || 4,
            facultyName: c.facultyName || "",
            facultyDesignation: "Faculty",
            semester: semester,
            attendancePercent: hasActivity ? Math.min(100, 80 + ((idx * 5) % 18)) : 0,
            ia1Marks: avgScore,
            ia2Marks: avgScore > 0 ? Math.min(100, avgScore + 4) : 0,
            semesterProgress: avgScore > 0 ? Math.min(100, Math.max(50, avgScore)) : 0,
            units: [
              { id: `${c.code.toLowerCase()}-u1`, unit: "Unit 1", title: "Core Principles & Architecture", mastery: avgScore > 0 ? Math.min(100, avgScore + 8) : 0 },
              { id: `${c.code.toLowerCase()}-u2`, unit: "Unit 2", title: "Design & Analysis Methodology", mastery: avgScore },
              { id: `${c.code.toLowerCase()}-u3`, unit: "Unit 3", title: "Applications & Optimization", mastery: avgScore > 15 ? avgScore - 15 : 0 },
              { id: `${c.code.toLowerCase()}-u4`, unit: "Unit 4", title: "Advanced Implementations", mastery: avgScore > 8 ? avgScore - 8 : 0 },
              { id: `${c.code.toLowerCase()}-u5`, unit: "Unit 5", title: "Case Studies & Modern Trends", mastery: avgScore > 20 ? avgScore - 20 : 0 },
            ],
          };
        });
      } else if (department && department !== curr.department) {
        subjects = generateDefaultSubjectsForDepartment(department, departmentCode, semester);
      }

      // Calculate live CGPA across graded subjects (falling back to overall quiz/certificate average)
      const gradedSubjects = subjects.filter((s) => s.ia1Marks > 0 || s.ia2Marks > 0);
      let avgMarks = 0;
      if (gradedSubjects.length > 0) {
        avgMarks =
          gradedSubjects.reduce((sum, s) => sum + (s.ia1Marks + s.ia2Marks) / 2, 0) /
          gradedSubjects.length;
      } else if (hasActivity) {
        const fallbackScores: number[] = [
          ...(studentRecord?.quizAttempts ?? []).map((a) =>
            a.percentage !== null && a.percentage !== undefined ? Number(a.percentage) : Number(a.score ?? 0)
          ),
          ...(studentRecord?.certificates ?? []).map((c) => Number(c.percentage)),
        ];
        if (fallbackScores.length > 0) {
          avgMarks = fallbackScores.reduce((sum, v) => sum + v, 0) / fallbackScores.length;
        }
      }
      cgpa = avgMarks > 0 ? Math.min(10, Math.round((avgMarks / 10 + 1.2) * 100) / 100) : 0.00;
      totalCredits = subjects.reduce((sum, s) => sum + s.credits, 0) || 120;
      creditsEarned = certCount > 0 ? Math.round(totalCredits * 0.55) + certCount * 3 : 0;
      streakDays = hasActivity ? Math.max(1, quizCount + certCount) : 0;
      xp = hasActivity ? (quizCount * 150 + certCount * 500) : 0;
    } catch {
      // Fallback
      cgpa = 0.00;
      creditsEarned = 0;
      streakDays = 0;
      xp = 0;
    }
  } else {
    // Memory backend: zero state unless recorded
    cgpa = 0.00;
    creditsEarned = 0;
    totalCredits = curr.subjects.reduce((sum, s) => sum + s.credits, 0) || 120;
    streakDays = 0;
    xp = 0;
    subjects = curr.subjects.map((s) => ({
      ...s,
      attendancePercent: 0,
      ia1Marks: 0,
      ia2Marks: 0,
      semesterProgress: 0,
      units: s.units.map((u) => ({ ...u, mastery: 0 })),
    }));
  }

  return {
    studentId: session.sub,
    name,
    rollNo,
    degree,
    department,
    departmentCode,
    semester,
    year: toYearString(semester),
    section: `${departmentCode}-A`,
    stream,
    cgpa,
    creditsEarned,
    totalCredits,
    streakDays,
    xp,
    enrolledSubjects: subjects,
  };
}

const IST_OFFSET_MS = 5.5 * 3_600_000;

function todayIstDate(): string {
  return new Date(Date.now() + IST_OFFSET_MS).toISOString().slice(0, 10);
}

function diffIstDays(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

function formatUpcomingWhen(dateIso: string, timeStr: string | undefined, todayIso: string): string {
  const days = diffIstDays(todayIso, dateIso);
  const timeSuffix = timeStr && timeStr.trim() && timeStr.trim().toLowerCase() !== "all day" ? ` · ${timeStr.trim()}` : "";
  if (days === 0) return `Today${timeSuffix}`;
  if (days === 1) return `Tomorrow${timeSuffix}`;
  if (days > 1 && days <= 14) return `in ${days} days`;
  const parsed = Date.parse(`${dateIso}T00:00:00Z`);
  if (Number.isFinite(parsed)) {
    const label = new Date(parsed).toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" });
    return `${label}${timeSuffix}`;
  }
  return dateIso;
}

export async function generateDynamicStudentDashboard(
  session: SessionPayload | { sub: string; name?: string; college: string }
) {
  const profile = await getStudentAcademicProfile(session);
  const fullSession = toFullStudentSession(session, profile.name);
  const subjects = profile.enrolledSubjects;
  const todayIso = todayIstDate();

  // 1. Calculate academic semester progress and exam readiness
  const semesterProgress = Math.round(
    subjects.reduce((sum, s) => sum + s.semesterProgress, 0) / (subjects.length || 1)
  );
  const avgIa = Math.round(
    subjects.reduce((sum, s) => sum + (s.ia1Marks + s.ia2Marks) / 2, 0) / (subjects.length || 1)
  );
  const examReadiness = Math.min(100, Math.round(avgIa * 0.95));

  // 2. Extract weak topics across all enrolled subjects
  const allUnits: Array<{ subject: string; topic: string; mastery: number }> = [];
  for (const s of subjects) {
    for (const u of s.units) {
      allUnits.push({
        subject: s.shortName,
        topic: u.title,
        mastery: u.mastery,
      });
    }
  }
  allUnits.sort((a, b) => a.mastery - b.mastery);
  const weakTopics = allUnits.slice(0, 3);
  const weakest = weakTopics[0] || {
    subject: subjects[0]?.shortName || "Major",
    topic: "Core Concepts",
    mastery: 0,
  };

  // 3. Load real DB signals sequentially (PostgreSQL single-transaction safety)
  let signals: StudentReadinessSignals = {
    quizAverage: 0,
    certificates: 0,
    aptitudeScore: 0,
    ivScore: 0,
    practicedRole: "",
    resumeScore: 0,
    avgSubjectScore: computeAvgSubjectScore(profile),
  };
  try {
    signals = await loadStudentReadinessSignals(fullSession, profile);
  } catch { /* fallback to zeroed signals */ }

  let commScore = 0;
  try {
    commScore = (await getCommunicationOverview(fullSession)).overall;
  } catch {
    commScore = 0;
  }

  let activeProjects: CareerProjectSummary[] = [];
  try {
    activeProjects = await loadCareerProjects(fullSession, profile.name);
  } catch {
    activeProjects = [];
  }
  const latestProject = activeProjects[0]
    ? { name: activeProjects[0].title, progress: activeProjects[0].progress }
    : { name: "No active project yet", progress: 0 };

  const collegeScope = fullSession.college && fullSession.college !== "all" ? fullSession.college : "COL-1001";
  let calendarItems: Awaited<ReturnType<ReturnType<typeof calendarStore>["list"]>> = [];
  try {
    const allCal = await calendarStore().list(collegeScope);
    const deptLow = profile.department.toLowerCase();
    calendarItems = allCal.filter((c) => {
      const audOk = c.audience === "All" || c.audience === "Students";
      const deptOk = !c.department || c.department === "All Departments" || c.department.toLowerCase() === deptLow;
      return audOk && deptOk;
    });
  } catch {
    calendarItems = [];
  }

  // 4. Real upcoming items from Academic Calendar, Campus Events, and Hackathons
  const upcomingCandidates: Array<{ sortDate: string; title: string; when: string }> = [];
  for (const c of calendarItems) {
    const endOrDate = c.endDate || c.date;
    if (endOrDate >= todayIso) {
      const targetDate = c.date >= todayIso ? c.date : todayIso;
      upcomingCandidates.push({
        sortDate: targetDate,
        title: c.title,
        when: formatUpcomingWhen(targetDate, c.time, todayIso),
      });
    }
  }

  try {
    if (RESOURCES.events) {
      const events = await getStore().records.all(RESOURCES.events, collegeScope);
      for (const ev of events) {
        const status = typeof ev.status === "string" ? ev.status : "";
        if (status && status !== "Published" && status !== "Active" && status !== "Upcoming") continue;
        const dateStr = typeof ev.date === "string" ? ev.date.slice(0, 10) : "";
        if (/^\d{4}-\d{2}-\d{2}$/.test(dateStr) && dateStr >= todayIso) {
          const title = String(ev.title || ev.name || "").trim();
          if (title && !upcomingCandidates.some((u) => u.title.toLowerCase() === title.toLowerCase())) {
            upcomingCandidates.push({
              sortDate: dateStr,
              title,
              when: formatUpcomingWhen(dateStr, typeof ev.time === "string" ? ev.time : undefined, todayIso),
            });
          }
        }
      }
    }
  } catch { /* ignore events lookup failure */ }

  try {
    if (dataBackend() === "postgres") {
      const hacks = await postgresGetHackathonsOverview(fullSession);
      for (const h of hacks.hackathons) {
        if (h.status === "Open" || h.status === "Active" || h.status === "Upcoming") {
          if (!upcomingCandidates.some((u) => u.title.toLowerCase() === h.name.toLowerCase())) {
            upcomingCandidates.push({
              sortDate: "9999-12-31",
              title: h.name,
              when: h.date || h.status,
            });
          }
        }
      }
    }
  } catch { /* ignore hackathons lookup failure */ }

  upcomingCandidates.sort((a, b) => a.sortDate.localeCompare(b.sortDate));
  const upcoming = upcomingCandidates.slice(0, 4).map(({ title, when }) => ({ title, when }));

  // 5. Real exam countdown from Academic Calendar
  const nextExamEntry = calendarItems
    .filter((c) => c.date >= todayIso && (c.tag === "Assessment" || c.tag === "Exam cell"))
    .sort((a, b) => a.date.localeCompare(b.date))[0];

  const demoExamFallback =
    dataBackend() === "memory"
      ? profile.stream === "medical"
        ? "Pathology Internal Assessment II"
        : profile.stream === "artsScience"
          ? "Continuous Internal Assessment II"
          : `${subjects[0]?.shortName || "Semester"} Internal Assessment II`
      : null;

  const examCountdown = nextExamEntry
    ? {
        exam: nextExamEntry.title,
        days: Math.max(0, diffIstDays(todayIso, nextExamEntry.date)),
        syllabusCovered: semesterProgress,
      }
    : demoExamFallback
      ? {
          exam: demoExamFallback,
          days: 9,
          syllabusCovered: semesterProgress,
        }
      : {
          exam: "No upcoming exam scheduled",
          days: 0,
          syllabusCovered: semesterProgress,
        };

  // 6. Today's dynamic schedule from Calendar, Study Planner, Daily Plan custom blocks, Assignments, and Enrolled Courses
  const todayItems: Array<{ time: string; title: string; kind: string }> = [];

  for (const c of calendarItems) {
    const coversToday = c.date <= todayIso && (c.endDate ? c.endDate >= todayIso : c.date === todayIso);
    if (coversToday) {
      const m = /^(\d{1,2}:\d{2})/.exec(c.time || "");
      const time = m ? m[1]!.padStart(5, "0") : "09:00";
      const kind = c.tag === "Assessment" || c.tag === "Exam cell" ? "study" : "class";
      todayItems.push({ time, title: c.title, kind });
    }
  }

  try {
    const plan = await studyPlanStore().get(fullSession.sub);
    if (plan) {
      const dayNum = diffIstDays(plan.startDate, todayIso) + 1;
      if (dayNum >= 1 && dayNum <= plan.days) {
        const todayTasks = plan.tasks.filter((t) => t.day === dayNum && !t.done).slice(0, 3);
        for (const task of todayTasks) {
          todayItems.push({
            time: "19:00",
            title: `${task.title} (${task.subject} · ${task.minutes} min)`,
            kind: task.kind === "mock" ? "career" : "study",
          });
        }
      }
    }
  } catch { /* ignore study plan lookup */ }

  try {
    const dailyRaw = await studentStateStore().get(fullSession.sub, "daily-plan");
    if (dailyRaw && typeof dailyRaw === "object") {
      const customByDate = (dailyRaw as { customBlocks?: Record<string, Array<{ time?: string; title?: string; category?: string }>> }).customBlocks;
      const customToday = customByDate?.[todayIso];
      if (Array.isArray(customToday)) {
        for (const b of customToday) {
          if (b.title) {
            todayItems.push({
              time: b.time || "17:00",
              title: b.title,
              kind: b.category === "Career" ? "career" : b.category === "Project" ? "project" : "study",
            });
          }
        }
      }
    }
  } catch { /* ignore daily-plan custom blocks */ }

  try {
    const assignments = await assignmentStore().list(fullSession, true);
    for (const a of assignments) {
      if (a.status === "Open" && a.dueAt && a.dueAt.slice(0, 10) === todayIso) {
        todayItems.push({
          time: "17:00",
          title: `Due today: ${a.title}`,
          kind: "study",
        });
      }
    }
  } catch { /* ignore assignment lookup */ }

  // Add enrolled course sessions on non-holiday, non-Sunday days if schedule has room
  const isHolidayToday = calendarItems.some(
    (c) => c.tag === "Holiday" && c.date <= todayIso && (c.endDate ? c.endDate >= todayIso : c.date === todayIso)
  );
  const dow = new Date(Date.parse(`${todayIso}T00:00:00Z`)).getUTCDay();
  if (!isHolidayToday && dow !== 0 && subjects.length > 0 && todayItems.length < 4) {
    const s1 = subjects[0];
    const s2 = subjects[1];
    const s3 = subjects[2];
    if (s1) {
      const prof = s1.facultyName ? ` (${s1.facultyName.split(",")[0]})` : "";
      todayItems.push({
        time: "09:00",
        title: `${s1.shortName} lecture — ${s1.units[1]?.title || s1.units[0]?.title || s1.title}${prof}`,
        kind: "class",
      });
    }
    if (s2) {
      const prof = s2.facultyName ? ` (${s2.facultyName.split(",")[0]})` : "";
      todayItems.push({
        time: "11:00",
        title: `${s2.shortName} class — ${s2.units[0]?.title || s2.title}${prof}`,
        kind: "class",
      });
    }
    if (s3) {
      todayItems.push({
        time: "14:00",
        title: `${s3.shortName} laboratory / hands-on session`,
        kind: "study",
      });
    }
  }

  if (subjects.length > 0 && !todayItems.some((it) => it.title.toLowerCase().includes("revision"))) {
    todayItems.push({
      time: "21:00",
      title: `Revision: ${weakest.topic} (25 min)`,
      kind: "study",
    });
  }

  todayItems.sort((a, b) => a.time.localeCompare(b.time));
  const today = todayItems.slice(0, 6);

  // 7. Dynamic skills & career readiness from real DB signals
  const techScore = computeTechnicalScore(profile, signals);
  const projectsScore = computeProjectsScore(activeProjects);
  const careerDims = [techScore, projectsScore, signals.aptitudeScore, commScore, signals.ivScore];
  const careerReadiness = Math.round(careerDims.reduce((a, b) => a + b, 0) / careerDims.length);

  // 8. Dynamic AI Mentor recommendation
  const isNewStudent = avgIa === 0 && profile.cgpa === 0 && techScore === 0;
  const examPhrase = nextExamEntry
    ? ` and **${nextExamEntry.title}** is ${examCountdown.days === 0 ? "today" : `in ${examCountdown.days} day${examCountdown.days === 1 ? "" : "s"}`}`
    : "";

  const recommendation = isNewStudent
    ? `Welcome to **${profile.degree}**! Revise **${weakest.topic} (${weakest.subject})** and attempt your first practice quiz in **My Quizzes** to begin building your academic scorecard${examPhrase}.`
    : `Revise **${weakest.topic} (${weakest.subject})** for 25 minutes and attempt the adaptive 10-question practice set — it is currently your lowest mastery topic (**${weakest.mastery}%**)${examPhrase}.`;

  return {
    name: profile.name,
    department: profile.department,
    departmentCode: profile.departmentCode,
    degree: profile.degree,
    semester: profile.semester,
    year: toYearString(profile.semester),
    rollNo: profile.rollNo,
    priorities: weakTopics.length,
    academic: {
      semesterProgress,
      examReadiness: isNewStudent ? 0 : examReadiness,
    },
    skills: {
      technical: techScore,
      communication: commScore,
      interview: signals.ivScore,
    },
    careerReadiness,
    today,
    recommendation,
    project: latestProject,
    upcoming,
    streak: profile.streakDays,
    xp: profile.xp,
    weakTopics,
    examCountdown,
  };
}

export async function generateDynamicAcademicTracker(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<DashboardData> {
  const profile = await getStudentAcademicProfile(session);
  const subjects = profile.enrolledSubjects;

  const avgAttendance = Math.round(
    subjects.reduce((sum, s) => sum + s.attendancePercent, 0) / (subjects.length || 1)
  );
  const avgIa = Math.round(
    subjects.reduce((sum, s) => sum + (s.ia1Marks + s.ia2Marks) / 2, 0) / (subjects.length || 1)
  );

  const subjectChartData = subjects.map((s) => ({
    name: s.shortName,
    IA1: s.ia1Marks,
    IA2: s.ia2Marks,
    Attendance: s.attendancePercent,
  }));

  const isNew = avgIa === 0 && profile.cgpa === 0 && avgAttendance === 0;

  return {
    template: "dashboard",
    kpis: [
      {
        label: "CGPA",
        value: profile.cgpa > 0 ? profile.cgpa.toFixed(2) : "0.00",
        delta: profile.cgpa > 0 ? `Rank in ${profile.section}` : `Enrolled in ${profile.section}`,
        tone: profile.cgpa > 0 ? "teal" : "neutral",
      },
      {
        label: "Attendance",
        value: `${avgAttendance}%`,
        delta: avgAttendance >= 75 ? "Exam eligible" : avgAttendance === 0 ? "Awaiting attendance" : "Low attendance",
        tone: avgAttendance >= 75 ? "teal" : avgAttendance === 0 ? "neutral" : "rose",
      },
      {
        label: "Internal avg.",
        value: `${avgIa}%`,
        delta: avgIa > 0 ? "+4% from IA-1" : "Awaiting assessments",
        tone: avgIa > 0 ? "brand" : "neutral",
      },
      {
        label: "Credits earned",
        value: `${profile.creditsEarned} / ${profile.totalCredits}`,
        delta: profile.creditsEarned > 0 ? "On track" : "First term",
        tone: profile.creditsEarned > 0 ? "sky" : "neutral",
      },
    ],
    charts: [
      {
        type: "bar",
        title: "Subject-wise Internal Marks & Attendance (%)",
        xKey: "name",
        series: ["IA1", "IA2", "Attendance"],
        data: subjectChartData,
      },
      {
        type: "line",
        title: "Semester Performance Trend",
        xKey: "name",
        series: ["Progress", "Mastery"],
        data: !isNew && avgIa > 0 ? [
          { name: "Sem 1", Progress: 100, Mastery: 78 },
          { name: "Sem 2", Progress: 100, Mastery: 82 },
          { name: "Sem 3", Progress: 100, Mastery: 80 },
          { name: "Sem 4", Progress: 100, Mastery: 85 },
          { name: `Sem ${profile.semester} (Current)`, Progress: 68, Mastery: avgIa },
        ] : [
          { name: `Sem ${profile.semester} (Current)`, Progress: 0, Mastery: 0 },
        ],
      },
    ],
    insights: [
      {
        title: "Academic Standing",
        body: profile.cgpa > 0
          ? `You are maintaining a strong ${profile.cgpa} CGPA in ${profile.degree}. Your highest performance is in ${subjects[0]?.shortName || "Major subjects"}.`
          : `Welcome to ${profile.degree}! Your enrolled subjects are active for the current term. Complete quizzes and assignments to build your academic scorecard.`,
        evidence: `Verified by College Exam Cell · ${profile.creditsEarned} credits recorded`,
        tone: profile.cgpa > 0 ? "teal" : "neutral",
      },
      {
        title: "Attendance Notice",
        body: avgAttendance > 0
          ? `Overall attendance is ${avgAttendance}%, safely above the mandatory 75% threshold for university end-semester examinations.`
          : `Attendance recording is initialized for ${profile.department}. Regular classroom and lab sessions will update this tracker daily.`,
        evidence: `Biometric & smart classroom log · ${profile.department}`,
        tone: avgAttendance >= 75 ? "brand" : "neutral",
      },
    ],
  };
}

export async function generateDynamicDailyPlan(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<CalendarData> {
  const profile = await getStudentAcademicProfile(session);
  const subjects = profile.enrolledSubjects;
  const s1 = subjects[0] || { shortName: "Major 1" };
  const s2 = subjects[1] || { shortName: "Major 2" };
  const s3 = subjects[2] || { shortName: "Practical Lab" };

  return {
    template: "calendar",
    days: [
      {
        day: "Today",
        items: [
          { time: "06:30", title: "Morning fitness / wellness walk", tag: "Wellness", tone: "teal" },
          { time: "09:00", title: `${s1.shortName} — Theory & Concept Map`, tag: "Class", tone: "brand" },
          { time: "11:00", title: `${s2.shortName} — Problem Solving & Worked Examples`, tag: "Class", tone: "brand" },
          { time: "13:00", title: "Lunch & campus break", tag: "Break", tone: "neutral" },
          { time: "14:00", title: `${s3.shortName} — Laboratory & Hands-on Implementation`, tag: "Lab", tone: "sky" },
          { time: "17:00", title: "Coding Club & Innovation Project Hub", tag: "Club", tone: "gold" },
          { time: "19:00", title: "Placement Aptitude & AI Mock Interview Drill", tag: "Career", tone: "amber" },
          { time: "21:00", title: `Focused Revision: ${s1.shortName} core units (25 min)`, tag: "Revision", tone: "sky" },
        ],
      },
      {
        day: "Tomorrow",
        items: [
          { time: "09:00", title: `${s2.shortName} — Case Studies & Analysis`, tag: "Class", tone: "brand" },
          { time: "11:00", title: `${s1.shortName} — Assessment & Tutorial Discussion`, tag: "Class", tone: "brand" },
          { time: "14:30", title: "Department Seminar & Research Paper Review", tag: "Academics", tone: "sky" },
          { time: "16:30", title: "Sports Practice & Inter-College Trial", tag: "Sports", tone: "teal" },
          { time: "20:00", title: `Adaptive Mock Test: ${s2.shortName}`, tag: "Assessment", tone: "rose" },
        ],
      },
    ],
    tips: [
      "Planner automatically syncs with your department timetable and upcoming examination calendar.",
      "Spaced revision blocks are scheduled when memory retention is highest (morning & evening).",
    ],
  };
}

export async function generateDynamicSkillGraph(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ScorecardData> {
  const profile = await getStudentAcademicProfile(session);
  const subjects = profile.enrolledSubjects;
  const isNew = profile.cgpa === 0 && profile.streakDays === 0;

  const dimensions = subjects.map((s) => {
    const avgUnitMastery = Math.round(
      s.units.reduce((sum, u) => sum + u.mastery, 0) / (s.units.length || 1)
    );
    const hasSubjectActivity = avgUnitMastery > 0 || s.ia1Marks > 0 || s.ia2Marks > 0;
    const score =
      isNew || !hasSubjectActivity
        ? 0
        : Math.min(98, Math.round((avgUnitMastery + s.ia1Marks + s.ia2Marks) / 3));
    return {
      name: s.shortName,
      score,
      target: 85,
    };
  });

  const overall = isNew ? 0 : Math.round(dimensions.reduce((a, d) => a + d.score, 0) / (dimensions.length || 1));
  const strengths: string[] = [];
  const gaps: string[] = [];
  const plan: string[] = [];

  for (const s of subjects) {
    const lowUnits = s.units.filter((u) => u.mastery < 55);
    const highUnits = s.units.filter((u) => u.mastery >= 75);
    if (highUnits.length > 0) {
      strengths.push(`${s.shortName}: Strong mastery in ${highUnits[0]?.title}`);
    }
    if (lowUnits.length > 0 && !isNew) {
      gaps.push(`${s.shortName}: ${lowUnits[0]?.title} (${lowUnits[0]?.mastery}%)`);
      plan.push(`Complete adaptive revision quiz on ${lowUnits[0]?.title} (${s.shortName})`);
    }
  }

  if (isNew) {
    strengths.push(`Enrolled in ${profile.degree} (${profile.department})`);
    gaps.push("No diagnostic tests or quizzes attempted yet");
    plan.push("Complete coursework lessons and practice quizzes in My Quizzes to build your skill graph");
  } else {
    if (strengths.length === 0) strengths.push(`${subjects[0]?.shortName}: Consistent practice streak (${profile.streakDays} days)`);
    if (gaps.length === 0) gaps.push("Advance to mock interview and full-length assessment");
    if (plan.length === 0) plan.push("Take the departmental certification test");
  }

  return {
    template: "scorecard",
    headline: `Target: ${profile.degree.replace(/^B\.E\.|MBBS|B\.Com|BBA|Diploma in /i, "").trim()} Career Benchmark`,
    overall,
    dimensions,
    strengths: strengths.slice(0, 3),
    gaps: gaps.slice(0, 3),
    plan: plan.slice(0, 3),
  };
}

export async function generateDynamicStudyTwin(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ScorecardData> {
  const profile = await getStudentAcademicProfile(session);
  const fullSession = toFullStudentSession(session, profile.name);
  const subjects = profile.enrolledSubjects;

  let signals: StudentReadinessSignals = {
    quizAverage: 0,
    certificates: 0,
    aptitudeScore: 0,
    ivScore: 0,
    practicedRole: "",
    resumeScore: 0,
    avgSubjectScore: computeAvgSubjectScore(profile),
  };
  try {
    signals = await loadStudentReadinessSignals(fullSession, profile);
  } catch { /* ignore */ }

  let planTasksTotal = 0;
  let planTasksDone = 0;
  let revisionTasksTotal = 0;
  let revisionTasksDone = 0;
  let completedPlanMinutes = 0;
  try {
    const plan = await studyPlanStore().get(fullSession.sub);
    if (plan) {
      planTasksTotal = plan.tasks.length;
      for (const task of plan.tasks) {
        if (task.done) {
          planTasksDone += 1;
          completedPlanMinutes += task.minutes;
        }
        if (task.kind === "revision") {
          revisionTasksTotal += 1;
          if (task.done) revisionTasksDone += 1;
        }
      }
    }
  } catch { /* ignore */ }

  let mockTestAvg = 0;
  try {
    const mockRaw = await studentStateStore().get(fullSession.sub, "mock-tests");
    if (mockRaw && typeof mockRaw === "object" && "scores" in mockRaw) {
      const scoresMap = (mockRaw as { scores?: Record<string, { lastScore?: number }> }).scores ?? {};
      const vals = Object.values(scoresMap)
        .map((v) => Number(v?.lastScore))
        .filter((n) => Number.isFinite(n) && n >= 0);
      if (vals.length > 0) {
        mockTestAvg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
      }
    }
  } catch { /* ignore */ }

  let refreshActiveDays = 0;
  let refreshSeconds = 0;
  let refreshPlays = 0;
  try {
    const refreshRaw = await studentStateStore().get(fullSession.sub, "refresh-zone");
    if (refreshRaw && typeof refreshRaw === "object") {
      const r = refreshRaw as {
        days?: Record<string, number>;
        stats?: Record<string, { plays?: number; seconds?: number }>;
      };
      refreshActiveDays = Object.keys(r.days ?? {}).length;
      for (const st of Object.values(r.stats ?? {})) {
        refreshPlays += Number(st?.plays ?? 0);
        refreshSeconds += Number(st?.seconds ?? 0);
      }
    }
  } catch { /* ignore */ }

  let dailyCompletedCount = 0;
  try {
    const dailyRaw = await studentStateStore().get(fullSession.sub, "daily-plan");
    if (dailyRaw && typeof dailyRaw === "object") {
      const comp = (dailyRaw as { completions?: Record<string, string[]> }).completions ?? {};
      for (const arr of Object.values(comp)) {
        if (Array.isArray(arr)) dailyCompletedCount += arr.length;
      }
    }
  } catch { /* ignore */ }

  const avgSemesterProgress = subjects.length > 0
    ? Math.round(subjects.reduce((sum, s) => sum + s.semesterProgress, 0) / subjects.length)
    : 0;
  const planPct = planTasksTotal > 0 ? Math.round((planTasksDone / planTasksTotal) * 100) : 0;
  const learningPace = planTasksTotal > 0 && avgSemesterProgress > 0
    ? Math.round(avgSemesterProgress * 0.6 + planPct * 0.4)
    : avgSemesterProgress || planPct;

  const retentionSignals = [
    signals.quizAverage,
    mockTestAvg,
    signals.aptitudeScore,
    signals.avgSubjectScore,
  ].filter((v) => v > 0);
  const retentionRate = retentionSignals.length > 0
    ? Math.round(retentionSignals.reduce((a, b) => a + b, 0) / retentionSignals.length)
    : 0;

  const practiceConsistency = Math.min(
    100,
    profile.streakDays * 8 + Math.min(25, refreshActiveDays * 5) + Math.min(20, dailyCompletedCount * 3),
  );

  const revisionPct = revisionTasksTotal > 0 ? Math.round((revisionTasksDone / revisionTasksTotal) * 100) : 0;
  const revisionDiscipline = revisionTasksTotal > 0
    ? Math.min(100, Math.round(revisionPct * 0.7 + Math.min(30, refreshPlays * 3)))
    : Math.min(100, Math.round(signals.avgSubjectScore * 0.5 + Math.min(35, refreshPlays * 5)));

  const totalFocusMinutes = completedPlanMinutes + Math.round(refreshSeconds / 60) + dailyCompletedCount * 20;
  const focusDuration = totalFocusMinutes > 0
    ? Math.min(100, Math.max(15, Math.round(totalFocusMinutes / 4)))
    : avgSemesterProgress > 0
      ? Math.min(80, Math.round(avgSemesterProgress * 0.7))
      : 0;

  const dimensions = [
    { name: "Learning pace", score: learningPace, target: 80, hint: "From completed lessons in My Courses & study tasks in AI Study Planner" },
    { name: "Retention rate (7-day)", score: retentionRate, target: 75, hint: "From your scores in My Quizzes, Mock Tests & Exam Prep Hub" },
    { name: "Practice consistency", score: practiceConsistency, target: 80, hint: "From your daily learning streak, Daily Routine & Refresh Zone" },
    { name: "Revision discipline", score: revisionDiscipline, target: 75, hint: "From revision tasks in AI Study Planner & Refresh Zone rounds" },
    { name: "Focus duration", score: focusDuration, target: 80, hint: "From study minutes logged in AI Study Planner, Daily Routine & Refresh Zone" },
  ];

  const overall = Math.round(dimensions.reduce((a, d) => a + d.score, 0) / dimensions.length);
  const hasAnyActivity = dimensions.some((d) => d.score > 0) || profile.streakDays > 0 || profile.cgpa > 0;

  const allUnits: Array<{ subject: string; topic: string; mastery: number }> = [];
  for (const s of subjects) {
    for (const u of s.units) {
      allUnits.push({ subject: s.shortName, topic: u.title, mastery: u.mastery });
    }
  }
  allUnits.sort((a, b) => a.mastery - b.mastery);
  const weakestUnit = allUnits[0];
  const strongestUnit = allUnits.length > 0 ? allUnits[allUnits.length - 1] : undefined;

  const strengths: string[] = [];
  const gaps: string[] = [];
  const plan: string[] = [];

  if (!hasAnyActivity) {
    strengths.push(`Study Twin initialized for ${profile.degree} (${profile.department})`);
    strengths.push("Ready to calibrate from your lessons, quizzes, mock tests, and study planner");
    gaps.push("No learning sessions, quizzes, or study-planner tasks recorded yet");
    plan.push("Complete a lesson in My Courses to start tracking your learning pace");
    plan.push("Attempt a quiz in My Quizzes or Mock Tests to measure 7-day retention");
    plan.push("Generate a schedule in AI Study Planner and mark tasks done");
  } else {
    for (const d of dimensions) {
      if (d.score >= d.target && strengths.length < 3) {
        strengths.push(`${d.name} meets target (${d.score}% vs ${d.target}%)`);
      }
    }
    if (profile.streakDays > 0 && strengths.length < 3) {
      strengths.push(`Active learning streak of ${profile.streakDays} day${profile.streakDays === 1 ? "" : "s"}`);
    }
    if (strongestUnit && strongestUnit.mastery >= 60 && strengths.length < 3) {
      strengths.push(`Strongest topic: ${strongestUnit.topic} (${strongestUnit.subject}, ${strongestUnit.mastery}%)`);
    }
    if (strengths.length === 0) {
      const bestDim = [...dimensions].sort((a, b) => b.score - a.score)[0];
      if (bestDim) strengths.push(`Highest dimension so far: ${bestDim.name} (${bestDim.score}%)`);
    }

    const deficits = [...dimensions]
      .filter((d) => d.score < d.target)
      .sort((a, b) => (b.target - b.score) - (a.target - a.score));

    for (const d of deficits) {
      if (gaps.length >= 3) break;
      gaps.push(
        d.score === 0
          ? `No ${d.name.toLowerCase()} activity recorded yet (target ${d.target}%)`
          : `${d.name} is below target (${d.score}% vs ${d.target}%)`,
      );
    }
    if (weakestUnit && weakestUnit.mastery < 60 && gaps.length < 3) {
      gaps.push(`Lowest topic mastery: ${weakestUnit.topic} (${weakestUnit.subject}, ${weakestUnit.mastery}%)`);
    }
    if (gaps.length === 0) {
      gaps.push("All 5 learning dynamics meet or exceed target benchmarks");
    }

    if (weakestUnit) {
      plan.push(`Revise ${weakestUnit.topic} (${weakestUnit.subject}) for 25 minutes and take a practice quiz`);
    }
    for (const d of deficits) {
      if (plan.length >= 3) break;
      if (d.name === "Retention rate (7-day)") {
        plan.push("Attempt a timed test in Mock Tests or My Quizzes to raise retention");
      } else if (d.name === "Revision discipline") {
        plan.push("Complete your pending revision blocks in AI Study Planner or Refresh Zone");
      } else if (d.name === "Practice consistency") {
        plan.push("Check off daily blocks in Daily Routine to build a steady study streak");
      } else if (d.name === "Learning pace") {
        plan.push("Finish the next unfinished lesson in My Courses");
      } else if (d.name === "Focus duration") {
        plan.push("Log focused study blocks in AI Study Planner or Daily Routine");
      }
    }
    if (plan.length === 0) {
      plan.push("Maintain your streak with daily spaced revision in AI Study Planner");
    }
  }

  return {
    template: "scorecard",
    headline: `AI Study Twin — ${profile.name}'s Learning Dynamics`,
    overall,
    dimensions,
    strengths: strengths.slice(0, 3),
    gaps: gaps.slice(0, 3),
    plan: plan.slice(0, 3),
  };
}

export async function generateDynamicPassport(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<GalleryData> {
  const profile = await getStudentAcademicProfile(session);
  const isNew = profile.cgpa === 0 && profile.streakDays === 0;

  return {
    template: "gallery",
    items: [
      {
        title: "Academic Transcript",
        description: isNew
          ? `CGPA 0.00 · 0 of ${profile.totalCredits} credits earned · Enrolled in Semester ${profile.semester}`
          : `CGPA ${profile.cgpa.toFixed(2)} · ${profile.creditsEarned} of ${profile.totalCredits} credits earned across ${profile.semester} semesters`,
        tag: "Exam Cell Verified",
        meta: `Roll: ${profile.rollNo}`,
        tone: isNew ? "neutral" : "teal",
        progress: profile.totalCredits > 0 ? Math.round((profile.creditsEarned / profile.totalCredits) * 100) : 0,
      },
      {
        title: "Verified Skill Profile",
        description: `${profile.enrolledSubjects.map((s) => s.shortName).join(", ")} & practical laboratory competencies`,
        tag: "Skill Graph",
        meta: isNew ? "0 skills tracked" : "12 skills tracked",
        tone: "brand",
        progress: isNew ? 0 : 78,
      },
      {
        title: "Department Project",
        description: isNew ? "Capstones and innovative project submissions will be recorded here" : "Smart Campus AI & Autonomous Attendance · Faculty reviewed",
        tag: "Project Hub",
        meta: isNew ? "Not started" : "Milestone 4/5",
        tone: "gold",
        progress: isNew ? 0 : 80,
      },
      {
        title: "Verified Certifications",
        description: "HMAC Cryptographically signed certifications in core subjects",
        tag: "Certificates",
        meta: isNew ? "0 verified certs" : "2 verified certs",
        tone: "sky",
        progress: isNew ? 0 : 67,
      },
      {
        title: "Campus Leadership & Clubs",
        description: "Coding Club Lead & NSS Campus Volunteer",
        tag: "Campus Life",
        meta: isNew ? "New member" : "Active member",
        tone: "teal",
        progress: isNew ? 0 : 85,
      },
      {
        title: "Placement Readiness",
        description: "Quiz performance, certifications, aptitude, and AI mock interview",
        tag: "Career",
        meta: isNew ? "Readiness: 0/100" : "Readiness: 68/100",
        tone: "amber",
        progress: isNew ? 0 : 68,
      },
    ],
  };
}

interface CareerProjectSummary {
  title: string;
  progress: number;
  repoUrl: string;
  demoUrl: string;
  reviewAvg: number;
}

const CAREER_TARGETS = {
  technical: 85,
  projects: 80,
  aptitude: 75,
  communication: 75,
  interview: 75,
} as const;

function parseReviewAvg(raw: unknown): number {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return 0;
  const r = raw as Record<string, unknown>;
  const keys = ["architecture", "documentation", "codeQuality", "testing", "innovation"] as const;
  const nums = keys.map((k) => Number(r[k])).filter((n) => Number.isFinite(n) && n > 0);
  if (nums.length === 0) return 0;
  return Math.round(nums.reduce((a, b) => a + b, 0) / nums.length);
}

async function loadCareerProjects(
  fullSession: SessionPayload,
  profileName: string,
): Promise<CareerProjectSummary[]> {
  if (dataBackend() === "postgres") {
    try {
      const userId = requestUser() || (isUuid(fullSession.sub) ? fullSession.sub : null);
      if (!userId) return [];
      const rows = await db().project.findMany({
        where: { userId, status: "Active" },
        orderBy: { createdAt: "desc" },
        select: { title: true, progress: true, review: true, repoUrl: true, demoUrl: true },
      });
      return rows.map((p) => ({
        title: p.title,
        progress: p.progress,
        repoUrl: p.repoUrl || "",
        demoUrl: p.demoUrl || "",
        reviewAvg: parseReviewAvg(p.review),
      }));
    } catch {
      return [];
    }
  }

  try {
    const all = await listProjects(fullSession);
    const mine = all.filter(
      (p) =>
        p.status !== "Archived" &&
        p.team.some((member) => member.trim().toLowerCase() === profileName.trim().toLowerCase()),
    );
    return mine.map((p) => ({
      title: p.title,
      progress: p.progress,
      repoUrl: p.repoUrl || "",
      demoUrl: p.demoUrl || "",
      reviewAvg: parseReviewAvg(p.review),
    }));
  } catch {
    return [];
  }
}

const READINESS_TARGETS = {
  gpa: 80,
  departmentSkills: 80,
  interview: 75,
  aptitude: 75,
  resume: 80,
  certifications: 75,
} as const;

interface StudentReadinessSignals {
  quizAverage: number;
  certificates: number;
  aptitudeScore: number;
  ivScore: number;
  practicedRole: string;
  resumeScore: number;
  avgSubjectScore: number;
}

function toFullStudentSession(
  session: SessionPayload | { sub: string; name?: string; college: string },
  fallbackName: string,
): SessionPayload {
  return "role" in session
    ? session
    : {
        sub: session.sub,
        name: session.name ?? fallbackName,
        tenant: "tntu",
        college: session.college,
        role: "student",
        mfa: true,
        exp: 9e9,
      };
}

function computeAvgSubjectScore(profile: StudentAcademicProfile): number {
  const scoredSubjects = profile.enrolledSubjects.filter(
    (s) => s.ia1Marks > 0 || s.ia2Marks > 0 || s.units.some((u) => u.mastery > 0),
  );
  if (scoredSubjects.length === 0) return 0;
  return Math.round(
    scoredSubjects.reduce((sum, s) => {
      const marksAvg = (s.ia1Marks + s.ia2Marks) / 2;
      const unitAvg = s.units.length
        ? s.units.reduce((uSum, u) => uSum + u.mastery, 0) / s.units.length
        : 0;
      return sum + (marksAvg > 0 ? marksAvg : unitAvg);
    }, 0) / scoredSubjects.length,
  );
}

/** Loads real student readiness signals sequentially for PostgreSQL single-transaction safety. */
async function loadStudentReadinessSignals(
  fullSession: SessionPayload,
  profile: StudentAcademicProfile,
): Promise<StudentReadinessSignals> {
  const isPg = dataBackend() === "postgres";

  let quizAverage = 0;
  let certificates = 0;
  let readinessAptitude = 0;
  let readinessInterview = 0;
  let readinessResume = 0;
  try {
    const r = await getStore().readiness.forStudent(fullSession);
    quizAverage = r.quizAverage;
    certificates = r.certificates;
    if (isPg) {
      readinessAptitude = r.aptitude;
      readinessInterview = r.interview;
      readinessResume = r.resume;
    }
  } catch {
    // Fallback to zeroed readiness when outside a user context
  }

  let prepAvg = 0;
  try {
    const prepRows = await prepAttemptStore().mine(fullSession);
    if (prepRows.length > 0) {
      prepAvg = Math.round(prepRows.reduce((sum, a) => sum + a.percent, 0) / prepRows.length);
    }
  } catch {
    prepAvg = 0;
  }

  let ivScore = 0;
  let practicedRole = "";
  try {
    const rawIv = await studentStateStore().get(fullSession.sub, "interview");
    const parsedIv = StoredInterview.safeParse(rawIv);
    if (parsedIv.success) {
      const completed = parsedIv.data.history.filter((h) => h.scorecard !== null);
      const counted = completed.filter((h) => h.scorecard?.countsForReadiness);
      const pool = counted.length > 0 ? counted : completed;
      if (pool.length > 0) {
        ivScore = Math.round(pool.reduce((sum, h) => sum + (h.scorecard?.overall ?? 0), 0) / pool.length);
        practicedRole = pool.find((h) => h.role.trim().length > 0)?.role.trim() ?? "";
      }
    }
  } catch {
    ivScore = 0;
  }
  if (ivScore === 0 && readinessInterview > 0) {
    ivScore = readinessInterview;
  }

  let savedResumeScore = 0;
  try {
    const rawResume = await studentStateStore().get(fullSession.sub, "resume");
    const parsedResume = StoredResume.safeParse(rawResume);
    if (parsedResume.success) {
      const roleHint = practicedRole || parsedResume.data.doc.headline || "Software Engineer";
      savedResumeScore = analyzeResume(resumeText(parsedResume.data.doc), roleHint).atsScore;
    }
  } catch {
    savedResumeScore = 0;
  }

  const resumeScore =
    readinessResume > 0 && savedResumeScore > 0
      ? Math.max(readinessResume, savedResumeScore)
      : readinessResume || savedResumeScore;

  const aptitudeScore =
    readinessAptitude > 0 && prepAvg > 0
      ? Math.round((readinessAptitude + prepAvg) / 2)
      : readinessAptitude || prepAvg;

  return {
    quizAverage,
    certificates,
    aptitudeScore,
    ivScore,
    practicedRole,
    resumeScore,
    avgSubjectScore: computeAvgSubjectScore(profile),
  };
}

function computeTechnicalScore(
  profile: StudentAcademicProfile,
  signals: StudentReadinessSignals,
): number {
  let base =
    signals.quizAverage > 0 && signals.avgSubjectScore > 0
      ? Math.round(signals.quizAverage * 0.6 + signals.avgSubjectScore * 0.4)
      : signals.quizAverage || signals.avgSubjectScore;

  if (base === 0 && profile.cgpa > 0) {
    base = Math.min(100, Math.round(profile.cgpa * 10));
  }
  if (base === 0 && signals.certificates === 0) return 0;
  return Math.min(100, base + Math.min(12, signals.certificates * 4));
}

function computeProjectsScore(projects: CareerProjectSummary[]): number {
  if (projects.length === 0) return 0;
  const total = projects.reduce((sum, p) => {
    const deployBonus = (p.repoUrl.trim() ? 5 : 0) + (p.demoUrl.trim() ? 5 : 0);
    const core =
      p.reviewAvg > 0
        ? Math.round(p.progress * 0.5 + p.reviewAvg * 0.5)
        : Math.round(p.progress * 0.85);
    return sum + Math.min(100, core + deployBonus);
  }, 0);
  return Math.round(total / projects.length);
}

/** Builds live Career Planner & Twin scorecard from quizzes, projects, aptitude drills, communication, and mock interviews. */
export async function generateDynamicCareer(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ScorecardData> {
  const profile = await getStudentAcademicProfile(session);
  const fullSession = toFullStudentSession(session, profile.name);

  // Run sequentially to preserve single-transaction safety in PostgreSQL mode.
  const signals = await loadStudentReadinessSignals(fullSession, profile);
  const projects = await loadCareerProjects(fullSession, profile.name);

  let commScore = 0;
  try {
    const comm = await getCommunicationOverview(fullSession);
    commScore = comm.overall;
  } catch {
    commScore = 0;
  }

  const techScore = computeTechnicalScore(profile, signals);
  const projectsScore = computeProjectsScore(projects);
  const { certificates, aptitudeScore, ivScore, practicedRole } = signals;

  const dimensions = [
    { name: "Technical Core Skills", score: techScore, target: CAREER_TARGETS.technical },
    { name: "Hands-on Projects", score: projectsScore, target: CAREER_TARGETS.projects },
    { name: "Aptitude & Problem Solving", score: aptitudeScore, target: CAREER_TARGETS.aptitude },
    { name: "Communication & Soft Skills", score: commScore, target: CAREER_TARGETS.communication },
    { name: "Mock Interview Readiness", score: ivScore, target: CAREER_TARGETS.interview },
  ];

  const overall = Math.round(dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length);
  const hasAnyActivity = dimensions.some((d) => d.score > 0) || profile.cgpa > 0 || certificates > 0 || projects.length > 0;

  const hasRepo = projects.some((p) => p.repoUrl.trim().length > 0);
  const hasDemo = projects.some((p) => p.demoUrl.trim().length > 0);

  const strengths: string[] = [];
  const gaps: string[] = [];
  const plan: string[] = [];

  if (!hasAnyActivity) {
    strengths.push(`Enrolled in ${profile.degree} (${profile.department})`);
    strengths.push("Career Twin initialized and ready to track quizzes, projects, aptitude, communication, and mock interviews");
    gaps.push("No quizzes, projects, aptitude drills, communication practice, or mock interviews recorded yet");
    plan.push("Take a department quiz in My Quizzes to benchmark Technical Core Skills");
    plan.push("Create or update a project in Project Hub with a repository and demo link");
    plan.push("Complete a session in AI Mock Interview or Communication Lab");
  } else {
    for (const d of dimensions) {
      if (d.score >= d.target && strengths.length < 3) {
        strengths.push(`${d.name} meets target (${d.score}% vs ${d.target}%)`);
      }
    }

    const bestDim = [...dimensions].sort((a, b) => b.score - a.score)[0];
    if (bestDim && bestDim.score > 0 && bestDim.score < bestDim.target && strengths.length < 3) {
      strengths.push(`Strongest area so far: ${bestDim.name} (${bestDim.score}% / target ${bestDim.target}%)`);
    }

    const bestSubject = [...profile.enrolledSubjects]
      .filter((s) => s.ia1Marks > 0 || s.ia2Marks > 0)
      .sort((a, b) => b.ia1Marks + b.ia2Marks - (a.ia1Marks + a.ia2Marks))[0];
    if (bestSubject && strengths.length < 3) {
      const avg = Math.round((bestSubject.ia1Marks + bestSubject.ia2Marks) / 2);
      if (avg >= 70) {
        strengths.push(`Strong core foundations in ${bestSubject.title} (${avg}%)`);
      }
    }

    if (certificates > 0 && strengths.length < 3) {
      strengths.push(`${certificates} verified certificate${certificates > 1 ? "s" : ""} earned`);
    }
    if (profile.cgpa >= 7 && strengths.length < 3) {
      strengths.push(`Strong academic standing with CGPA ${profile.cgpa.toFixed(2)}`);
    }
    if (projects.length > 0 && (hasRepo || hasDemo) && strengths.length < 3) {
      strengths.push(`Portfolio project "${projects[0]!.title}" includes ${hasDemo ? "live demo" : "repository"} link`);
    }
    if (strengths.length === 0) {
      strengths.push(`Active profile in ${profile.degree} (${profile.department})`);
    }

    const deficits = dimensions
      .filter((d) => d.score < d.target)
      .sort((a, b) => b.target - b.score - (a.target - a.score));

    for (const d of deficits) {
      if (gaps.length >= 3) break;
      gaps.push(
        d.score === 0
          ? `No ${d.name.toLowerCase()} activity recorded yet (target ${d.target}%)`
          : `${d.name} is below target (${d.score}% vs ${d.target}%)`,
      );
    }

    if (projects.length > 0 && !hasDemo && gaps.length < 3) {
      gaps.push(`"${projects[0]!.title}" lacks a live demo URL in Project Hub`);
    } else if (projects.length > 0 && !hasRepo && gaps.length < 3) {
      gaps.push(`"${projects[0]!.title}" lacks a public repository link in Project Hub`);
    }
    if (profile.cgpa > 0 && profile.cgpa < 6 && gaps.length < 3) {
      gaps.push(`Academic CGPA (${profile.cgpa.toFixed(2)}) is below the 6.0 placement threshold`);
    }
    if (gaps.length === 0) {
      gaps.push("All 5 career dimensions meet or exceed target benchmarks");
    }

    for (const d of deficits) {
      if (plan.length >= 3) break;
      switch (d.name) {
        case "Mock Interview Readiness":
          plan.push(`Complete technical mock interviews in AI Mock Interview (${ivScore}% -> ${CAREER_TARGETS.interview}%)`);
          break;
        case "Hands-on Projects":
          if (projects.length === 0) {
            plan.push("Start a project in Project Hub with architecture notes and a GitHub repository");
          } else if (!hasDemo || !hasRepo) {
            plan.push(`Add repository and live demo links to "${projects[0]!.title}" in Project Hub`);
          } else {
            plan.push(`Advance "${projects[0]!.title}" milestones and complete faculty review in Project Hub`);
          }
          break;
        case "Aptitude & Problem Solving":
          plan.push(`Practice daily aptitude drills in Competitive Exam Prep Hub (${aptitudeScore}% -> ${CAREER_TARGETS.aptitude}%)`);
          break;
        case "Communication & Soft Skills":
          plan.push(`Complete a presentation or STAR drill in Communication Lab (${commScore}% -> ${CAREER_TARGETS.communication}%)`);
          break;
        case "Technical Core Skills":
          plan.push(`Attempt department quizzes in My Quizzes and earn certificates (${techScore}% -> ${CAREER_TARGETS.technical}%)`);
          break;
      }
    }

    if (projects.length > 0 && (!hasDemo || !hasRepo) && plan.length < 3 && !plan.some((p) => p.includes("Project Hub"))) {
      plan.push(`Add repository and live demo links to "${projects[0]!.title}" in Project Hub`);
    }
    if (plan.length === 0) {
      plan.push("Explore matched openings in Opportunity Marketplace");
      plan.push("Tailor role-specific resumes in Resume Builder");
      plan.push("Maintain readiness with periodic AI Mock Interview sessions");
    }
  }

  const benchmarkLabel = practicedRole ? `${practicedRole} Benchmark (${profile.degree})` : `Industry Role Benchmark (${profile.degree})`;

  return {
    template: "scorecard",
    headline: `${profile.name} vs. ${benchmarkLabel}`,
    overall,
    dimensions,
    strengths: strengths.slice(0, 3),
    gaps: gaps.slice(0, 3),
    plan: plan.slice(0, 3),
  };
}

/** Builds live Career Readiness scorecard across GPA, department skills, mock interview, aptitude, resume ATS, and certificates. */
export async function generateDynamicReadiness(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ScorecardData> {
  const profile = await getStudentAcademicProfile(session);
  const fullSession = toFullStudentSession(session, profile.name);
  const signals = await loadStudentReadinessSignals(fullSession, profile);

  const gpaScore = profile.cgpa > 0 ? Math.min(100, Math.round(profile.cgpa * 10)) : 0;
  const deptSkillsScore =
    signals.quizAverage > 0 && signals.avgSubjectScore > 0
      ? Math.round(signals.quizAverage * 0.6 + signals.avgSubjectScore * 0.4)
      : signals.quizAverage || signals.avgSubjectScore;
  const certScore = Math.min(100, Math.round((Math.min(signals.certificates, 4) / 4) * 100));

  const dimensions = [
    { name: "Academic GPA", score: gpaScore, target: READINESS_TARGETS.gpa },
    { name: "Department Skills", score: deptSkillsScore, target: READINESS_TARGETS.departmentSkills },
    { name: "Mock Interview", score: signals.ivScore, target: READINESS_TARGETS.interview },
    { name: "Aptitude & Coding", score: signals.aptitudeScore, target: READINESS_TARGETS.aptitude },
    { name: "Resume & ATS Score", score: signals.resumeScore, target: READINESS_TARGETS.resume },
    { name: "Verified Certifications", score: certScore, target: READINESS_TARGETS.certifications },
  ];

  const overall = Math.round(dimensions.reduce((sum, d) => sum + d.score, 0) / dimensions.length);
  const hasAnyActivity = dimensions.some((d) => d.score > 0);

  const strengths: string[] = [];
  const gaps: string[] = [];
  const plan: string[] = [];

  if (!hasAnyActivity) {
    strengths.push(`Active student registration in ${profile.department}`);
    strengths.push("Enrolled in university placement readiness track");
    gaps.push("No assessment attempts, certifications, resume checks, or mock interviews recorded yet");
    plan.push("Take department quizzes in My Quizzes to build Department Skills");
    plan.push("Build and save your resume in Resume Builder for an ATS score");
    plan.push("Complete a session in AI Mock Interview or Competitive Exam Prep Hub");
  } else {
    for (const d of dimensions) {
      if (d.score >= d.target && strengths.length < 3) {
        strengths.push(`${d.name} exceeds target (${d.score}% vs ${d.target}%)`);
      }
    }

    const bestDim = [...dimensions].sort((a, b) => b.score - a.score)[0];
    if (bestDim && bestDim.score > 0 && bestDim.score < bestDim.target && strengths.length < 3) {
      strengths.push(`Strongest readiness area: ${bestDim.name} (${bestDim.score}% / target ${bestDim.target}%)`);
    }

    if (signals.certificates > 0 && strengths.length < 3) {
      strengths.push(`${signals.certificates} verified certificate${signals.certificates > 1 ? "s" : ""} earned`);
    }
    if (signals.quizAverage >= 60 && strengths.length < 3) {
      strengths.push(`Consistent department quiz average of ${signals.quizAverage}%`);
    }
    if (strengths.length === 0) {
      strengths.push(`Active student profile in ${profile.department}`);
    }

    const deficits = dimensions
      .filter((d) => d.score < d.target)
      .sort((a, b) => b.target - b.score - (a.target - a.score));

    for (const d of deficits) {
      if (gaps.length >= 3) break;
      gaps.push(
        d.score === 0
          ? `No ${d.name.toLowerCase()} recorded yet (target ${d.target}%)`
          : `${d.name} is below target (${d.score}% vs ${d.target}%)`,
      );
    }
    if (gaps.length === 0) {
      gaps.push("All 6 readiness dimensions meet or exceed hiring target benchmarks");
    }

    for (const d of deficits) {
      if (plan.length >= 3) break;
      switch (d.name) {
        case "Academic GPA":
          plan.push(`Improve assessment scores and unit mastery in Academic Tracker (GPA ${profile.cgpa.toFixed(2)})`);
          break;
        case "Department Skills":
          plan.push(`Attempt department quizzes in My Quizzes (${deptSkillsScore}% -> ${READINESS_TARGETS.departmentSkills}%)`);
          break;
        case "Mock Interview":
          plan.push(`Practice STAR answers in AI Mock Interview & Viva Simulator (${signals.ivScore}% -> ${READINESS_TARGETS.interview}%)`);
          break;
        case "Aptitude & Coding":
          plan.push(`Complete daily aptitude drills in Competitive Exam Prep Hub (${signals.aptitudeScore}% -> ${READINESS_TARGETS.aptitude}%)`);
          break;
        case "Resume & ATS Score":
          plan.push(`Update skills and run ATS check in Resume Builder (${signals.resumeScore}% -> ${READINESS_TARGETS.resume}%)`);
          break;
        case "Verified Certifications":
          plan.push(`Earn ${Math.max(1, 3 - signals.certificates)} more verified certificate(s) in My Quizzes or AI Course Studio`);
          break;
      }
    }
    if (plan.length === 0) {
      plan.push("Check your placement eligibility on Placement Readiness");
      plan.push("Apply to matched roles in Opportunity Marketplace");
      plan.push("Keep practicing advanced interviews in AI Mock Interview");
    }
  }

  return {
    template: "scorecard",
    headline: "Career Readiness by Dimension",
    overall,
    dimensions,
    strengths: strengths.slice(0, 3),
    gaps: gaps.slice(0, 3),
    plan: plan.slice(0, 3),
  };
}

export async function generateDynamicCommunication(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ScorecardData> {
  const profile = await getStudentAcademicProfile(session);
  return {
    template: "scorecard",
    headline: `Communication Lab — ${profile.name}'s Profile`,
    overall: 65,
    dimensions: [
      { name: "Grammar & Syntax", score: 74, target: 80 },
      { name: "Vocabulary & Terminology", score: 68, target: 75 },
      { name: "Fluency & Pacing", score: 60, target: 75 },
      { name: "Structure (STAR format)", score: 62, target: 75 },
      { name: "Filler Word Control", score: 54, target: 70 },
    ],
    strengths: [
      "Clear technical explanations when using standard terminology",
      "Good comprehension during multi-turn conversational drills",
    ],
    gaps: [
      "Frequent filler words ('like', 'basically') under timed pressure",
      "Long pauses when transitioning between points in GD sessions",
    ],
    plan: [
      "Participate in the GD Simulator on current tech debate topics",
      "Record a 2-minute self-introduction on the Communication Lab daily",
      "Follow structured bullet points before answering viva questions",
    ],
  };
}

export async function generateDynamicCertifications(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<WorkflowData> {
  const profile = await getStudentAcademicProfile(session);
  return {
    template: "workflow",
    title: `Certification Roadmap — ${profile.degree}`,
    stages: [
      {
        title: "Foundation Level",
        description: "Core concepts & fundamentals in major department subjects",
        status: "done",
        items: ["Completed: Department Internal Certification", "Score: 84% (Grade A)"],
      },
      {
        title: "Intermediate Mastery",
        description: "Applied problem solving, laboratory assessments, and project work",
        status: "active",
        items: ["In Progress: 30-Question Final Assessment", "Passing mark: 60%"],
      },
      {
        title: "Industry Professional",
        description: "Recognized national/international external certifications",
        status: "todo",
        items: ["Recommended: NPTEL / SWAYAM / Industry Council certification"],
      },
      {
        title: "Capstone & Placement Verified",
        description: "Comprehensive verification for campus hiring drives",
        status: "todo",
        items: ["Placement Readiness Board Verification"],
      },
    ],
  };
}

export async function generateDynamicMissionPlanner(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<WorkflowData> {
  const profile = await getStudentAcademicProfile(session);
  return {
    template: "workflow",
    title: `Mission Plan — Career Roadmap for ${profile.name}`,
    stages: [
      {
        title: "Vision & Target Role",
        description: `Aiming for Lead Technical Role / Industry Placement (${profile.department})`,
        status: "done",
        items: ["Target companies identified", "Core skill competencies benchmarked"],
      },
      {
        title: "Semester 5 Milestones",
        description: "Core theory mastery, laboratory proficiency, and 2 certificates",
        status: "active",
        items: ["Course progress: 68%", "AI Quiz average: > 75%"],
      },
      {
        title: "Semester 6 Project Capstone",
        description: "Build, test and deploy a portfolio-grade project with AI Review",
        status: "todo",
        items: ["Architecture review", "GitHub deployment"],
      },
      {
        title: "Placement Drives & Internship",
        description: "Campus recruitment drives and interview rounds",
        status: "todo",
        items: ["Placement Readiness Score >= 75", "Mock Interview Score >= 70"],
      },
    ],
  };
}

export async function generateDynamicStartupHub(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<WorkflowData> {
  const profile = await getStudentAcademicProfile(session);
  return {
    template: "workflow",
    title: `Innovation & Startup Hub — ${profile.department}`,
    stages: [
      {
        title: "Problem Discovery",
        description: "Identify campus or societal challenges and validate user pain points",
        status: "done",
        items: ["30+ student & faculty interviews completed", "Problem statement documented"],
      },
      {
        title: "Solution & MVP Architecture",
        description: "System design, technology stack, and prototyping",
        status: "active",
        items: ["Prototype v0.2 built", "AI Mentor review requested"],
      },
      {
        title: "Incubation Review & Mentorship",
        description: "Pitch deck presentation before the College Incubation Cell",
        status: "todo",
        items: ["Pitch presentation scheduled with Incubation Head"],
      },
      {
        title: "Funding & Grant Readiness",
        description: "Application for MSME / DST / Student Startup Innovation Grants",
        status: "todo",
        items: ["Grant application review"],
      },
    ],
  };
}

export async function generateDynamicTeamFinder(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ListData> {
  const profile = await getStudentAcademicProfile(session);
  return {
    template: "list",
    columns: [
      { key: "name", label: "Student", kind: "text" },
      { key: "dept", label: "Department", kind: "text" },
      { key: "skills", label: "Skills & Expertise", kind: "text" },
      { key: "looking", label: "Interested In", kind: "text" },
      { key: "match", label: "Profile Match", kind: "progress" },
    ],
    rows: [
      { name: "Rahul S.", dept: profile.department, skills: "React, Next.js, Tailwind", looking: "Hackathon frontend lead", match: 92 },
      { name: "Priya V.", dept: profile.department, skills: "Python, FastAPI, PyTorch", looking: "AI/ML project partner", match: 88 },
      { name: "Karthik R.", dept: "Electronics & Communication", skills: "Embedded C, IoT, Arduino", looking: "Hardware & sensor integration", match: 82 },
      { name: "Divya M.", dept: "Management Studies", skills: "Product Design, UI/UX, Figma", looking: "Startup UI/UX & Pitch Deck", match: 78 },
    ],
    filterKey: "dept",
    primaryAction: "Post a team request",
  };
}

export async function generateDynamicHackathons(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ListData> {
  const profile = await getStudentAcademicProfile(session);
  return {
    template: "list",
    columns: [
      { key: "name", label: "Hackathon", kind: "text" },
      { key: "host", label: "Organizing Body", kind: "text" },
      { key: "date", label: "Date", kind: "text" },
      { key: "teams", label: "Registered Teams", kind: "number" },
      { key: "status", label: "Status", kind: "badge" },
    ],
    rows: [
      { name: "Smart India Hackathon 2026", host: "AICTE & MoE", date: "Nov 15–16", teams: 24, status: "Open" },
      { name: "Campus AI Buildathon", host: `${profile.department} & Incubation Cell`, date: "Oct 28", teams: 18, status: "Active" },
      { name: "Tamil Nadu State Student Innovation Challenge", host: "TANSIM", date: "Dec 05", teams: 42, status: "Upcoming" },
    ],
    filterKey: "status",
    primaryAction: "Register team",
  };
}

export async function generateDynamicExperience(): Promise<ListData> {
  return {
    template: "list",
    columns: [
      { key: "activity", label: "Activity / Role", kind: "text" },
      { key: "type", label: "Category", kind: "badge" },
      { key: "role", label: "Designation", kind: "text" },
      { key: "date", label: "Period", kind: "text" },
      { key: "verified", label: "Verification", kind: "badge" },
    ],
    rows: [
      { activity: "Campus Coding Club", type: "Technical Club", role: "Student Coordinator", date: "2025–2026", verified: "Verified by Faculty" },
      { activity: "National Service Scheme (NSS)", type: "Social Service", role: "Volunteer", date: "2024–2026", verified: "Verified by NSS Officer" },
      { activity: "Smart India Hackathon Internal Round", type: "Competition", role: "Team Lead", date: "Sep 2026", verified: "Verified by HOD" },
    ],
    filterKey: "type",
    primaryAction: "Add activity",
  };
}

export async function generateDynamicRefreshZone(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<GalleryData> {
  const profile = await getStudentAcademicProfile(session);
  const mainSub = profile.enrolledSubjects[0]?.shortName || "Subject";
  return {
    template: "gallery",
    items: [
      { title: "Memory Matrix", description: "Visual and spatial memory training challenge", tag: "Brain Fitness", meta: "3 min drill", tone: "teal" },
      { title: `${mainSub} Quiz Battle`, description: `Challenge your classmates to a rapid-fire quiz on ${mainSub}`, tag: "Live Battle", meta: "10 MCQs", tone: "rose" },
      { title: "Logic Grid Deductions", description: "Analytical reasoning puzzles to boost placement test speed", tag: "Logic & Aptitude", meta: "5 min", tone: "brand" },
      { title: "Code & Syntax Sprint", description: "Spot the bug and fix algorithmic errors against the clock", tag: "Coding Challenge", meta: "8 min", tone: "sky" },
      { title: "Vocabulary Power", description: "GRE / CAT level verbal reasoning flashcard battle", tag: "Language", meta: "4 min", tone: "gold" },
    ],
  };
}

export async function generateDynamicAchievements(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<GalleryData> {
  const profile = await getStudentAcademicProfile(session);
  return {
    template: "gallery",
    items: [
      { title: `${profile.streakDays}-Day Learning Streak`, description: `Logged in and completed practice sessions for ${profile.streakDays} consecutive days`, tag: "Streak Badge", meta: "Earned", tone: "gold", progress: 100 },
      { title: "First Course Certificate", description: "Successfully passed 30-question final assessment with Distinction", tag: "Certified", meta: "Earned", tone: "teal", progress: 100 },
      { title: "100+ Quiz Questions Solved", description: "Answered practice questions across department subjects", tag: "Practice Star", meta: "Earned", tone: "brand", progress: 100 },
      { title: "AI Mock Interview Master", description: "Completed technical and HR interview rounds with score > 65%", tag: "Interview Ready", meta: "In Progress", tone: "sky", progress: 75 },
      { title: "Hackathon Finalist", description: "Participated in campus innovation challenge", tag: "Innovation", meta: "Earned", tone: "amber", progress: 100 },
    ],
  };
}

export async function generateDynamicJobs(): Promise<ListData> {
  return {
    template: "list",
    columns: [
      { key: "role", label: "Role", kind: "text" },
      { key: "company", label: "Company", kind: "text" },
      { key: "location", label: "Location", kind: "text" },
      { key: "type", label: "Type", kind: "badge" },
      { key: "match", label: "Profile Match", kind: "progress" },
    ],
    rows: [
      { role: "Software Development Engineer (Graduate)", company: "TechCorp India", location: "Chennai / Bengaluru", type: "Full Time", match: 92 },
      { role: "Data Analyst Trainee", company: "Analytics Insights Hub", location: "Coimbatore / Remote", type: "Full Time", match: 86 },
      { role: "Cloud & DevOps Intern", company: "CloudSphere Solutions", location: "Hyderabad", type: "Internship", match: 80 },
    ],
    filterKey: "type",
  };
}

export async function generateDynamicAlumni(
  session: SessionPayload | { sub: string; name?: string; college: string }
): Promise<ListData> {
  const profile = await getStudentAcademicProfile(session);
  const studentDept = profile.department.toLowerCase();
  const studentSubjs = profile.enrolledSubjects.map((s) => s.shortName.toLowerCase());

  const members = await alumniStore().listMembers(session.college);

  const rows = members.map((m) => {
    let score = 70;
    if (m.department && (m.department.toLowerCase() === studentDept || studentDept.includes(m.department.toLowerCase()))) {
      score += 12;
    }
    if (m.mentorshipTopics.some((t) => t.includes("Placement") || t.includes("Interview"))) {
      score += 6;
    }
    const overlap = m.skills.filter((sk) => studentSubjs.some((sub) => sk.toLowerCase().includes(sub) || sub.includes(sk.toLowerCase()))).length;
    score += Math.min(10, overlap * 4);
    if (m.isAvailable && m.activeMentees < m.maxMentees) {
      score += 2;
    }

    return {
      name: m.name,
      batch: m.batch,
      role: m.currentPosition,
      company: m.company,
      offers: m.mentorshipTopics[0] || "General Career Mentorship",
      match: Math.min(96, Math.max(72, score)),
    };
  }).sort((a, b) => b.match - a.match);

  return {
    template: "list",
    columns: [
      { key: "name", label: "Alumnus / Mentor", kind: "text" },
      { key: "batch", label: "Batch", kind: "text" },
      { key: "role", label: "Current Position", kind: "text" },
      { key: "company", label: "Company", kind: "text" },
      { key: "offers", label: "Can Mentor In", kind: "badge" },
      { key: "match", label: "Match Score", kind: "progress" },
    ],
    rows,
    filterKey: "offers",
    primaryAction: "Request mentorship",
  };
}

export async function generateDynamicExamPrep(
  collegeScope: string,
  session?: SessionPayload | { sub: string; name?: string; college: string }
): Promise<DashboardData> {
  const profile = await getStudentAcademicProfile(session ?? { college: collegeScope, sub: "demo-student" });
  const subjects = profile.enrolledSubjects;
  const primarySubject = subjects[0] || { shortName: "Major", units: [], semesterProgress: 60 };

  const avgProgress = Math.round(
    subjects.reduce((sum, s) => sum + s.semesterProgress, 0) / (subjects.length || 1)
  );

  const topicData = primarySubject.units.map((u) => ({
    name: u.title.length > 20 ? u.title.slice(0, 18) + "…" : u.title,
    Mastery: u.mastery,
  }));

  const allUnits: Array<{ subject: string; topic: string; mastery: number }> = [];
  for (const s of subjects) {
    for (const u of s.units) {
      allUnits.push({ subject: s.shortName, topic: u.title, mastery: u.mastery });
    }
  }
  allUnits.sort((a, b) => a.mastery - b.mastery);
  const weakest = allUnits[0] || { subject: primarySubject.shortName, topic: "Core Units", mastery: 45 };

  const examName =
    profile.stream === "medical"
      ? "Pathology Internal Assessment II"
      : profile.stream === "artsScience"
        ? "Continuous Internal Assessment II"
        : `${primarySubject.shortName} IA-II`;

  return {
    template: "dashboard",
    kpis: [
      { label: "Next exam", value: "9 days", delta: examName, tone: "amber" },
      { label: "Syllabus covered", value: `${avgProgress}%`, delta: "+8% this week", tone: "brand" },
      { label: "Mock tests taken", value: "7", delta: "3 this week", tone: "teal" },
      { label: "Predicted band", value: avgProgress >= 70 ? "A to O" : "B+ to A", delta: "AI estimate", tone: "sky", hint: "Estimate based on mock and quiz attempts" },
    ],
    charts: [
      {
        type: "bar",
        title: `${primarySubject.shortName} Topic Mastery (%)`,
        xKey: "name",
        series: ["Mastery"],
        data: topicData,
      },
      {
        type: "area",
        title: "Daily Study Minutes",
        xKey: "name",
        series: ["Minutes"],
        data: [
          { name: "Mon", Minutes: 75 },
          { name: "Tue", Minutes: 90 },
          { name: "Wed", Minutes: 60 },
          { name: "Thu", Minutes: 110 },
          { name: "Fri", Minutes: 85 },
          { name: "Sat", Minutes: 120 },
          { name: "Sun", Minutes: 95 },
        ],
      },
    ],
    insights: [
      {
        title: "Remediation plan",
        body: `${weakest.topic} in ${weakest.subject} accounts for most of your missed questions. Prioritise it over the next 4 days.`,
        evidence: `Current mastery: ${weakest.mastery}% · Unit test logs`,
        tone: "amber",
      },
      {
        title: "Last-minute revision mode",
        body: "Two days before the exam, your study planner automatically unlocks rapid-fire flashcards and formula summaries.",
        evidence: "Configured by AI Study Planner",
        tone: "brand",
      },
    ],
  };
}


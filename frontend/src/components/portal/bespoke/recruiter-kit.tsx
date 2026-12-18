"use client";

import type { Tone } from "@/lib/api/schemas";
import type { InterviewRecommendation, InterviewStatus, RecruiterStage } from "@/lib/api/recruiter-schemas";

/*
 * Recruiter portal vocabulary (stage, interview and verdict colours and icons). The generic building blocks (stat tiles,
 * avatars, score meters, dialogs, confirmations, toasts) live in portal-kit and are re-exported here for the
 * Recruiter screens.
 */

export const STAGE_META: Record<RecruiterStage, { tone: Tone; icon: string; short: string }> = {
  Shortlisted: { tone: "neutral", icon: "bookmark", short: "Shortlisted" },
  "Technical Assessment": { tone: "sky", icon: "code-simple", short: "Assessment" },
  "Technical Interview": { tone: "brand", icon: "video-camera", short: "Tech interview" },
  "HR Round": { tone: "amber", icon: "comment-alt", short: "HR round" },
  "Offer Extended": { tone: "gold", icon: "envelope", short: "Offer" },
  Hired: { tone: "teal", icon: "badge-check", short: "Hired" },
  Rejected: { tone: "rose", icon: "cross-circle", short: "Rejected" },
};

export const INTERVIEW_STATUS_META: Record<InterviewStatus, { tone: Tone; icon: string }> = {
  Scheduled: { tone: "brand", icon: "calendar-clock" },
  "In Progress": { tone: "amber", icon: "hourglass-end" },
  Completed: { tone: "teal", icon: "check-circle" },
  Rescheduled: { tone: "sky", icon: "time-past" },
  Cancelled: { tone: "rose", icon: "cross-circle" },
};

export const RECOMMENDATION_TONE: Record<InterviewRecommendation, Tone> = {
  "Strong Hire": "teal",
  Hire: "brand",
  Hold: "amber",
  "No Hire": "rose",
  "Pending Evaluation": "neutral",
};

export {
  PersonAvatar as CandidateAvatar,
  ConfirmDialog,
  dialogBodyClass,
  dialogFooterClass,
  FilterChip,
  FormDialog,
  initials,
  Pager,
  ScoreMeter,
  SectionTitle,
  StatTile,
  Toast,
  useToast,
} from "./portal-kit";

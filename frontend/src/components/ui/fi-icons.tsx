import type { CSSProperties, MouseEventHandler } from "react";
import { cn } from "@/lib/utils";

/**
 * Flaticon UIcons drop-in for the lucide-react names used across the portals.
 *
 * Each export keeps the lucide component name and the props call sites already pass (`className`, `size`,
 * `aria-hidden`, `aria-label`, `style`), but renders the self-hosted Flaticon icon font instead of an SVG,
 * so every icon in the product comes from one family. Swap an import from "lucide-react" to this module and
 * nothing else has to change.
 *
 * Sizing: lucide icons are sized with `size-*` / `h-* w-*` classes or a numeric `size` prop. A font icon is
 * sized by `font-size`, so the same values are translated to a font size here.
 */
export type FiIconProps = {
  className?: string;
  size?: number | string;
  style?: CSSProperties;
  strokeWidth?: number | string;
  fill?: string;
  color?: string;
  title?: string;
  onClick?: MouseEventHandler<HTMLElement>;
  "aria-hidden"?: boolean | "true" | "false";
  "aria-label"?: string;
};

const SIZE_PREFIXES = ["size-", "h-", "w-"];

/** Reads the unprefixed `size-4` / `h-4` / `size-[18px]` token (responsive variants keep their own CSS). */
function fontSizeFromClass(className?: string): string | undefined {
  if (!className) return undefined;
  let found: string | undefined;
  for (const raw of className.split(" ")) {
    const token = raw.endsWith("!") ? raw.slice(0, -1) : raw;
    const prefix = SIZE_PREFIXES.find((p) => token.startsWith(p));
    if (!prefix) continue;
    const v = token.slice(prefix.length);
    if (v.startsWith("[") && v.endsWith("]")) found = v.slice(1, -1);
    else if (v !== "" && Number.isFinite(Number(v))) found = `${Number(v) * 0.25}rem`;
  }
  return found;
}

function make(name: string, displayName: string, alwaysSolid = false) {
  function FiIcon({ className, size, style, fill, color, title, onClick, "aria-label": ariaLabel, "aria-hidden": ariaHidden }: FiIconProps) {
    const solid = alwaysSolid || Boolean(className && /(^|\s)fill-(current|\S+)/.test(className)) || (fill !== undefined && fill !== "none");
    const fontSize = size !== undefined ? (typeof size === "number" ? `${size}px` : size) : fontSizeFromClass(className);
    return (
      <i
        className={cn(solid ? `fi fi-sr-${name}` : `fi fi-rr-${name}`, "fi-icon inline-flex shrink-0 items-center justify-center leading-none", className)}
        style={{ ...(fontSize ? { fontSize } : null), ...(color ? { color } : null), ...style }}
        title={title}
        onClick={onClick}
        role={ariaLabel ? "img" : undefined}
        aria-label={ariaLabel}
        aria-hidden={ariaLabel ? undefined : (ariaHidden ?? true)}
      />
    );
  }
  FiIcon.displayName = displayName;
  return FiIcon;
}

/* Navigation & arrows */
export const ArrowDown = make("arrow-small-down", "ArrowDown");
export const ArrowLeft = make("arrow-left", "ArrowLeft");
export const ArrowRight = make("arrow-right", "ArrowRight");
export const ArrowUp = make("arrow-small-up", "ArrowUp");
export const ArrowUpDown = make("sort-alt", "ArrowUpDown");
export const ChevronDown = make("angle-small-down", "ChevronDown");
export const ChevronLeft = make("angle-small-left", "ChevronLeft");
export const ChevronRight = make("angle-small-right", "ChevronRight");
export const ChevronUp = make("angle-small-up", "ChevronUp");
export const ExternalLink = make("arrow-up-right-from-square", "ExternalLink");
export const Undo2 = make("undo", "Undo2");
export const RotateCcw = make("rotate-left", "RotateCcw");
export const RotateCw = make("rotate-right", "RotateCw");
export const RefreshCw = make("refresh", "RefreshCw");
export const History = make("time-past", "History");

/* Actions */
export const Check = make("check", "Check");
export const Copy = make("copy", "Copy");
export const Download = make("download", "Download");
export const Edit3 = make("edit", "Edit3");
export const Eye = make("eye", "Eye");
export const EyeOff = make("eye-crossed", "EyeOff");
export const FileUp = make("file-upload", "FileUp");
export const Filter = make("filter", "Filter");
export const Pencil = make("pencil", "Pencil");
export const Plus = make("plus", "Plus");
export const Printer = make("print", "Printer");
export const Save = make("disk", "Save");
export const Search = make("search", "Search");
export const Send = make("paper-plane", "Send");
export const Sliders = make("settings-sliders", "Sliders");
export const SlidersHorizontal = make("settings-sliders", "SlidersHorizontal");
export const Trash2 = make("trash", "Trash2");
export const Upload = make("upload", "Upload");
export const X = make("cross-small", "X");

/* Status */
export const AlertCircle = make("exclamation", "AlertCircle");
export const AlertTriangle = make("triangle-warning", "AlertTriangle");
export const CheckCircle2 = make("check-circle", "CheckCircle2");
export const Circle = make("circle", "Circle");
export const CircleAlert = make("exclamation", "CircleAlert");
export const HelpCircle = make("interrogation", "HelpCircle");
export const Info = make("info", "Info");
export const ShieldAlert = make("shield-exclamation", "ShieldAlert");

/* Objects */
export const Award = make("award", "Award");
export const BarChart2 = make("chart-simple", "BarChart2");
export const Bell = make("bell", "Bell");
export const BellOff = make("bell-slash", "BellOff");
export const BellRing = make("bell-ring", "BellRing");
export const BookOpen = make("book-open-cover", "BookOpen");
export const Bot = make("robot", "Bot");
export const Briefcase = make("briefcase", "Briefcase");
export const BriefcaseBusiness = make("briefcase", "BriefcaseBusiness");
export const Building2 = make("building", "Building2");
export const Calendar = make("calendar", "Calendar");
export const CalendarDays = make("calendar-days", "CalendarDays");
export const ChartColumn = make("chart-histogram", "ChartColumn");
export const ClipboardList = make("clipboard-list", "ClipboardList");
export const Clock = make("clock", "Clock");
export const Coffee = make("mug-hot", "Coffee");
export const Database = make("database", "Database");
export const DollarSign = make("dollar", "DollarSign");
export const FileCheck = make("document-signed", "FileCheck");
export const FileQuestion = make("interrogation", "FileQuestion");
export const FileSpreadsheet = make("file-spreadsheet", "FileSpreadsheet");
export const FileText = make("document", "FileText");
export const Flag = make("flag", "Flag");
export const Folder = make("folder", "Folder");
export const FolderOpen = make("folder-open", "FolderOpen");
export const Gauge = make("dashboard", "Gauge");
export const Globe = make("globe", "Globe");
export const GraduationCap = make("graduation-cap", "GraduationCap");
export const KeyRound = make("key", "KeyRound");
export const Landmark = make("bank", "Landmark");
export const Languages = make("language", "Languages");
export const Laptop = make("laptop", "Laptop");
export const Layers = make("layers", "Layers");
export const LayoutGrid = make("apps", "LayoutGrid");
export const Lightbulb = make("bulb", "Lightbulb");
export const LineChart = make("chart-line-up", "LineChart");
export const List = make("list", "List");
export const Lock = make("lock", "Lock");
export const Mail = make("envelope", "Mail");
export const MapPin = make("marker", "MapPin");
export const Megaphone = make("megaphone", "Megaphone");
export const MessageSquare = make("comment-alt", "MessageSquare");
export const Moon = make("moon", "Moon");
export const NotebookPen = make("notebook", "NotebookPen");
export const Palette = make("palette", "Palette");
export const Phone = make("phone-call", "Phone");
export const QrCode = make("qrcode", "QrCode");
export const Radio = make("broadcast-tower", "Radio");
export const School = make("school", "School");
export const Shield = make("shield", "Shield");
export const ShieldCheck = make("shield-check", "ShieldCheck");
export const Smartphone = make("smartphone", "Smartphone");
export const Sparkles = make("sparkles", "Sparkles");
export const Star = make("star", "Star");
export const Stethoscope = make("stethoscope", "Stethoscope");
export const Sun = make("sun", "Sun");
export const Tag = make("label", "Tag");
export const Target = make("bullseye-arrow", "Target");
export const TrendingUp = make("arrow-trend-up", "TrendingUp");
export const Trophy = make("trophy", "Trophy");
export const User = make("user", "User");
export const UserCheck = make("user-check", "UserCheck");
export const UserPlus = make("user-add", "UserPlus");
export const UserRound = make("user", "UserRound");
export const Users = make("users", "Users");
export const Volume2 = make("volume", "Volume2");
export const Zap = make("bolt", "Zap");

/* Staff tools reached from the Super Admin portal */
export const Activity = make("pulse", "Activity");
export const ArrowUpRight = make("arrow-up-right", "ArrowUpRight");
export const BarChart3 = make("chart-histogram", "BarChart3");
export const Bookmark = make("bookmark", "Bookmark");
export const BookmarkCheck = make("bookmark", "BookmarkCheck", true);
export const Code = make("code-simple", "Code");
export const Code2 = make("brackets-curly", "Code2");
export const Coins = make("coins", "Coins");
export const Cpu = make("microchip", "Cpu");
export const FileImage = make("file-image", "FileImage");
export const Flame = make("flame", "Flame");
export const FlaskConical = make("flask", "FlaskConical");
export const Handshake = make("handshake", "Handshake");
export const Kanban = make("square-kanban", "Kanban");
export const Loader2 = make("spinner", "Loader2");
export const Mic = make("microphone", "Mic");
export const MoreVertical = make("menu-dots-vertical", "MoreVertical");
export const Rocket = make("rocket-lunch", "Rocket");
export const Server = make("hdd", "Server");
export const Video = make("video-camera", "Video");
export const XCircle = make("cross-circle", "XCircle");

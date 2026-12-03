// Monochrome line icons for the whole app. Every icon inherits the surrounding
// text colour, so it works in both themes, on buttons and inside notes.
// A curated registry rather than lucide's full icon map keeps the bundle small;
// add a name here before using it.
import {
  // navigation
  SquareMenu, LayoutList, Landmark, ArrowLeftRight, Upload, LayoutDashboard, Scale, CalendarDays,
  FileDown, ChartPie, Receipt, Repeat, Banknote, Sparkles, HandCoins, TrendingDown,
  TrendingUp, Target, ClipboardCheck, Lightbulb, Layers, SlidersHorizontal, Lock,
  Building2, Percent, GitCompareArrows, Calculator, PiggyBank, Sunset, KeyRound,
  GraduationCap, Tags, ShieldCheck, Umbrella, Compass, Map, Gauge, Link2, Settings,
  Bell, FlaskConical, Waves, CalendarClock, Hourglass, Shuffle, Timer,
  // chrome, status and actions
  Menu, Search, Sun, Moon, Check, X, TriangleAlert, Info, CircleAlert, CircleCheck,
  BadgeCheck, Inbox, RefreshCw, MapPin, Pencil, Trash2, Play, Pause, Download, Printer,
  Copy, ScanSearch, Zap, Loader, Camera, ChartColumn, ChevronUp, ChevronDown, ArrowUp,
  ArrowDown, ArrowRight, ChevronLeft, ChevronRight, Wrench, Baby, PartyPopper, Gift, Circle,
  // categories and types
  CreditCard, House, Car, Folder, Tv, Smartphone, Globe, FileText, Plane, BookOpen,
  LifeBuoy, Coins, Users, Briefcase, Store, Gem, Mail,
  // assistant
  MessageCircleQuestionMark, SendHorizontal, RotateCcw,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";

export const ICONS: Record<string, LucideIcon> = {
  SquareMenu, LayoutList, Landmark, ArrowLeftRight, Upload, LayoutDashboard, Scale, CalendarDays,
  FileDown, ChartPie, Receipt, Repeat, Banknote, Sparkles, HandCoins, TrendingDown,
  TrendingUp, Target, ClipboardCheck, Lightbulb, Layers, SlidersHorizontal, Lock,
  Building2, Percent, GitCompareArrows, Calculator, PiggyBank, Sunset, KeyRound,
  GraduationCap, Tags, ShieldCheck, Umbrella, Compass, Map, Gauge, Link2, Settings,
  Bell, FlaskConical, Waves, CalendarClock, Hourglass, Shuffle, Timer,
  Menu, Search, Sun, Moon, Check, X, TriangleAlert, Info, CircleAlert, CircleCheck,
  BadgeCheck, Inbox, RefreshCw, MapPin, Pencil, Trash2, Play, Pause, Download, Printer,
  Copy, ScanSearch, Zap, Loader, Camera, ChartColumn, ChevronUp, ChevronDown, ArrowUp,
  ArrowDown, ArrowRight, ChevronLeft, ChevronRight, Wrench, Baby, PartyPopper, Gift, Circle,
  CreditCard, House, Car, Folder, Tv, Smartphone, Globe, FileText, Plane, BookOpen,
  LifeBuoy, Coins, Users, Briefcase, Store, Gem, Mail,
  // assistant
  MessageCircleQuestionMark, SendHorizontal, RotateCcw,
};

interface IconProps {
  name: string;
  size?: number;
  /** Sit on the text baseline with a small gap, for use inside a sentence or label. */
  inline?: boolean;
  className?: string;
}

export default function Icon({ name, size = 14, inline = false, className }: IconProps) {
  const Glyph = ICONS[name];
  // An unknown name renders as text, so a typo shows up instead of vanishing
  if (!Glyph) return <span aria-hidden="true">{name}</span>;
  const cls = [inline ? "icon-inline" : "", className ?? ""].filter(Boolean).join(" ") || undefined;
  return <Glyph size={size} strokeWidth={1.75} aria-hidden="true" className={cls} />;
}

/**
 * How a week's mark looks, in one place.
 *
 * The teacher grid, the student course page and the admin grades page all
 * show the same four kinds, so the icon and the colour live here rather than
 * in three copies that drift apart. `weekMarks.test.ts` fails if a kind added
 * to `AbsenceKind` is missing from either map.
 *
 * Constants only, no components: `WeekMarkBadge.tsx` holds the badge, because
 * a module that exports both breaks fast refresh.
 */
import {
  CalendarDaysIcon,
  NoSymbolIcon,
  UserMinusIcon,
} from "@heroicons/react/24/outline";
import type { ComponentType, SVGProps } from "react";
import type { AbsenceKind } from "../utils/grades";

export type WeekMarkIcon = ComponentType<SVGProps<SVGSVGElement>>;

/**
 * Both absence kinds share the person icon -- they are the same event, and
 * only the colour says whether it was justified. A feriado is a calendar fact
 * and a no califica is a prohibition, so each gets its own.
 */
export const WEEK_MARK_ICONS: Record<AbsenceKind, WeekMarkIcon> = {
  justificada: UserMinusIcon,
  injustificada: UserMinusIcon,
  feriado: CalendarDaysIcon,
  no_califica: NoSymbolIcon,
};

/** Badge colours for a mark that is set, as `bg + text + ring` classes. */
export const WEEK_MARK_BADGE_CLASSES: Record<AbsenceKind, string> = {
  justificada: "bg-blue-50 text-blue-700 ring-blue-200",
  injustificada: "bg-red-50 text-red-700 ring-red-200",
  feriado: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  no_califica: "bg-violet-50 text-violet-700 ring-violet-200",
};

/** The same colours as a bordered button, for the teacher's grid. */
export const WEEK_MARK_BUTTON_CLASSES: Record<AbsenceKind, string> = {
  justificada: "border-blue-300 bg-blue-50 text-blue-700",
  injustificada: "border-red-300 bg-red-50 text-red-700",
  feriado: "border-emerald-300 bg-emerald-50 text-emerald-700",
  no_califica: "border-violet-300 bg-violet-50 text-violet-700",
};

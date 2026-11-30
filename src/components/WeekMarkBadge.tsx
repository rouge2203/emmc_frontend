/**
 * The read-only badge the student and admin pages show next to a week.
 *
 * `reason` becomes the tooltip, so the note the teacher wrote is reachable
 * without opening anything. The colours and icons come from `weekMarks.ts`,
 * shared with the teacher's buttons.
 */
import { ABSENCE_KIND_LABELS, type AbsenceKind } from "../utils/grades";
import { WEEK_MARK_BADGE_CLASSES, WEEK_MARK_ICONS } from "./weekMarks";

export function WeekMarkBadge({
  kind,
  reason,
}: {
  kind: AbsenceKind;
  reason: string | null;
}) {
  const Icon = WEEK_MARK_ICONS[kind];
  return (
    <span
      title={reason ?? undefined}
      className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${WEEK_MARK_BADGE_CLASSES[kind]}`}
    >
      <Icon aria-hidden="true" className="size-3.5 shrink-0" />
      {/* One interpolated string, never a text node beside the icon: a
          translator reparenting it is what crashed the grade dialog. */}
      <span>{`${ABSENCE_KIND_LABELS[kind]}`}</span>
    </span>
  );
}

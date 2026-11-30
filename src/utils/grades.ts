/**
 * Grade entry and display.
 *
 * The portal is in Spanish (es-CR), where the decimal separator is a comma:
 * teachers type "7,5", not "7.5". Grades allow one decimal place at most.
 * The API speaks JSON numbers, so everything typed is parsed to a number
 * before it is sent and formatted back to a comma when it is shown.
 *
 * Mirrors `parse_grade` in backend_emmc/api/views_courses/utils.py — a value
 * accepted here is accepted there, and the messages match.
 */

/** Most decimal places a teacher can enter. */
export const GRADE_DECIMAL_PLACES = 1;

/**
 * Shows a grade the way the UI writes numbers: comma decimals, and no
 * trailing ",0" on whole numbers. Returns `fallback` for a missing grade.
 */
export function formatGrade(
  value: number | string | null | undefined,
  fallback = "—",
): string {
  if (value === null || value === undefined || value === "") return fallback;
  const numeric = typeof value === "string" ? Number(value) : value;
  if (!Number.isFinite(numeric)) return fallback;
  const rounded = Math.round(numeric * 10) / 10;
  return Number.isInteger(rounded)
    ? String(rounded)
    : String(rounded).replace(".", ",");
}

/**
 * Turns what the teacher typed into a number, accepting either separator.
 * Returns `null` for an empty field (which clears the grade) and `NaN` for
 * something that is not a number at all.
 */
export function parseGradeInput(raw: string): number | null {
  const trimmed = (raw ?? "").trim().replace(",", ".");
  if (trimmed === "") return null;
  return Number(trimmed);
}

/**
 * True while the teacher is mid-typing something that could still become a
 * valid grade — used to decide what the input is allowed to contain, so the
 * field never rejects a keystroke like "7," on the way to "7,5".
 */
export function isPartialGradeInput(raw: string): boolean {
  return /^\d*([.,]\d?)?$/.test(raw ?? "");
}

/**
 * Validates a finished entry against its upper bound.
 *
 * Returns a Spanish message naming what is being graded, or `null` when the
 * value is fine. `label` is a noun phrase with its article, e.g. "la semana 2"
 * or `el recital "Recital 1"`.
 */
export function validateGrade(
  raw: string,
  maximum: number,
  label: string,
): string | null {
  const trimmed = (raw ?? "").trim();
  if (trimmed === "") return null;

  const value = parseGradeInput(trimmed);
  if (value === null || !Number.isFinite(value)) {
    return `La nota ${de(label)} debe ser un número.`;
  }

  const decimals = trimmed.replace(",", ".").split(".")[1];
  if (decimals && decimals.length > GRADE_DECIMAL_PLACES) {
    return `La nota ${de(label)} solo admite un decimal. Por ejemplo: 7,5.`;
  }

  if (value < 0 || value > maximum) {
    return `La nota ${de(label)} debe estar entre 0 y ${formatGrade(maximum)}.`;
  }

  return null;
}

/** Spanish "de" + article, contracting "de el" into "del". */
function de(label: string): string {
  return label.startsWith("el ") ? `del ${label.slice(3)}` : `de ${label}`;
}

/* -------------------------------------------------------------------------
 * Trabajo cotidiano (50% of the final grade)
 *
 * One formula, used by the teacher, admin and student pages, so the three of
 * them can never show three different averages for the same course.
 * ---------------------------------------------------------------------- */

/**
 * What a week can be marked as. Despite the name, not all of these are
 * absences: `feriado` is a week the school held no class, and `no_califica` is
 * a week the teacher is not grading. Mirrors `Weekly_Absence.KIND_CHOICES` in
 * backend_emmc/api/models/users/models_courses.py.
 */
export type AbsenceKind =
  | "justificada"
  | "injustificada"
  | "feriado"
  | "no_califica";

export interface WeeklyAbsence {
  week: number;
  kind: AbsenceKind;
  reason: string | null;
}

/**
 * The kinds that take their week out of the average entirely. Only an
 * injustificada stays in, as a zero. Mirrors `Weekly_Absence.UNCOUNTED_KINDS`
 * on the backend; the two must agree or the grade shown here and the weeks the
 * API demands before closing the course drift apart.
 */
export const UNCOUNTED_KINDS: readonly AbsenceKind[] = [
  "justificada",
  "feriado",
  "no_califica",
];

/** How each kind reads in the UI. */
export const ABSENCE_KIND_LABELS: Record<AbsenceKind, string> = {
  justificada: "Ausencia justificada",
  injustificada: "Ausencia injustificada",
  feriado: "Feriado",
  no_califica: "No se califica",
};

/** True when this kind leaves its week out of the average. */
export function isUncountedKind(kind: AbsenceKind): boolean {
  return UNCOUNTED_KINDS.includes(kind);
}

/** Weeks that leave the average entirely. */
export function uncountedWeeks(absences: WeeklyAbsence[]): Set<number> {
  return new Set(
    (absences ?? []).filter((a) => isUncountedKind(a.kind)).map((a) => a.week),
  );
}

/**
 * How many weeks the average actually divides by: the course's weeks minus the
 * ones that do not count. An unjustified absence stays in, counting as a zero.
 */
export function countedWeekCount(
  weekDuration: number,
  absences: WeeklyAbsence[],
): number {
  const uncounted = uncountedWeeks(absences);
  let counted = 0;
  for (let week = 1; week <= weekDuration; week++) {
    if (!uncounted.has(week)) counted++;
  }
  return counted;
}

/**
 * The trabajo cotidiano share of the final grade, from 0 to 50.
 *
 * Each counted week is worth 10 points, and so is each "Asistencia a Recital".
 * A week with no grade counts as zero; a week marked justificada, feriado or
 * no_califica is not counted at all, on either side of the division.
 */
export function dailyWorkPercentage(input: {
  weekDuration: number;
  weekPoints: (week: number) => number | null;
  absences: WeeklyAbsence[];
  asistenciaGrades: (number | null)[];
}): number {
  const { weekDuration, weekPoints, absences, asistenciaGrades } = input;
  const uncounted = uncountedWeeks(absences);

  let totalPoints = 0;
  let countedWeeks = 0;
  for (let week = 1; week <= weekDuration; week++) {
    if (uncounted.has(week)) continue;
    countedWeeks++;
    totalPoints += weekPoints(week) ?? 0;
  }

  for (const grade of asistenciaGrades) {
    totalPoints += grade ?? 0;
  }

  const maxPossible = countedWeeks * 10 + asistenciaGrades.length * 10;
  if (maxPossible === 0) return 0;

  return (totalPoints / maxPossible) * 50;
}

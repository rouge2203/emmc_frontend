import { describe, expect, it } from "vitest";
import {
  countedWeekCount,
  dailyWorkPercentage,
  formatGrade,
  isPartialGradeInput,
  parseGradeInput,
  validateGrade,
} from "./grades";

describe("formatGrade", () => {
  it("writes decimals with a comma", () => {
    expect(formatGrade(7.5)).toBe("7,5");
  });

  it("drops the decimal on a whole number", () => {
    expect(formatGrade(10)).toBe("10");
    expect(formatGrade(10.0)).toBe("10");
  });

  it("accepts the string the API sends for a decimal column", () => {
    expect(formatGrade("8.5")).toBe("8,5");
  });

  it("falls back for a missing grade", () => {
    expect(formatGrade(null)).toBe("—");
    expect(formatGrade(undefined)).toBe("—");
    expect(formatGrade("")).toBe("—");
  });

  it("uses a caller-supplied fallback", () => {
    expect(formatGrade(null, "Sin calificar")).toBe("Sin calificar");
  });

  it("rounds to one decimal", () => {
    expect(formatGrade(7.46)).toBe("7,5");
  });
});

describe("parseGradeInput", () => {
  it("reads a comma decimal", () => {
    expect(parseGradeInput("7,5")).toBe(7.5);
  });

  it("reads a dot decimal", () => {
    expect(parseGradeInput("7.5")).toBe(7.5);
  });

  it("reads a whole number", () => {
    expect(parseGradeInput("8")).toBe(8);
  });

  it("treats an empty field as clearing the grade", () => {
    expect(parseGradeInput("")).toBeNull();
    expect(parseGradeInput("   ")).toBeNull();
  });
});

describe("isPartialGradeInput", () => {
  it("allows a trailing separator while typing 7,5", () => {
    expect(isPartialGradeInput("7")).toBe(true);
    expect(isPartialGradeInput("7,")).toBe(true);
    expect(isPartialGradeInput("7,5")).toBe(true);
  });

  it("allows an empty field", () => {
    expect(isPartialGradeInput("")).toBe(true);
  });

  it("rejects a second decimal", () => {
    expect(isPartialGradeInput("7,55")).toBe(false);
  });

  it("rejects letters and signs", () => {
    expect(isPartialGradeInput("abc")).toBe(false);
    expect(isPartialGradeInput("-1")).toBe(false);
  });
});

describe("validateGrade", () => {
  it("accepts a value inside the range", () => {
    expect(validateGrade("7,5", 10, "la semana 2")).toBeNull();
  });

  it("accepts an empty field", () => {
    expect(validateGrade("", 10, "la semana 2")).toBeNull();
  });

  it("names the week when the value is out of range", () => {
    expect(validateGrade("11", 10, "la semana 2")).toBe(
      "La nota de la semana 2 debe estar entre 0 y 10.",
    );
  });

  it("contracts de + el into del", () => {
    expect(validateGrade("10000", 10, 'el recital "Recital 1"')).toBe(
      'La nota del recital "Recital 1" debe estar entre 0 y 10.',
    );
  });

  it("rejects more than one decimal", () => {
    expect(validateGrade("7,55", 10, "la semana 2")).toBe(
      "La nota de la semana 2 solo admite un decimal. Por ejemplo: 7,5.",
    );
  });

  it("rejects a non-number", () => {
    expect(validateGrade("abc", 10, "la semana 2")).toBe(
      "La nota de la semana 2 debe ser un número.",
    );
  });

  it("shows a decimal maximum with a comma", () => {
    expect(validateGrade("9", 7.5, "la semana 1")).toBe(
      "La nota de la semana 1 debe estar entre 0 y 7,5.",
    );
  });

  it("matches the backend message for the reported 10000 recital bug", () => {
    expect(validateGrade("10000", 10, 'el recital "Recital de fin de curso"')).toBe(
      'La nota del recital "Recital de fin de curso" debe estar entre 0 y 10.',
    );
  });
});

describe("countedWeekCount", () => {
  it("counts every week when there are no absences", () => {
    expect(countedWeekCount(16, [])).toBe(16);
  });

  it("drops the weeks with a justified absence", () => {
    expect(
      countedWeekCount(16, [
        { week: 3, kind: "justificada", reason: "Cita médica" },
        { week: 9, kind: "justificada", reason: null },
      ]),
    ).toBe(14);
  });

  it("keeps the weeks with an unjustified absence", () => {
    expect(
      countedWeekCount(16, [{ week: 3, kind: "injustificada", reason: null }]),
    ).toBe(16);
  });

  it("drops the weeks marked feriado", () => {
    expect(
      countedWeekCount(16, [
        { week: 5, kind: "feriado", reason: "Semana Santa" },
      ]),
    ).toBe(15);
  });

  it("drops the weeks marked no califica", () => {
    expect(
      countedWeekCount(16, [{ week: 5, kind: "no_califica", reason: null }]),
    ).toBe(15);
  });

  it("drops every uncounted kind together", () => {
    expect(
      countedWeekCount(16, [
        { week: 2, kind: "justificada", reason: null },
        { week: 5, kind: "feriado", reason: null },
        { week: 8, kind: "no_califica", reason: null },
        { week: 11, kind: "injustificada", reason: null },
      ]),
    ).toBe(13);
  });
});

describe("dailyWorkPercentage", () => {
  const allTens = () => 10;

  it("gives the full 50% when every week is perfect", () => {
    expect(
      dailyWorkPercentage({
        weekDuration: 16,
        weekPoints: allTens,
        absences: [],
        asistenciaGrades: [],
      }),
    ).toBe(50);
  });

  it("halves the percentage when every week is half marks", () => {
    expect(
      dailyWorkPercentage({
        weekDuration: 16,
        weekPoints: () => 5,
        absences: [],
        asistenciaGrades: [],
      }),
    ).toBe(25);
  });

  it("averages a justified absence out of the division", () => {
    // 16 weeks, 2 justified, the other 14 perfect: still full marks.
    expect(
      dailyWorkPercentage({
        weekDuration: 16,
        weekPoints: (week) => (week === 3 || week === 9 ? null : 10),
        absences: [
          { week: 3, kind: "justificada", reason: "Cita médica" },
          { week: 9, kind: "justificada", reason: null },
        ],
        asistenciaGrades: [],
      }),
    ).toBe(50);
  });

  it("averages a feriado out of the division", () => {
    // 16 weeks, 1 feriado, the other 15 perfect: still full marks.
    expect(
      dailyWorkPercentage({
        weekDuration: 16,
        weekPoints: (week) => (week === 5 ? null : 10),
        absences: [{ week: 5, kind: "feriado", reason: "Semana Santa" }],
        asistenciaGrades: [],
      }),
    ).toBe(50);
  });

  it("averages a no califica out of the division", () => {
    expect(
      dailyWorkPercentage({
        weekDuration: 16,
        weekPoints: (week) => (week === 5 ? null : 10),
        absences: [{ week: 5, kind: "no_califica", reason: null }],
        asistenciaGrades: [],
      }),
    ).toBe(50);
  });

  it("keeps an unjustified absence in the division as a zero", () => {
    // 15 weeks at 10 out of 16 weeks possible = 150/160 of 50.
    expect(
      dailyWorkPercentage({
        weekDuration: 16,
        weekPoints: (week) => (week === 3 ? 0 : 10),
        absences: [{ week: 3, kind: "injustificada", reason: null }],
        asistenciaGrades: [],
      }),
    ).toBeCloseTo(46.875, 5);
  });

  it("treats an ungraded week as zero", () => {
    expect(
      dailyWorkPercentage({
        weekDuration: 10,
        weekPoints: (week) => (week === 1 ? null : 10),
        absences: [],
        asistenciaGrades: [],
      }),
    ).toBe(45);
  });

  it("counts each asistencia a recital as another ten points", () => {
    // 10 weeks + 1 asistencia, all perfect.
    expect(
      dailyWorkPercentage({
        weekDuration: 10,
        weekPoints: allTens,
        absences: [],
        asistenciaGrades: [10],
      }),
    ).toBe(50);
  });

  it("returns zero when every week is a justified absence", () => {
    expect(
      dailyWorkPercentage({
        weekDuration: 4,
        weekPoints: () => null,
        absences: [1, 2, 3, 4].map((week) => ({
          week,
          kind: "justificada" as const,
          reason: null,
        })),
        asistenciaGrades: [],
      }),
    ).toBe(0);
  });
});

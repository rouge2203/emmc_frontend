import { describe, expect, it } from "vitest";
import { ABSENCE_KIND_LABELS, type AbsenceKind } from "../utils/grades";
import { WEEK_MARK_ICONS, WEEK_MARK_BADGE_CLASSES } from "./weekMarks";

/**
 * The three pages that show a week's mark each read these maps, so a kind
 * added to `AbsenceKind` without an icon or a colour would render as a blank
 * badge on all of them. These tests fail the moment a kind is missing.
 */
describe("week mark presentation", () => {
  const kinds = Object.keys(ABSENCE_KIND_LABELS) as AbsenceKind[];

  it("covers every kind with an icon", () => {
    for (const kind of kinds) {
      expect(WEEK_MARK_ICONS[kind], `no icon for ${kind}`).toBeTruthy();
    }
  });

  it("covers every kind with badge colours", () => {
    for (const kind of kinds) {
      expect(
        WEEK_MARK_BADGE_CLASSES[kind],
        `no badge classes for ${kind}`,
      ).toBeTruthy();
    }
  });

  it("gives the two absence kinds different colours", () => {
    // A justificada is out of the average and an injustificada is a zero:
    // they must not look the same at a glance.
    expect(WEEK_MARK_BADGE_CLASSES.justificada).not.toBe(
      WEEK_MARK_BADGE_CLASSES.injustificada,
    );
  });
});

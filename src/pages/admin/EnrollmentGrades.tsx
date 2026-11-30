import { useState, useEffect } from "react";
import type { ComponentType, SVGProps } from "react";
import { createPortal } from "react-dom";
import { useParams, useNavigate } from "react-router-dom";
import {
  Dialog,
  Menu,
  DialogPanel,
  DialogTitle,
  DialogBackdrop,
  Transition,
} from "@headlessui/react";
import useAxiosPrivate from "../../hooks/useAxiosPrivate";
import {
  ArrowLeftIcon,
  CalendarDaysIcon,
  DocumentTextIcon,
  FolderIcon,
  PlusIcon,
  CheckCircleIcon,
  XCircleIcon,
  XMarkIcon,
  EllipsisVerticalIcon,
  ChevronDownIcon,
  DocumentArrowDownIcon,
  AcademicCapIcon,
  ExclamationTriangleIcon,
  ClipboardDocumentCheckIcon,
  InformationCircleIcon,
  NoSymbolIcon,
  UserMinusIcon,
} from "@heroicons/react/24/outline";
import { BiCalendarEdit } from "react-icons/bi";
import { GiMusicalNotes, GiMusicalScore } from "react-icons/gi";
import AssignmentDrawer from "../../components/drawers/teacher_drawers/AssignmentDrawer";
import ResourceDrawer from "../../components/drawers/teacher_drawers/ResourceDrawer";
import EvaluationDetails, {
  type EvaluationDraft,
} from "../../components/EvaluationDetails";
import CourseProgram, {
  COURSE_PROGRAM_MAX_FILE_BYTES,
  COURSE_PROGRAM_WEEK,
} from "../../components/CourseProgram";
import { FaExclamation } from "react-icons/fa";
import {
  ABSENCE_KIND_LABELS,
  asistenciaRecitalGrades,
  concertPercentage,
  countedWeekCount,
  dailyWorkPercentage,
  examPercentage,
  formatGrade,
  isUncountedKind,
  isPartialGradeInput,
  parseGradeInput,
  validateGrade,
  type AbsenceKind,
  type WeeklyAbsence,
} from "../../utils/grades";
import {
  WEEK_MARK_BUTTON_CLASSES,
  WEEK_MARK_ICONS,
} from "../../components/weekMarks";

interface Schedule {
  id: number;
  day: string;
  day_name: string;
  hour: string | null;
  end_hour: string | null;
  classroom: string | null;
}

interface Assignment {
  id: number;
  week: number | null;
  date: string | null;
  title: string;
  description: string | null;
  points: number | null;
  grade: number | null;
  comment_grade: string | null;
  assignment_file_url: string | null;
  is_exam: boolean;
  is_concert: boolean;
  created_at: string | null;
}

interface DailyWork {
  id: number | null;
  course_enrollment_id: number;
  [key: `week${number}_points`]: number | null;
}

interface Resource {
  id: number;
  week: number | null;
  title: string;
  description: string | null;
  resource_file_url: string | null;
  created_at: string | null;
}

interface CourseData {
  enrollment: {
    id: number;
    course: {
      id: number;
      name: string;
      code: string;
      description: string | null;
    };
    career_name: string | null;
    is_matricula: boolean;
    assigned_course: {
      id: number;
      name: string;
      code: string;
      career_name?: string | null;
    } | null;
    student: {
      id: number;
      first_name: string;
      last_name: string;
      email: string;
    };
    professor: {
      id: number;
      first_name: string | null;
      last_name: string | null;
      email: string | null;
    } | null;
    period: number;
    year: number;
    week_duration: number;
    price: number;
    status: string;
    grade: number | null;
    professor_observation: string | null;
    // Optional: a backend that predates the "Programa del curso" field simply
    // omits it, and this page must still render (see CLAUDE.md deploy order).
    course_program?: string | null;
    schedules: Schedule[];
  };
  assignments: Assignment[];
  resources: Resource[];
  stats: {
    total_assignments: number;
    graded_assignments: number;
    average_grade: number | null;
    total_points_obtained: number;
    total_points_available: number;
  };
}

const statusLabels: Record<string, { label: string; className: string }> = {
  cursando: {
    label: "Cursando",
    className: "bg-blue-50 text-blue-700 ring-blue-600/20",
  },
  aprobado: {
    label: "Aprobado",
    className: "bg-green-50 text-green-700 ring-green-600/20",
  },
  reprobado: {
    label: "Reprobado",
    className: "bg-red-50 text-red-700 ring-red-600/10",
  },
  retirado: {
    label: "Retirado",
    className: "bg-gray-50 text-gray-600 ring-gray-500/10",
  },
};

export default function EnrollmentGrades() {
  const { enrollmentId } = useParams<{ enrollmentId: string }>();
  const navigate = useNavigate();
  const axiosPrivate = useAxiosPrivate();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [courseData, setCourseData] = useState<CourseData | null>(null);
  const [dailyWork, setDailyWork] = useState<DailyWork | null>(null);
  const [absences, setAbsences] = useState<WeeklyAbsence[]>([]);

  // Drawer states
  const [assignmentDrawerOpen, setAssignmentDrawerOpen] = useState(false);
  const [resourceDrawerOpen, setResourceDrawerOpen] = useState(false);
  const [gradeDialogOpen, setGradeDialogOpen] = useState(false);
  const [finalizeDialogOpen, setFinalizeDialogOpen] = useState(false);
  const [dailyWorkDialogOpen, setDailyWorkDialogOpen] = useState(false);
  // Confirmation for the X on a week that already has a grade.
  const [clearGradeDialogOpen, setClearGradeDialogOpen] = useState(false);
  // Week marks. The backend has always let an admin write these
  // (`enrollment_for_grading` accepts teacher or admin); this page simply had
  // no controls for them, so an admin could not undo a teacher's mistaken
  // feriado without asking the teacher.
  const [absenceDialogOpen, setAbsenceDialogOpen] = useState(false);
  const [selectedAbsenceWeek, setSelectedAbsenceWeek] = useState<number | null>(
    null,
  );
  const [formAbsenceKind, setFormAbsenceKind] =
    useState<AbsenceKind>("justificada");
  const [formAbsenceReason, setFormAbsenceReason] = useState("");
  const [absenceDialogMode, setAbsenceDialogMode] = useState<
    "ausencia" | "feriado" | "no_califica"
  >("ausencia");
  const [clearMarkDialogOpen, setClearMarkDialogOpen] = useState(false);
  const [selectedDailyWorkWeek, setSelectedDailyWorkWeek] = useState<
    number | null
  >(null);
  const [formDailyWorkGrade, setFormDailyWorkGrade] = useState<string>("");
  const [formDailyWorkError, setFormDailyWorkError] = useState<string | null>(
    null,
  );
  const [dailyWorkInfoDialogOpen, setDailyWorkInfoDialogOpen] = useState(false);

  // "Programa del curso" (week 0). `programSaving` keeps its own flag so the
  // block's buttons disable without touching the page-wide `submitting`.
  const [programSaving, setProgramSaving] = useState(false);
  // One evaluación open at a time; a collapsed row still shows the grade.
  const [openEvaluationId, setOpenEvaluationId] = useState<number | null>(null);
  const [evaluationSaving, setEvaluationSaving] = useState(false);

  // Form states
  const [selectedWeek, setSelectedWeek] = useState<number | null>(null);
  const [editingAssignment, setEditingAssignment] = useState<Assignment | null>(
    null,
  );
  const [editingResource, setEditingResource] = useState<Resource | null>(null);
  const [gradingAssignment, setGradingAssignment] = useState<Assignment | null>(
    null,
  );

  // Form fields for dialogs
  const [formGrade, setFormGrade] = useState<number | string>("");
  const [formGradeError, setFormGradeError] = useState<string | null>(null);
  const [formCommentGrade, setFormCommentGrade] = useState("");
  const [formFinalGrade, setFormFinalGrade] = useState<number | string>("");
  const [formObservation, setFormObservation] = useState("");
  const [formStatus, setFormStatus] = useState<"aprobado" | "reprobado">(
    "aprobado",
  );

  // Delete confirmation state
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [deletingItem, setDeletingItem] = useState<{
    type: "assignment" | "resource";
    id: number;
    title: string;
  } | null>(null);

  const [submitting, setSubmitting] = useState(false);

  // Assign-subject (for matricula enrollments)
  const [assignCourseDialogOpen, setAssignCourseDialogOpen] = useState(false);
  const [assignCourseSearch, setAssignCourseSearch] = useState("");
  const [assignCourseOptions, setAssignCourseOptions] = useState<
    { id: number; code: string; name: string; is_matricula: boolean }[]
  >([]);

  // Notification states
  const [showSuccessNotification, setShowSuccessNotification] = useState(false);
  const [showErrorNotification, setShowErrorNotification] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState("");

  // Read-only mode when status is not "cursando"
  const isReadOnly = courseData?.enrollment.status !== "cursando";

  const fetchCourseData = async () => {
    setLoading(true);
    setError(null);
    try {
      const [courseResponse, dailyWorkResponse] = await Promise.all([
        axiosPrivate.get(`courses/admin-course/${enrollmentId}`),
        axiosPrivate.get(`courses/daily-work/${enrollmentId}`),
      ]);
      setCourseData(courseResponse.data);
      setDailyWork(dailyWorkResponse.data.daily_work);
      setAbsences(dailyWorkResponse.data.absences ?? []);
    } catch (err: unknown) {
      console.error("Error fetching course data:", err);
      setError("Error al cargar los datos del curso");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (enrollmentId) {
      fetchCourseData();
    }
  }, [enrollmentId]);

  // Load the course catalog (non-matricula subjects) for the assign-subject dialog
  useEffect(() => {
    if (!assignCourseDialogOpen) return;
    const controller = new AbortController();
    const fetchOptions = async () => {
      try {
        const response = await axiosPrivate.get(
          "courses/list-courses-for-enrollment",
          {
            params: assignCourseSearch ? { search: assignCourseSearch } : {},
            signal: controller.signal,
          },
        );
        setAssignCourseOptions(
          (response.data.courses || []).filter(
            (c: { is_matricula: boolean }) => !c.is_matricula,
          ),
        );
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error("Error fetching courses:", err);
        }
      }
    };
    fetchOptions();
    return () => controller.abort();
  }, [assignCourseDialogOpen, assignCourseSearch]);

  const handleAssignCourse = async (assignedCourseId: number | null) => {
    setSubmitting(true);
    try {
      await axiosPrivate.post(
        `courses/teacher-assign-course/${enrollmentId}`,
        { assigned_course_id: assignedCourseId },
      );
      setAssignCourseDialogOpen(false);
      setAssignCourseSearch("");
      setNotificationMessage(
        assignedCourseId
          ? "Asignatura asignada correctamente"
          : "Asignatura removida correctamente",
      );
      setShowSuccessNotification(true);
      setTimeout(() => setShowSuccessNotification(false), 5000);
      fetchCourseData();
    } catch (err: unknown) {
      console.error("Error assigning course:", err);
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "Error al asignar la asignatura";
      setNotificationMessage(message);
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  const openAssignmentDrawer = (week: number, assignment?: Assignment) => {
    if (isReadOnly) return;
    setSelectedWeek(week);
    setEditingAssignment(assignment || null);
    setAssignmentDrawerOpen(true);
  };

  const openResourceDrawer = (week: number, resource?: Resource) => {
    if (isReadOnly) return;
    setSelectedWeek(week);
    setEditingResource(resource || null);
    setResourceDrawerOpen(true);
  };

  const openGradeDialog = (assignment: Assignment) => {
    if (isReadOnly) return;
    setGradingAssignment(assignment);
    setFormGrade(formatGrade(assignment.grade, ""));
    setFormCommentGrade(assignment.comment_grade || "");
    setFormGradeError(null);
    setGradeDialogOpen(true);
  };

  const handleSaveProgram = async (programText: string) => {
    if (isReadOnly) return;
    setProgramSaving(true);

    try {
      const response = await axiosPrivate.put(
        `courses/teacher-course-program/${enrollmentId}`,
        { course_program: programText },
      );
      // The API normalises an empty programme to null; mirror what it stored.
      const savedProgram: string | null =
        response.data?.enrollment?.course_program ?? null;

      // Update local state instead of refetching, so the page never blanks.
      setCourseData((current) =>
        current
          ? {
              ...current,
              enrollment: {
                ...current.enrollment,
                course_program: savedProgram,
              },
            }
          : current,
      );

      setNotificationMessage("Programa del curso guardado correctamente");
      setShowSuccessNotification(true);
      setTimeout(() => setShowSuccessNotification(false), 5000);
    } catch (err: unknown) {
      console.error("Error saving course program:", err);
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "Error al guardar el programa del curso";
      setNotificationMessage(message);
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
      // Rethrown so CourseProgram keeps its editor — and the text typed into
      // it — open instead of closing over a save that never landed.
      throw err;
    } finally {
      setProgramSaving(false);
    }
  };

  /**
   * Attaches a file to the programme: create the week-0 Resources row, then
   * post the bytes — the same two-step the teacher page uses.
   */
  const handleAddProgramFile = async (file: File) => {
    if (isReadOnly) return;

    // The server rejects this too; refusing here saves the upload.
    if (file.size > COURSE_PROGRAM_MAX_FILE_BYTES) {
      setNotificationMessage(
        "El archivo supera el límite de 10 MB. Elige un archivo más liviano.",
      );
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
      return;
    }

    setProgramSaving(true);

    try {
      const response = await axiosPrivate.post("courses/teacher-resources", {
        enrollment_id: enrollmentId,
        week: COURSE_PROGRAM_WEEK,
        title: file.name,
      });

      const resourceId: number | undefined = response.data?.resource?.id;
      if (resourceId === undefined) {
        throw new Error("La respuesta del servidor no incluyó el recurso.");
      }

      const formData = new FormData();
      formData.append("file", file);
      formData.append("resource_id", String(resourceId));
      await axiosPrivate.post("courses/teacher-resource-file", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      await fetchCourseData();

      setNotificationMessage(`"${file.name}" se adjuntó al programa del curso`);
      setShowSuccessNotification(true);
      setTimeout(() => setShowSuccessNotification(false), 5000);
    } catch (err: unknown) {
      console.error("Error attaching program file:", err);
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "No se pudo adjuntar el archivo al programa";
      setNotificationMessage(message);
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
    } finally {
      setProgramSaving(false);
    }
  };

  const toggleEvaluation = (assignmentId: number) =>
    setOpenEvaluationId((current) =>
      current === assignmentId ? null : assignmentId,
    );

  const notify = (message: string, ok: boolean) => {
    setNotificationMessage(message);
    if (ok) {
      setShowSuccessNotification(true);
      setTimeout(() => setShowSuccessNotification(false), 5000);
    } else {
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
    }
  };

  const apiError = (err: unknown, fallback: string) =>
    (err as { response?: { data?: { error?: string } } })?.response?.data
      ?.error || fallback;

  /** Saves every field of one evaluación in a single request. */
  const handleSaveEvaluation = async (
    assignment: Assignment,
    draft: EvaluationDraft,
  ) => {
    if (isReadOnly) return;
    setEvaluationSaving(true);
    try {
      const payload = {
        assignment_id: assignment.id,
        title: draft.title.trim(),
        // "" clears it; 0 is a real week, so compare explicitly.
        week: draft.week.trim() === "" ? null : Number(draft.week),
        date: draft.date || null,
        // `points` is deliberately absent: the panel shows it read-only, so
        // sending it back would be the UI asserting a value it cannot change.
        // grade / comment_grade are absent on purpose: they are edited through
        // the "Calificar" dialog, not this panel.
        description: draft.description,
      };
      await axiosPrivate.put("courses/teacher-assignments", payload);

      setCourseData((current) =>
        current
          ? {
              ...current,
              assignments: current.assignments.map((a) =>
                a.id === assignment.id
                  ? {
                      ...a,
                      title: payload.title,
                      week: payload.week,
                      date: payload.date,
                      description: payload.description,
                    }
                  : a,
              ),
            }
          : current,
      );

      notify(`"${payload.title}" se guardó correctamente`, true);
    } catch (err: unknown) {
      console.error("Error saving evaluation:", err);
      notify(apiError(err, "No se pudo guardar la evaluación"), false);
      throw err;
    } finally {
      setEvaluationSaving(false);
    }
  };

  const handleAttachEvaluationFile = async (
    assignment: Assignment,
    file: File,
  ) => {
    if (isReadOnly) return;
    setEvaluationSaving(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("assignment_id", String(assignment.id));
      await axiosPrivate.post("courses/teacher-assignment-file", formData, {
        headers: { "Content-Type": "multipart/form-data" },
      });
      await fetchCourseData();
      notify(`"${file.name}" se adjuntó a la evaluación`, true);
    } catch (err: unknown) {
      console.error("Error attaching evaluation file:", err);
      notify(apiError(err, "No se pudo adjuntar el archivo"), false);
    } finally {
      setEvaluationSaving(false);
    }
  };

  const handleRemoveEvaluationFile = async (assignment: Assignment) => {
    if (isReadOnly) return;
    setEvaluationSaving(true);
    try {
      await axiosPrivate.delete("courses/teacher-assignment-file", {
        data: { assignment_id: assignment.id },
      });
      await fetchCourseData();
      notify("Se quitó el archivo de la evaluación", true);
    } catch (err: unknown) {
      console.error("Error removing evaluation file:", err);
      notify(apiError(err, "No se pudo quitar el archivo"), false);
    } finally {
      setEvaluationSaving(false);
    }
  };

  const openFinalizeDialog = () => {
    const finalGrade = calculateFinalGrade();
    setFormFinalGrade(finalGrade.toFixed(1));
    setFormObservation(courseData?.enrollment.professor_observation || "");
    setFormStatus(finalGrade >= 70 ? "aprobado" : "reprobado");
    setFinalizeDialogOpen(true);
  };

  const openDailyWorkDialog = (week: number) => {
    setSelectedDailyWorkWeek(week);
    const weekKey = `week${week}_points` as keyof DailyWork;
    const currentValue = dailyWork?.[weekKey];
    setFormDailyWorkGrade(
      currentValue !== null && currentValue !== undefined
        ? formatGrade(currentValue, "")
        : "",
    );
    setFormDailyWorkError(null);
    setDailyWorkDialogOpen(true);
  };

  const openClearGradeDialog = (week: number) => {
    if (isReadOnly) return;
    setSelectedDailyWorkWeek(week);
    setClearGradeDialogOpen(true);
  };

  /* --- week marks: same controls as the teacher's page ------------------ */

  const getAbsence = (week: number): WeeklyAbsence | undefined =>
    absences.find((a) => a.week === week);

  const isJustifiedWeek = (week: number): boolean =>
    getAbsence(week)?.kind === "justificada";

  /** The week's mark, but only when it is one of the two absence kinds. */
  const getAbsenceOnly = (week: number): WeeklyAbsence | undefined => {
    const mark = getAbsence(week);
    if (!mark) return undefined;
    return mark.kind === "justificada" || mark.kind === "injustificada"
      ? mark
      : undefined;
  };

  const openAbsenceDialog = (week: number) => {
    if (isReadOnly) return;
    const existing = getAbsenceOnly(week);
    setSelectedAbsenceWeek(week);
    setAbsenceDialogMode("ausencia");
    setFormAbsenceKind(existing?.kind ?? "justificada");
    setFormAbsenceReason(existing?.reason ?? "");
    setAbsenceDialogOpen(true);
  };

  const openWeekMarkDialog = (week: number, kind: AbsenceKind) => {
    if (isReadOnly) return;
    const existing = getAbsence(week);
    setSelectedAbsenceWeek(week);
    setAbsenceDialogMode(kind === "feriado" ? "feriado" : "no_califica");
    setFormAbsenceKind(kind);
    setFormAbsenceReason(
      existing?.kind === kind ? (existing?.reason ?? "") : "",
    );
    setAbsenceDialogOpen(true);
  };

  const openClearMarkDialog = (week: number) => {
    if (isReadOnly) return;
    setSelectedAbsenceWeek(week);
    setClearMarkDialogOpen(true);
  };

  /**
   * One of the three mark buttons on a week. Unset, a plain button; set, the
   * label plus an X that clears the week. The X is a sibling button rather
   * than one nested inside the other, which is invalid HTML.
   */
  const renderWeekMarkButton = (
    week: number,
    opts: {
      activeKind: AbsenceKind | undefined;
      label: string;
      fallbackIcon: ComponentType<SVGProps<SVGSVGElement>>;
      onOpen: () => void;
    },
  ) => {
    const { activeKind, label, fallbackIcon, onOpen } = opts;
    const Icon = activeKind ? WEEK_MARK_ICONS[activeKind] : fallbackIcon;
    const mark = activeKind ? getAbsence(week) : undefined;
    const tone = activeKind
      ? WEEK_MARK_BUTTON_CLASSES[activeKind]
      : "border-gray-300 text-gray-700";

    if (!activeKind) {
      return (
        <button
          onClick={onOpen}
          disabled={isReadOnly}
          className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 text-xs font-medium ${tone} ${
            isReadOnly ? "opacity-50 cursor-not-allowed" : "hover:bg-gray-50"
          }`}
        >
          <Icon aria-hidden="true" className="size-4" />
          <span>{`${label}`}</span>
        </button>
      );
    }

    return (
      <span
        className={`inline-flex items-stretch overflow-hidden rounded-md border text-xs font-medium ${tone} ${
          isReadOnly ? "opacity-50" : ""
        }`}
      >
        <button
          onClick={onOpen}
          disabled={isReadOnly}
          title={mark?.reason ?? undefined}
          className={`inline-flex items-center gap-1 px-2 py-1 ${
            isReadOnly ? "cursor-not-allowed" : "hover:bg-white/60"
          }`}
        >
          <Icon aria-hidden="true" className="size-4" />
          <span>{`${label}`}</span>
        </button>
        <button
          onClick={() => openClearMarkDialog(week)}
          disabled={isReadOnly}
          aria-label={`Quitar la marca de la semana ${week}`}
          title={`Quitar la marca de la semana ${week}`}
          className={`inline-flex items-center border-l border-current/30 px-1.5 ${
            isReadOnly ? "cursor-not-allowed" : "hover:bg-white/60"
          }`}
        >
          <XMarkIcon aria-hidden="true" className="size-3.5" />
        </button>
      </span>
    );
  };

  const handleSaveAbsence = async () => {
    if (selectedAbsenceWeek === null || isReadOnly) return;
    setSubmitting(true);

    try {
      const response = await axiosPrivate.post(
        `courses/weekly-absences/${enrollmentId}`,
        {
          week: selectedAbsenceWeek,
          kind: formAbsenceKind,
          reason: isUncountedKind(formAbsenceKind) ? formAbsenceReason : null,
        },
      );
      setAbsences(response.data.absences ?? []);

      // The API leaves the week ungraded for every kind but an injustificada,
      // which it writes 0 into; mirror that here instead of refetching.
      const weekKey = `week${selectedAbsenceWeek}_points`;
      if (dailyWork) {
        setDailyWork({
          ...dailyWork,
          [weekKey]: isUncountedKind(formAbsenceKind) ? null : 0,
        });
      }

      setAbsenceDialogOpen(false);
      setNotificationMessage(
        `Semana ${selectedAbsenceWeek} marcada como ${ABSENCE_KIND_LABELS[
          formAbsenceKind
        ].toLowerCase()}`,
      );
      setShowSuccessNotification(true);
      setTimeout(() => setShowSuccessNotification(false), 5000);
    } catch (err) {
      console.error("Error saving absence:", err);
      setNotificationMessage("Error al guardar la marca de la semana");
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  /** Clears the week's mark, from the X or from inside the edit dialog. */
  const handleClearWeekMark = async () => {
    if (selectedAbsenceWeek === null || isReadOnly) return;
    setSubmitting(true);

    try {
      const response = await axiosPrivate.delete(
        `courses/weekly-absences/${enrollmentId}`,
        { data: { week: selectedAbsenceWeek } },
      );
      setAbsences(response.data.absences ?? []);

      const weekKey = `week${selectedAbsenceWeek}_points`;
      if (dailyWork) {
        setDailyWork({ ...dailyWork, [weekKey]: null });
      }

      setAbsenceDialogOpen(false);
      setClearMarkDialogOpen(false);
      setNotificationMessage(
        `Se quitó la marca de la semana ${selectedAbsenceWeek}`,
      );
      setShowSuccessNotification(true);
      setTimeout(() => setShowSuccessNotification(false), 5000);
    } catch (err) {
      console.error("Error removing absence:", err);
      setNotificationMessage("Error al quitar la marca");
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  /**
   * Takes a graded week back to "sin calificar". The API treats a null as
   * "clear this week", the same value the dialog sends for an emptied field,
   * so this needs no endpoint of its own.
   */
  const handleClearWeekGrade = async () => {
    if (selectedDailyWorkWeek === null || isReadOnly) return;
    setSubmitting(true);

    try {
      const weekKey = `week${selectedDailyWorkWeek}_points`;
      const response = await axiosPrivate.put(
        `courses/daily-work/${enrollmentId}`,
        { [weekKey]: null },
      );
      setDailyWork(response.data.daily_work);
      setClearGradeDialogOpen(false);
      setNotificationMessage(
        `Se quitó la nota de la semana ${selectedDailyWorkWeek}`,
      );
      setShowSuccessNotification(true);
      setTimeout(() => setShowSuccessNotification(false), 5000);
    } catch (err) {
      console.error("Error clearing week grade:", err);
      setNotificationMessage("Error al quitar la nota");
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveDailyWork = async () => {
    if (selectedDailyWorkWeek === null || isReadOnly) return;

    const validationError = validateGrade(
      formDailyWorkGrade,
      10,
      `la semana ${selectedDailyWorkWeek}`,
    );
    if (validationError) {
      setFormDailyWorkError(validationError);
      return;
    }

    setSubmitting(true);

    try {
      const weekKey = `week${selectedDailyWorkWeek}_points`;
      await axiosPrivate.put(`courses/daily-work/${enrollmentId}`, {
        [weekKey]: parseGradeInput(formDailyWorkGrade),
      });
      setDailyWorkDialogOpen(false);
      setFormDailyWorkError(null);
      const response = await axiosPrivate.get(
        `courses/daily-work/${enrollmentId}`,
      );
      setDailyWork(response.data.daily_work);
    } catch (err) {
      console.error("Error saving daily work:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleAssignAllDailyWorkPoints = async () => {
    if (!courseData || isReadOnly) return;
    setSubmitting(true);

    try {
      const weekDuration = courseData.enrollment.week_duration;
      const allWeeksData: Record<string, number> = {};
      for (let i = 1; i <= weekDuration; i++) {
        allWeeksData[`week${i}_points`] = 10;
      }

      await axiosPrivate.put(
        `courses/daily-work/${enrollmentId}`,
        allWeeksData,
      );
      const response = await axiosPrivate.get(
        `courses/daily-work/${enrollmentId}`,
      );
      setDailyWork(response.data.daily_work);
    } catch (err) {
      console.error("Error assigning all daily work points:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const getDailyWorkGrade = (week: number): number | null => {
    if (!dailyWork) return null;
    const weekKey = `week${week}_points` as keyof DailyWork;
    return dailyWork[weekKey] as number | null;
  };

  const openDeleteDialog = (
    type: "assignment" | "resource",
    id: number,
    title: string,
  ) => {
    if (isReadOnly) return;
    setDeletingItem({ type, id, title });
    setDeleteDialogOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!deletingItem) return;
    setSubmitting(true);

    try {
      if (deletingItem.type === "assignment") {
        await axiosPrivate.delete("courses/teacher-assignments", {
          data: { assignment_id: deletingItem.id },
        });
      } else {
        await axiosPrivate.delete("courses/teacher-resources", {
          data: { resource_id: deletingItem.id },
        });
      }
      setDeleteDialogOpen(false);
      setDeletingItem(null);
      fetchCourseData();
    } catch (err) {
      console.error("Error deleting item:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSaveGrade = async () => {
    if (!gradingAssignment || isReadOnly) return;

    const kind = gradingAssignment.is_concert
      ? "el recital"
      : gradingAssignment.is_exam
        ? "el examen"
        : "la tarea";
    const validationError = validateGrade(
      String(formGrade),
      gradingAssignment.points ?? 100,
      `${kind} "${gradingAssignment.title}"`,
    );
    if (validationError) {
      setFormGradeError(validationError);
      return;
    }

    setSubmitting(true);

    try {
      await axiosPrivate.put("courses/teacher-assignments", {
        assignment_id: gradingAssignment.id,
        grade: parseGradeInput(String(formGrade)),
        comment_grade: formCommentGrade,
      });
      setGradeDialogOpen(false);
      setFormGradeError(null);
      fetchCourseData();
    } catch (err) {
      console.error("Error saving grade:", err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleFinalize = async () => {
    setSubmitting(true);

    try {
      await axiosPrivate.put(`courses/teacher-finalize/${enrollmentId}`, {
        grade: formFinalGrade === "" ? null : Number(formFinalGrade),
        professor_observation: formObservation,
        status: formStatus,
      });
      setFinalizeDialogOpen(false);
      fetchCourseData();
    } catch (err: unknown) {
      console.error("Error finalizing enrollment:", err);
      setFinalizeDialogOpen(false);
      const message =
        (err as { response?: { data?: { error?: string } } })?.response?.data
          ?.error || "Error al cerrar la calificación";
      setNotificationMessage(message);
      setShowErrorNotification(true);
      setTimeout(() => setShowErrorNotification(false), 5000);
    } finally {
      setSubmitting(false);
    }
  };

  // Grade calculations
  const calculateDailyWorkPercentage = (): number => {
    if (!dailyWork || !courseData) return 0;
    // Same helper as the teacher and student pages: one formula, so the three
    // of them can never disagree about the same course's average.
    return dailyWorkPercentage({
      weekDuration: courseData.enrollment.week_duration,
      weekPoints: (week) =>
        (dailyWork[`week${week}_points` as keyof DailyWork] as number | null) ??
        null,
      absences,
      asistenciaGrades: asistenciaRecitalGrades(courseData.assignments),
    });
  };

  const calculateExamPercentage = (): number => {
    if (!courseData) return 0;
    return examPercentage(courseData.assignments);
  };

  const calculateConcertPercentage = (): number => {
    if (!courseData) return 0;
    return concertPercentage(courseData.assignments);
  };

  const calculateFinalGrade = (): number => {
    return (
      calculateDailyWorkPercentage() +
      calculateExamPercentage() +
      calculateConcertPercentage()
    );
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-96">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-primary"></div>
      </div>
    );
  }

  if (error || !courseData) {
    return (
      <div className="flex items-center justify-center min-h-96">
        <div className="text-center">
          <p className="text-red-600 text-lg">
            {error || "Curso no encontrado"}
          </p>
          <button
            onClick={() => navigate("/admin/cursos-matriculados")}
            className="mt-4 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90"
          >
            Volver
          </button>
        </div>
      </div>
    );
  }

  const { enrollment, assignments, resources, stats } = courseData;
  const weeks = Array.from(
    { length: enrollment.week_duration },
    (_, i) => i + 1,
  );

  // Show read-only banner if status is not "cursando"
  const showReadOnlyBanner = isReadOnly;

  const getAssignmentsForWeek = (week: number) =>
    assignments.filter((a) => a.week === week && !a.is_exam && !a.is_concert);
  // `weeks` above is 1..week_duration, so the strict `=== week` here is also what
  // keeps the programme's week-0 resources out of every numbered week.
  const getResourcesForWeek = (week: number) =>
    resources.filter((r) => r.week === week);

  // "Programa del curso" attachments, selected with an explicit `=== 0`:
  // `resources.filter((r) => !r.week)` would swallow `null` too, and
  // `r.week &&` would hide every one of them.
  const programFiles = resources.filter((r) => r.week === COURSE_PROGRAM_WEEK);

  const evaluationAssignments = assignments.filter(
    (a) => a.is_exam || a.is_concert,
  );

  const professorName = enrollment.professor
    ? `${enrollment.professor.first_name || ""} ${
        enrollment.professor.last_name || ""
      }`.trim()
    : "Sin profesor asignado";

  return (
    <div className="min-h-full bg-gray-50">
      {/* Admin Notice Banner */}
      <div className="bg-blue-50 border-b border-blue-200">
        <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <InformationCircleIcon className="h-5 w-5 text-blue-600" />
            <p className="text-sm text-blue-800">
              <span className="font-semibold">Vista de Administrador:</span>{" "}
              Esta es una vista del portal del profesor para calificar al
              estudiante.{" "}
              {isReadOnly
                ? "Este curso está finalizado, solo puedes ver la información."
                : "Puedes realizar todas las acciones que el profesor puede hacer."}{" "}
              El estudiante ve la misma información pero sin opciones de
              edición.
            </p>
          </div>
        </div>
      </div>

      {/* Read-only Banner */}
      {showReadOnlyBanner && (
        <div className="bg-yellow-50 border-b border-yellow-200">
          <div className="mx-auto max-w-7xl px-4 py-3 sm:px-6 lg:px-8">
            <div className="flex items-center gap-3">
              <InformationCircleIcon className="h-5 w-5 text-yellow-600" />
              <p className="text-sm text-yellow-800">
                <span className="font-semibold">Modo de solo lectura:</span>{" "}
                Este curso tiene el estado "
                {statusLabels[enrollment.status]?.label || enrollment.status}".
                Solo puedes ver la información, no puedes realizar
                modificaciones.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
          <div className="flex items-center gap-4">
            <button
              onClick={() => navigate("/admin/cursos-matriculados")}
              className="rounded-full p-2 hover:bg-gray-100"
            >
              <ArrowLeftIcon className="h-5 w-5 text-gray-500" />
            </button>
            <div className="flex-1">
              <h1 className="text-xl font-bold text-gray-900">
                {enrollment.course.name}
              </h1>
              <p className="text-sm text-gray-500">
                {enrollment.course.code} - {enrollment.student.first_name}{" "}
                {enrollment.student.last_name}
              </p>
            </div>
            <div
              className={`rounded-md px-3 py-1 text-sm font-medium ring-1 ring-inset ${
                statusLabels[enrollment.status]?.className ||
                "bg-gray-50 text-gray-600 ring-gray-500/10"
              }`}
            >
              {statusLabels[enrollment.status]?.label || enrollment.status}
            </div>
          </div>
        </div>
      </div>

      <div className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        {/* Matricula: assign the actual subject before closing the grade */}
        {enrollment.is_matricula && (
          <div
            className={`mb-8 rounded-lg border px-4 py-4 ${
              enrollment.assigned_course
                ? "border-green-200 bg-green-50"
                : "border-yellow-200 bg-yellow-50"
            }`}
          >
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-sm">
                {enrollment.assigned_course ? (
                  <p className="text-green-800">
                    Asignatura asignada:{" "}
                    <span className="font-semibold">
                      {enrollment.assigned_course.name} (
                      {enrollment.assigned_course.code})
                    </span>
                  </p>
                ) : (
                  <p className="text-yellow-800">
                    Esta es una matrícula. Asigne la asignatura específica antes
                    de cerrar la calificación.
                  </p>
                )}
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => {
                    setAssignCourseSearch("");
                    setAssignCourseDialogOpen(true);
                  }}
                  className="shrink-0 rounded-md bg-primary px-3 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary/90"
                >
                  {enrollment.assigned_course
                    ? "Cambiar asignatura"
                    : "Asignar asignatura"}
                </button>
              )}
            </div>
          </div>
        )}

        {/* Enrollment Info Cards */}
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4 mb-8">
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <dt className="text-sm font-medium text-gray-500">Estudiante</dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900">
              {enrollment.student.first_name} {enrollment.student.last_name}
            </dd>
            <dd className="text-sm text-gray-500">
              {enrollment.student.email}
            </dd>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <dt className="text-sm font-medium text-gray-500">Profesor</dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900">
              {professorName}
            </dd>
            <dd className="text-sm text-gray-500">
              {enrollment.professor?.email || "Sin correo"}
            </dd>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <dt className="text-sm font-medium text-gray-500">Periodo</dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900">
              Periodo {enrollment.period} - {enrollment.year}
            </dd>
            <dd className="text-sm text-gray-500">
              {enrollment.week_duration} semanas
            </dd>
          </div>
          <div className="bg-white rounded-lg border border-gray-200 p-6">
            <dt className="text-sm font-medium text-gray-500">Evaluaciones</dt>
            <dd className="mt-1 text-lg font-semibold text-gray-900">
              {stats.graded_assignments} / {stats.total_assignments}
            </dd>
            <dd className="text-sm text-gray-500">calificadas</dd>
          </div>
        </div>

        {/* Schedules */}
        {enrollment.schedules.length > 0 && (
          <div className="bg-white rounded-lg border border-gray-200 p-6 mb-8">
            <h2 className="text-base font-semibold text-gray-900 mb-4">
              Horario
            </h2>
            <div className="flex flex-wrap gap-4">
              {enrollment.schedules.map((schedule) => (
                <div
                  key={schedule.id}
                  className="flex items-center gap-2 px-4 py-2 bg-gray-50 rounded-lg"
                >
                  <CalendarDaysIcon className="h-5 w-5 text-gray-400" />
                  <span className="font-medium">{schedule.day_name}</span>
                  <span className="text-gray-500">
                    {schedule.hour}
                    {schedule.end_hour && ` - ${schedule.end_hour}`}
                  </span>
                  {schedule.classroom && (
                    <span className="text-xs bg-gray-200 px-2 py-0.5 rounded">
                      {schedule.classroom}
                    </span>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Weeks List */}
        <div className="bg-white rounded-lg border border-gray-200 mb-8">
          <div className="px-6 py-4 border-b border-gray-200">
            <h2 className="text-base font-semibold text-gray-900">
              Contenido del Curso
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Las tareas son evaluadas solo como referencia para el estudiante.
              Los puntos que afectan la nota final son los de "Trabajo
              Cotidiano" junto a cada semana.
            </p>
          </div>

          {/* Programa del curso — week 0, above "Semana 1" and outside the
              numbered weeks below. An admin gets the same affordances as the
              professor: teacher-resource-file now accepts admins and does not
              hold them to the row's creator. */}
          <div className="border-b border-gray-200">
            <CourseProgram
              text={enrollment.course_program ?? null}
              files={programFiles}
              readOnly={isReadOnly}
              saving={programSaving}
              onSaveText={handleSaveProgram}
              onAddFile={handleAddProgramFile}
              onEditFile={(file) => {
                const resource = resources.find((r) => r.id === file.id);
                // COURSE_PROGRAM_WEEK is handed over as-is; a falsy 0 that
                // `week || ...` would turn into "sin semana".
                if (resource) openResourceDrawer(COURSE_PROGRAM_WEEK, resource);
              }}
              onDeleteFile={(file) =>
                openDeleteDialog("resource", file.id, file.title)
              }
            />
          </div>

          <ul role="list" className="divide-y divide-gray-100">
            {weeks.map((week) => {
              const weekAssignments = getAssignmentsForWeek(week);
              const weekResources = getResourcesForWeek(week);
              const hasContent =
                weekAssignments.length > 0 || weekResources.length > 0;

              return (
                <li key={week} className="px-6 py-5">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between mb-4">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                      <span className="flex shrink-0 items-center justify-center w-8 h-8 rounded-full bg-primary text-white text-sm font-semibold">
                        {week}
                      </span>
                      <h3 className="text-sm font-semibold text-gray-900">
                        Semana {week}
                      </h3>
                      {/* A mark already fixed this week's points and the API
                          refuses a grade for it, so the button would only ever
                          fail. */}
                      {!absences.find((a) => a.week === week) &&
                        (getDailyWorkGrade(week) !== null ? (
                          /* Already graded: the grade reopens the dialog and
                             the X beside it takes the week back to "sin
                             calificar". Sibling buttons, not nested ones --
                             a button inside a button never gets its click. */
                          <span
                            className={`inline-flex items-stretch overflow-hidden rounded-md border border-gray-300 text-xs font-medium ${
                              isReadOnly ? "opacity-50" : ""
                            }`}
                          >
                            <button
                              onClick={() => openDailyWorkDialog(week)}
                              disabled={isReadOnly}
                              className={`inline-flex items-center gap-1 px-2 py-1 ${
                                isReadOnly
                                  ? "cursor-not-allowed"
                                  : "hover:bg-gray-50"
                              }`}
                            >
                              <BiCalendarEdit className="size-4 text-green-700" />
                              <span className="text-green-700">
                                {`${formatGrade(getDailyWorkGrade(week))}/10`}
                              </span>
                            </button>
                            <button
                              onClick={() => openClearGradeDialog(week)}
                              disabled={isReadOnly}
                              aria-label={`Quitar la nota de la semana ${week}`}
                              title={`Quitar la nota de la semana ${week}`}
                              className={`inline-flex items-center border-l border-gray-300 px-1.5 text-gray-500 ${
                                isReadOnly
                                  ? "cursor-not-allowed"
                                  : "hover:bg-gray-50 hover:text-gray-700"
                              }`}
                            >
                              <XMarkIcon
                                aria-hidden="true"
                                className="size-3.5"
                              />
                            </button>
                          </span>
                        ) : (
                          <button
                            onClick={() => openDailyWorkDialog(week)}
                            disabled={isReadOnly}
                            className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium border border-gray-300 ${
                              isReadOnly
                                ? "opacity-50 cursor-not-allowed"
                                : "hover:bg-gray-50"
                            }`}
                          >
                            <BiCalendarEdit className="size-4 text-amber-600" />
                            <span className="text-black">Calificar semana</span>
                          </button>
                        ))}

                      {/* An injustificada keeps its zero on screen, read
                          only: the mark is what sets it. */}
                      {getAbsence(week)?.kind === "injustificada" && (
                        <span className="inline-flex items-center gap-1 rounded-md border border-gray-300 px-2 py-1 text-xs font-medium text-gray-700">
                          <BiCalendarEdit className="size-4 text-red-600" />
                          {`${formatGrade(getDailyWorkGrade(week) ?? 0)}/10`}
                        </span>
                      )}

                      {renderWeekMarkButton(week, {
                        activeKind: getAbsenceOnly(week)?.kind,
                        label: isJustifiedWeek(week)
                          ? "Ausencia justificada"
                          : getAbsenceOnly(week)
                            ? "Ausencia injustificada"
                            : "Ausencia",
                        fallbackIcon: UserMinusIcon,
                        onOpen: () => openAbsenceDialog(week),
                      })}

                      {renderWeekMarkButton(week, {
                        activeKind:
                          getAbsence(week)?.kind === "feriado"
                            ? "feriado"
                            : undefined,
                        label: ABSENCE_KIND_LABELS.feriado,
                        fallbackIcon: CalendarDaysIcon,
                        onOpen: () => openWeekMarkDialog(week, "feriado"),
                      })}

                      {renderWeekMarkButton(week, {
                        activeKind:
                          getAbsence(week)?.kind === "no_califica"
                            ? "no_califica"
                            : undefined,
                        label: ABSENCE_KIND_LABELS.no_califica,
                        fallbackIcon: NoSymbolIcon,
                        onOpen: () => openWeekMarkDialog(week, "no_califica"),
                      })}
                    </div>
                    <div className="flex w-full gap-2 sm:w-auto sm:shrink-0">
                      <button
                        onClick={() => openAssignmentDrawer(week)}
                        disabled={isReadOnly}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-white px-2.5 py-1.5 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 sm:flex-none ${
                          isReadOnly
                            ? "opacity-50 cursor-not-allowed"
                            : "hover:bg-gray-50"
                        }`}
                      >
                        <PlusIcon className="h-4 w-4" />
                        Tarea
                      </button>
                      <button
                        onClick={() => openResourceDrawer(week)}
                        disabled={isReadOnly}
                        className={`inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-white px-2.5 py-1.5 text-sm font-semibold text-gray-900 shadow-sm ring-1 ring-inset ring-gray-300 sm:flex-none ${
                          isReadOnly
                            ? "opacity-50 cursor-not-allowed"
                            : "hover:bg-gray-50"
                        }`}
                      >
                        <PlusIcon className="h-4 w-4" />
                        Recurso
                      </button>
                    </div>
                  </div>

                  {!hasContent && (
                    <p className="text-sm text-gray-500 italic">
                      Sin contenido para esta semana
                    </p>
                  )}

                  {/* Assignments */}
                  {weekAssignments.map((assignment) => (
                    <div
                      key={assignment.id}
                      className="flex items-center justify-between gap-x-6 py-4 border-t border-gray-100"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-x-3">
                          <DocumentTextIcon className="h-5 w-5 text-blue-500 mt-0.5" />
                          <div>
                            <div className="flex items-center gap-2">
                              <p className="text-sm font-semibold text-gray-900">
                                {assignment.title}
                              </p>
                              {assignment.grade !== null ? (
                                <p className="mt-0.5 inline-flex rounded-md px-1.5 py-1 text-xs font-medium text-green-700 ring-1 ring-inset ring-green-600/20">
                                  {assignment.points !== null
                                    ? `${formatGrade(assignment.grade)} / ${formatGrade(assignment.points)} pts`
                                    : `${formatGrade(assignment.grade)} pts`}
                                </p>
                              ) : (
                                <p className="mt-0.5 inline-flex items-center rounded-md px-1.5 py-1 text-xs font-medium text-amber-600 ring-1 ring-inset ring-yellow-600/20">
                                  <FaExclamation className="size-3 mr-0" />{" "}
                                  {assignment.points !== null
                                    ? `Pendiente calificar - ${formatGrade(assignment.points)} pts`
                                    : "Pendiente calificar - "}
                                </p>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-none items-center gap-x-2">
                        {assignment.assignment_file_url && (
                          <a
                            href={assignment.assignment_file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-md bg-white p-2 text-gray-500 hover:text-gray-700 ring-1 ring-inset ring-gray-300"
                          >
                            <DocumentArrowDownIcon className="h-4 w-4" />
                          </a>
                        )}
                        {assignment.grade === null && !isReadOnly && (
                          <button
                            onClick={() => openGradeDialog(assignment)}
                            className="rounded-md bg-primary px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-primary/90"
                          >
                            Calificar
                          </button>
                        )}
                        <Menu as="div" className="relative">
                          <Menu.Button className="block rounded-md p-2 text-gray-500 hover:text-gray-900">
                            <EllipsisVerticalIcon className="h-5 w-5" />
                          </Menu.Button>
                          <Menu.Items className="absolute right-0 z-10 mt-2 w-32 origin-top-right rounded-md bg-white py-2 shadow-lg ring-1 ring-gray-900/5 focus:outline-none">
                            {!isReadOnly && (
                              <>
                                <Menu.Item>
                                  {({ active }) => (
                                    <button
                                      onClick={() =>
                                        openAssignmentDrawer(week, assignment)
                                      }
                                      className={`${
                                        active ? "bg-gray-50" : ""
                                      } block w-full px-3 py-1 text-left text-sm text-gray-900`}
                                    >
                                      Editar
                                    </button>
                                  )}
                                </Menu.Item>
                                <Menu.Item>
                                  {({ active }) => (
                                    <button
                                      onClick={() =>
                                        openGradeDialog(assignment)
                                      }
                                      className={`${
                                        active ? "bg-gray-50" : ""
                                      } block w-full px-3 py-1 text-left text-sm text-gray-900`}
                                    >
                                      Calificar
                                    </button>
                                  )}
                                </Menu.Item>
                                <Menu.Item>
                                  {({ active }) => (
                                    <button
                                      onClick={() =>
                                        openDeleteDialog(
                                          "assignment",
                                          assignment.id,
                                          assignment.title,
                                        )
                                      }
                                      className={`${
                                        active ? "bg-gray-50" : ""
                                      } block w-full px-3 py-1 text-left text-sm text-red-600`}
                                    >
                                      Eliminar
                                    </button>
                                  )}
                                </Menu.Item>
                              </>
                            )}
                          </Menu.Items>
                        </Menu>
                      </div>
                    </div>
                  ))}

                  {/* Resources */}
                  {weekResources.map((resource) => (
                    <div
                      key={resource.id}
                      className="flex items-center justify-between gap-x-6 py-4 border-t border-gray-100"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start gap-x-3">
                          <FolderIcon className="h-5 w-5 text-amber-500 mt-0.5" />
                          <div>
                            <p className="text-sm font-semibold text-gray-900">
                              {resource.title}
                            </p>
                            <p className="mt-0.5 inline-flex rounded-md bg-gray-50 px-1.5 py-0.5 text-xs font-medium text-gray-600 ring-1 ring-inset ring-gray-500/10">
                              Recurso
                            </p>
                          </div>
                        </div>
                      </div>
                      <div className="flex flex-none items-center gap-x-2">
                        {resource.resource_file_url && (
                          <a
                            href={resource.resource_file_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="rounded-md bg-white p-2 text-gray-500 hover:text-gray-700 ring-1 ring-inset ring-gray-300"
                          >
                            <DocumentArrowDownIcon className="h-4 w-4" />
                          </a>
                        )}
                        <Menu as="div" className="relative">
                          <Menu.Button className="block rounded-md p-2 text-gray-500 hover:text-gray-900">
                            <EllipsisVerticalIcon className="h-5 w-5" />
                          </Menu.Button>
                          <Menu.Items className="absolute right-0 z-10 mt-2 w-32 origin-top-right rounded-md bg-white py-2 shadow-lg ring-1 ring-gray-900/5 focus:outline-none">
                            {!isReadOnly && (
                              <>
                                <Menu.Item>
                                  {({ active }) => (
                                    <button
                                      onClick={() =>
                                        openResourceDrawer(week, resource)
                                      }
                                      className={`${
                                        active ? "bg-gray-50" : ""
                                      } block w-full px-3 py-1 text-left text-sm text-gray-900`}
                                    >
                                      Editar
                                    </button>
                                  )}
                                </Menu.Item>
                                <Menu.Item>
                                  {({ active }) => (
                                    <button
                                      onClick={() =>
                                        openDeleteDialog(
                                          "resource",
                                          resource.id,
                                          resource.title,
                                        )
                                      }
                                      className={`${
                                        active ? "bg-gray-50" : ""
                                      } block w-full px-3 py-1 text-left text-sm text-red-600`}
                                    >
                                      Eliminar
                                    </button>
                                  )}
                                </Menu.Item>
                              </>
                            )}
                          </Menu.Items>
                        </Menu>
                      </div>
                    </div>
                  ))}
                </li>
              );
            })}
          </ul>
        </div>

        {/* Evaluaciones del curso Section */}
        {evaluationAssignments.length > 0 && (
          <div className="bg-white rounded-lg border border-gray-200 mb-8">
            <div className="px-6 py-4 border-b border-gray-200">
              <h2 className="text-base font-semibold text-gray-900">
                Evaluaciones del curso
              </h2>
            </div>
            <ul role="list" className="divide-y divide-gray-100">
              {evaluationAssignments.map((assignment) => (
                <li key={assignment.id} className="px-6 py-5">
                  <div className="flex items-center justify-between gap-x-6">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start gap-x-3">
                        {assignment.is_concert &&
                        assignment.title != "Participación en Recital" ? (
                          <GiMusicalNotes className="size-5 text-purple-500 mt-0.5" />
                        ) : assignment.is_exam ? (
                          <ClipboardDocumentCheckIcon className="h-5 w-5 text-amber-600 mt-0.5" />
                        ) : (
                          <GiMusicalScore className="size-5 text-purple-500 mt-0.5" />
                        )}
                        <div>
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-semibold text-gray-900">
                              {assignment.title}
                            </p>
                            {assignment.grade !== null ? (
                              <p className="mt-0.5 inline-flex rounded-md px-1.5 py-1 text-xs font-medium text-green-700 ring-1 ring-inset ring-green-600/20">
                                {assignment.points !== null
                                  ? `${formatGrade(assignment.grade)} / ${formatGrade(assignment.points)} pts`
                                  : `${formatGrade(assignment.grade)} pts`}
                              </p>
                            ) : (
                              <p className="mt-0.5 inline-flex items-center rounded-md px-1.5 py-1 text-xs font-medium text-amber-600 ring-1 ring-inset ring-yellow-600/20">
                                <FaExclamation className="size-3 mr-0" />{" "}
                                {assignment.points !== null
                                  ? `Pendiente calificar - ${formatGrade(assignment.points)} pts`
                                  : "Pendiente calificar - "}
                              </p>
                            )}
                          </div>
                          {assignment.is_concert && (
                            <span className="inline-flex rounded-md bg-gray-50 px-1.5 py-0.5 text-xs font-medium text-gray-700 ring-1 ring-inset ring-gray-600/20">
                              Recital
                            </span>
                          )}
                          {assignment.is_exam && (
                            <span className="inline-flex rounded-md bg-gray-50 px-1.5 py-0.5 text-xs font-medium text-gray-700 ring-1 ring-inset ring-gray-600/20">
                              Examen
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-none items-center gap-x-2">
                      {assignment.grade === null && !isReadOnly && (
                        <button
                          onClick={() => openGradeDialog(assignment)}
                          className="rounded-md bg-primary px-2.5 py-1.5 text-sm font-semibold text-white hover:bg-primary/90"
                        >
                          Calificar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => toggleEvaluation(assignment.id)}
                        aria-expanded={openEvaluationId === assignment.id}
                        aria-controls={`evaluacion-${assignment.id}`}
                        className="inline-flex items-center gap-1.5 rounded-md bg-white px-2 py-1.5 text-sm font-semibold text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gray-900 sm:px-2.5"
                      >
                        <DocumentTextIcon className="h-4 w-4" />
                        <span className="sr-only sm:not-sr-only">
                          Instrucciones
                        </span>
                        <ChevronDownIcon
                          aria-hidden="true"
                          className={`h-4 w-4 transition-transform ${
                            openEvaluationId === assignment.id
                              ? "rotate-180"
                              : ""
                          }`}
                        />
                      </button>
                    </div>
                  </div>
                  {openEvaluationId === assignment.id && (
                    <div id={`evaluacion-${assignment.id}`}>
                      <EvaluationDetails
                        assignment={assignment}
                        readOnly={isReadOnly}
                        saving={evaluationSaving}
                        onSave={(draft) => handleSaveEvaluation(assignment, draft)}
                        onAttachFile={(file) =>
                          handleAttachEvaluationFile(assignment, file)
                        }
                        onRemoveFile={() =>
                          handleRemoveEvaluationFile(assignment)
                        }
                      />
                    </div>
                  )}
                </li>
              ))}
            </ul>
            <div className="px-6 py-4 border-t border-gray-200 bg-gray-50">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-medium text-gray-900">
                    Asignar puntos de Trabajo Cotidiano
                  </p>
                  <p className="text-xs text-gray-500">
                    Asigna automáticamente 10 puntos a todas las semanas del
                    curso
                  </p>
                </div>
                <button
                  onClick={handleAssignAllDailyWorkPoints}
                  disabled={submitting || isReadOnly}
                  className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <BiCalendarEdit className="h-4 w-4" />
                  {submitting ? "Asignando..." : "Asignar puntos"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Final Grade Section */}
        <div className="bg-white rounded-lg border border-gray-200 p-6 mb-10">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-base font-semibold text-gray-900">
              Resumen y Calificación Final
            </h2>
            {enrollment.status === "cursando" && (
              <button
                onClick={openFinalizeDialog}
                className="inline-flex items-center gap-2 rounded-md bg-primary px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-primary/90"
              >
                <AcademicCapIcon className="h-5 w-5" />
                Finalizar Curso
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-4 mb-4">
            <div className="shadow-md rounded-lg p-4">
              <dt className="text-sm font-medium text-blue-700 flex items-center gap-1">
                Trabajo Cotidiano (50%)
                <button
                  onClick={() => setDailyWorkInfoDialogOpen(true)}
                  className="inline-flex items-center justify-center w-4 h-4 rounded-full bg-blue-100 hover:bg-blue-200 text-blue-700"
                  title="Información sobre Trabajo Cotidiano"
                >
                  <InformationCircleIcon className="w-3 h-3" />
                </button>
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-blue-900">
                {calculateDailyWorkPercentage().toFixed(1)}%
              </dd>
              {/* Says out loud why the division changed, so nobody has to
                  guess why the percentage looks different. */}
              {countedWeekCount(enrollment.week_duration, absences) <
                enrollment.week_duration && (
                <p className="mt-1 text-xs text-blue-700">
                  {`Promedio sobre ${countedWeekCount(
                    enrollment.week_duration,
                    absences,
                  )} de ${enrollment.week_duration} semanas (${
                    enrollment.week_duration -
                    countedWeekCount(enrollment.week_duration, absences)
                  } sin calificar)`}
                </p>
              )}
            </div>
            <div className="shadow-md rounded-lg p-4">
              <dt className="text-sm font-medium text-amber-700">
                Examen Final (40%)
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-amber-900">
                {calculateExamPercentage().toFixed(1)}%
              </dd>
            </div>
            <div className="shadow-md rounded-lg p-4">
              <dt className="text-sm font-medium text-purple-700">
                Participación en Recital (10%)
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-purple-900">
                {calculateConcertPercentage().toFixed(1)}%
              </dd>
            </div>
            <div className="shadow-md rounded-lg p-4">
              <dt className="text-sm font-medium text-green-700">
                Calificación Final
              </dt>
              <dd className="mt-1 text-2xl font-semibold text-green-900">
                {calculateFinalGrade().toFixed(1)}
              </dd>
            </div>
          </div>

          {enrollment.professor_observation && (
            <div className="mt-4 bg-gray-50 rounded-lg p-4">
              <dt className="text-sm font-medium text-gray-500">
                Observación del Profesor
              </dt>
              <dd className="mt-1 text-sm text-gray-900">
                {enrollment.professor_observation}
              </dd>
            </div>
          )}
        </div>
      </div>

      {/* Drawers and Dialogs */}
      <AssignmentDrawer
        isOpen={assignmentDrawerOpen}
        onClose={() => setAssignmentDrawerOpen(false)}
        onAssignmentSaved={fetchCourseData}
        enrollmentId={enrollmentId || ""}
        week={selectedWeek}
        editingAssignment={editingAssignment}
        courseName={enrollment.course.name}
        studentName={`${enrollment.student.first_name} ${enrollment.student.last_name}`}
      />

      <ResourceDrawer
        isOpen={resourceDrawerOpen}
        onClose={() => setResourceDrawerOpen(false)}
        onResourceSaved={fetchCourseData}
        enrollmentId={enrollmentId || ""}
        week={selectedWeek}
        editingResource={editingResource}
        courseName={enrollment.course.name}
        studentName={`${enrollment.student.first_name} ${enrollment.student.last_name}`}
      />

      {/* Grade Dialog */}
      <Dialog
        open={gradeDialogOpen}
        onClose={() => setGradeDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-gray-500/75" />
        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <DialogPanel className="relative w-full max-w-lg transform overflow-hidden rounded-lg bg-white p-6 shadow-xl">
              <div className="absolute right-0 top-0 pr-4 pt-4">
                <button
                  onClick={() => setGradeDialogOpen(false)}
                  className="rounded-md bg-white text-gray-400 hover:text-gray-500"
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>
              <div className="sm:flex sm:items-start">
                <div className="mx-auto flex size-12 shrink-0 items-center justify-center rounded-full bg-green-100 sm:mx-0 sm:size-10">
                  <CheckCircleIcon className="size-6 text-green-600" />
                </div>
                <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left flex-1">
                  <DialogTitle
                    as="h3"
                    className="text-base font-semibold text-gray-900"
                  >
                    Calificar Tarea
                  </DialogTitle>
                  <p className="mt-1 text-sm text-gray-500">
                    {gradingAssignment?.title}
                  </p>
                  <div className="mt-4 space-y-4">
                    <div>
                      <label className="block text-start text-sm font-medium text-gray-900">
                        {gradingAssignment?.points != null
                          ? `Puntos obtenidos (máximo ${formatGrade(gradingAssignment.points)})`
                          : "Puntos obtenidos"}
                      </label>
                      {/* text, not number: a number input drops the comma. */}
                      <input
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        /* Headless UI decides initial focus, so
                           `data-autofocus` is how it is told to pick this
                           field; an existing grade starts selected so typing
                           replaces it. */
                        autoFocus
                        data-autofocus
                        onFocus={(e) => e.target.select()}
                        value={formGrade}
                        onChange={(e) => {
                          const next = e.target.value.replace(".", ",");
                          if (!isPartialGradeInput(next)) return;
                          setFormGrade(next);
                          setFormGradeError(null);
                        }}
                        /* Enter saves, as on the teacher's page. Only on the
                           points field -- the Comentario textarea below needs
                           Enter for line breaks. */
                        onKeyDown={(e) => {
                          if (e.key === "Enter") handleSaveGrade();
                        }}
                        aria-invalid={formGradeError ? true : undefined}
                        className={`mt-1 block w-full rounded-md px-3 py-1.5 text-sm outline-1 -outline-offset-1 focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                          formGradeError
                            ? "outline-red-400 focus-visible:outline-red-500"
                            : "outline-gray-300 focus-visible:outline-gray-900"
                        }`}
                        placeholder="Por ejemplo: 7,5"
                      />
                      {formGradeError && (
                        <p className="mt-1.5 text-start text-sm text-red-600">
                          {formGradeError}
                        </p>
                      )}
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Comentario
                      </label>
                      <textarea
                        rows={3}
                        value={formCommentGrade}
                        onChange={(e) => setFormCommentGrade(e.target.value)}
                        className="mt-1 block w-full rounded-md border-gray-300 px-3 py-1.5 text-sm"
                        placeholder="Comentario sobre la calificación..."
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-5 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  disabled={submitting || isReadOnly}
                  onClick={handleSaveGrade}
                  className="inline-flex w-full justify-center rounded-md bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed sm:ml-3 sm:w-auto"
                >
                  {submitting ? "Guardando..." : "Guardar Calificación"}
                </button>
                <button
                  type="button"
                  onClick={() => setGradeDialogOpen(false)}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cancelar
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Instructions Dialog */}

      {/* Finalize Dialog */}
      <Dialog
        open={finalizeDialogOpen}
        onClose={() => setFinalizeDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-gray-500/75" />
        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <DialogPanel className="relative w-full max-w-lg transform overflow-hidden rounded-lg bg-white p-6 shadow-xl">
              <div className="absolute right-0 top-0 pr-4 pt-4">
                <button
                  onClick={() => setFinalizeDialogOpen(false)}
                  className="rounded-md bg-white text-gray-400 hover:text-gray-500"
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>
              <div className="sm:flex sm:items-start">
                <div className="mx-auto flex size-12 shrink-0 items-center justify-center rounded-full bg-yellow-100 sm:mx-0 sm:size-10">
                  <AcademicCapIcon className="size-6 text-yellow-600" />
                </div>
                <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left flex-1">
                  <DialogTitle
                    as="h3"
                    className="text-base font-semibold text-gray-900"
                  >
                    Finalizar Curso
                  </DialogTitle>
                  <div className="mt-2 rounded-md bg-yellow-50 border border-yellow-200 px-3 py-2">
                    <p className="text-sm text-yellow-800">
                      Esta acción cambiará el estado del estudiante a Aprobado o
                      Reprobado.
                    </p>
                  </div>
                  <div className="mt-4 space-y-4">
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Calificación Final (calculada automáticamente)
                      </label>
                      <input
                        type="text"
                        value={formFinalGrade}
                        disabled
                        className="mt-1 block w-full rounded-md bg-gray-100 px-3 py-1.5 text-sm font-semibold cursor-not-allowed"
                      />
                      <p className="mt-1 text-xs text-gray-500">
                        Basada en: 50% Trabajo Cotidiano + 40% Examen + 10%
                        Participación en Recital
                      </p>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Estado Final (basado en nota ≥ 70)
                      </label>
                      <div
                        className={`mt-1 block w-full rounded-md px-3 py-1.5 text-sm font-semibold cursor-not-allowed ${
                          formStatus === "aprobado"
                            ? "bg-green-100 text-green-800"
                            : "bg-red-100 text-red-800"
                        }`}
                      >
                        {formStatus === "aprobado" ? "Aprobado" : "Reprobado"}
                      </div>
                    </div>
                    <div>
                      <label className="block text-sm font-medium text-gray-900">
                        Observación del Profesor
                      </label>
                      <textarea
                        rows={3}
                        value={formObservation}
                        onChange={(e) => setFormObservation(e.target.value)}
                        className="mt-1 block w-full rounded-md border-gray-300 px-3 py-1.5 text-sm"
                        placeholder="Observaciones finales..."
                      />
                    </div>
                  </div>
                </div>
              </div>
              <div className="mt-5 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleFinalize}
                  className={`inline-flex w-full justify-center rounded-md px-3 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:ml-3 sm:w-auto ${
                    formStatus === "aprobado"
                      ? "bg-green-600 hover:bg-green-500"
                      : "bg-red-600 hover:bg-red-500"
                  }`}
                >
                  {submitting
                    ? "Guardando..."
                    : `Marcar como ${
                        formStatus === "aprobado" ? "Aprobado" : "Reprobado"
                      }`}
                </button>
                <button
                  type="button"
                  onClick={() => setFinalizeDialogOpen(false)}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cancelar
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Delete Confirmation Dialog */}
      <Dialog
        open={deleteDialogOpen}
        onClose={() => {
          setDeleteDialogOpen(false);
          setDeletingItem(null);
        }}
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-gray-500/75" />
        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <DialogPanel className="relative w-full max-w-lg transform overflow-hidden rounded-lg bg-white p-6 shadow-xl">
              <div className="sm:flex sm:items-start">
                <div className="mx-auto flex size-12 shrink-0 items-center justify-center rounded-full bg-red-100 sm:mx-0 sm:size-10">
                  <ExclamationTriangleIcon className="size-6 text-red-600" />
                </div>
                <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left">
                  <DialogTitle
                    as="h3"
                    className="text-base font-semibold text-gray-900"
                  >
                    Eliminar{" "}
                    {deletingItem?.type === "assignment" ? "Tarea" : "Recurso"}
                  </DialogTitle>
                  <p className="mt-2 text-sm text-gray-500">
                    ¿Estás seguro de que deseas eliminar{" "}
                    <span className="font-medium text-gray-900">
                      "{deletingItem?.title}"
                    </span>
                    ?
                  </p>
                </div>
              </div>
              <div className="mt-5 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  disabled={submitting}
                  onClick={handleConfirmDelete}
                  className="inline-flex w-full justify-center rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white hover:bg-red-500 disabled:opacity-50 sm:ml-3 sm:w-auto"
                >
                  {submitting ? "Eliminando..." : "Eliminar"}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setDeleteDialogOpen(false);
                    setDeletingItem(null);
                  }}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cancelar
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Daily Work Info Dialog */}
      <Dialog
        open={dailyWorkInfoDialogOpen}
        onClose={() => setDailyWorkInfoDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-gray-500/75" />
        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <DialogPanel className="relative w-full max-w-lg transform overflow-hidden rounded-lg bg-white p-6 shadow-xl">
              <div className="absolute right-0 top-0 pr-4 pt-4">
                <button
                  type="button"
                  className="rounded-md bg-white text-gray-400 hover:text-gray-500"
                  onClick={() => setDailyWorkInfoDialogOpen(false)}
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>
              <div className="sm:flex sm:items-start">
                <div className="mx-auto flex size-12 shrink-0 items-center justify-center rounded-full bg-blue-100 sm:mx-0 sm:size-10">
                  <InformationCircleIcon
                    className="size-6 text-blue-600"
                    aria-hidden="true"
                  />
                </div>
                <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left flex-1">
                  <DialogTitle
                    as="h3"
                    className="text-base font-semibold text-gray-900"
                  >
                    Trabajo Cotidiano (50%)
                  </DialogTitle>
                  <div className="mt-2">
                    <p className="text-sm text-gray-700">
                      El{" "}
                      <span className="font-semibold">Trabajo Cotidiano</span>{" "}
                      representa el 50% de la calificación final y se calcula
                      sumando:
                    </p>
                    <ul className="mt-3 space-y-2 text-sm text-gray-700">
                      <li className="flex items-start gap-2">
                        <span className="text-blue-600 font-semibold">•</span>
                        <span>
                          Los puntos de{" "}
                          <span className="font-semibold">
                            todas las semanas
                          </span>{" "}
                          del curso (máximo 10 puntos por semana)
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-600 font-semibold">•</span>
                        <span>
                          Los puntos de{" "}
                          <span className="font-semibold">
                            Asistencia a Recital 1
                          </span>{" "}
                          (máximo 10 puntos)
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-600 font-semibold">•</span>
                        <span>
                          Los puntos de{" "}
                          <span className="font-semibold">
                            Asistencia a Recital 2
                          </span>{" "}
                          (máximo 10 puntos)
                        </span>
                      </li>
                      <li className="flex items-start gap-2">
                        <span className="text-blue-600 font-semibold">•</span>
                        <span>
                          Los puntos de{" "}
                          <span className="font-semibold">
                            Asistencia a Recital 3
                          </span>{" "}
                          (máximo 10 puntos)
                        </span>
                      </li>
                    </ul>
                    <p className="mt-3 text-sm text-gray-600 italic">
                      Nota: Las asistencias a recitales se califican en la
                      sección "Evaluaciones del curso".
                    </p>
                  </div>
                </div>
              </div>
              <div className="mt-5 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  onClick={() => setDailyWorkInfoDialogOpen(false)}
                  className="inline-flex w-full justify-center rounded-md bg-blue-600 px-3 py-2 text-sm font-semibold text-white shadow-xs hover:bg-blue-500 sm:ml-3 sm:w-auto"
                >
                  Entendido
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Week mark dialog. Ausencia offers its two kinds; Feriado and No se
          califica are a single kind each, so theirs only confirms and takes a
          note. */}
      <Dialog
        open={absenceDialogOpen}
        onClose={() => setAbsenceDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop
          transition
          className="fixed inset-0 bg-gray-500/75 transition-opacity data-closed:opacity-0 data-enter:duration-300 data-enter:ease-out data-leave:duration-200 data-leave:ease-in"
        />

        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
            <DialogPanel
              transition
              className="relative w-full transform overflow-hidden rounded-lg bg-white px-4 pt-5 pb-4 text-left shadow-xl transition-all data-closed:translate-y-4 data-closed:opacity-0 data-enter:duration-300 data-enter:ease-out data-leave:duration-200 data-leave:ease-in sm:my-8 sm:w-full sm:max-w-lg sm:p-6 data-closed:sm:translate-y-0 data-closed:sm:scale-95"
            >
              <div className="absolute right-0 top-0 pr-4 pt-4">
                <button
                  type="button"
                  className="rounded-md bg-white text-gray-400 hover:text-gray-500"
                  onClick={() => setAbsenceDialogOpen(false)}
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>

              <DialogTitle
                as="h3"
                className="text-base font-semibold text-gray-900"
              >
                {`${
                  absenceDialogMode === "ausencia"
                    ? "Ausencia"
                    : ABSENCE_KIND_LABELS[absenceDialogMode]
                } - Semana ${selectedAbsenceWeek ?? ""}`}
              </DialogTitle>

              {absenceDialogMode === "ausencia" && (
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFormAbsenceKind("justificada")}
                    className={`rounded-md px-3 py-2 text-sm font-semibold ring-1 ring-inset ${
                      formAbsenceKind === "justificada"
                        ? "bg-blue-50 text-blue-700 ring-blue-300"
                        : "bg-white text-gray-700 ring-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    Justificada
                  </button>
                  <button
                    type="button"
                    onClick={() => setFormAbsenceKind("injustificada")}
                    className={`rounded-md px-3 py-2 text-sm font-semibold ring-1 ring-inset ${
                      formAbsenceKind === "injustificada"
                        ? "bg-red-50 text-red-700 ring-red-300"
                        : "bg-white text-gray-700 ring-gray-300 hover:bg-gray-50"
                    }`}
                  >
                    Injustificada
                  </button>
                </div>
              )}

              {/* Fixed height so the dialog does not resize when the kind
                  changes. */}
              <div className="mt-4 h-56 overflow-y-auto">
                {isUncountedKind(formAbsenceKind) ? (
                  <div>
                    <div className="rounded-md bg-blue-50 p-3 text-sm text-blue-800">
                      {`Esta semana no se tomará en cuenta para la nota de trabajo cotidiano: el promedio se calculará sobre las demás semanas del curso.`}
                    </div>
                    <label
                      htmlFor="admin-absence-reason"
                      className="mt-4 block text-sm/6 font-medium text-gray-900"
                    >
                      Detalle (opcional)
                    </label>
                    <textarea
                      id="admin-absence-reason"
                      rows={3}
                      value={formAbsenceReason}
                      onChange={(e) => setFormAbsenceReason(e.target.value)}
                      className="mt-1 block w-full rounded-md bg-white px-3 py-1.5 text-base text-gray-900 outline-1 -outline-offset-1 outline-gray-300 placeholder:text-gray-400 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gray-900 sm:text-sm/6"
                      placeholder={
                        absenceDialogMode === "feriado"
                          ? "Por ejemplo: Semana Santa, día feriado..."
                          : absenceDialogMode === "no_califica"
                            ? "Por ejemplo: semana de ensayo, sin contenido evaluable..."
                            : "Por ejemplo: cita médica, actividad escolar..."
                      }
                    />
                  </div>
                ) : (
                  <div className="flex items-start gap-3 rounded-md bg-amber-50 p-3 text-sm text-amber-800">
                    <ExclamationTriangleIcon
                      aria-hidden="true"
                      className="size-5 shrink-0 text-amber-600"
                    />
                    <span>
                      {`La nota de trabajo cotidiano de esta semana se guardará en 0 y sí contará para el promedio del curso.`}
                    </span>
                  </div>
                )}
              </div>

              <div className="mt-5 sm:mt-4 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  disabled={submitting || isReadOnly}
                  onClick={handleSaveAbsence}
                  className="inline-flex w-full justify-center rounded-md bg-primary px-3 py-2 text-sm font-semibold text-white shadow-xs hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed sm:ml-3 sm:w-auto"
                >
                  {submitting ? "Guardando..." : "Guardar"}
                </button>
                <button
                  type="button"
                  onClick={() => setAbsenceDialogOpen(false)}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cancelar
                </button>
                {selectedAbsenceWeek !== null &&
                  getAbsence(selectedAbsenceWeek) && (
                    <button
                      type="button"
                      disabled={submitting || isReadOnly}
                      onClick={handleClearWeekMark}
                      className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-red-600 shadow-xs ring-1 ring-inset ring-red-300 hover:bg-red-50 disabled:opacity-50 disabled:cursor-not-allowed sm:mt-0 sm:mr-auto sm:w-auto"
                    >
                      Quitar marca
                    </button>
                  )}
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Clear week mark confirmation, from the X on a mark that is set. */}
      <Dialog
        open={clearMarkDialogOpen}
        onClose={() => setClearMarkDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop
          transition
          className="fixed inset-0 bg-gray-500/75 transition-opacity data-closed:opacity-0 data-enter:duration-300 data-enter:ease-out data-leave:duration-200 data-leave:ease-in"
        />

        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
            <DialogPanel
              transition
              className="relative w-full transform overflow-hidden rounded-lg bg-white px-4 pt-5 pb-4 text-left shadow-xl transition-all data-closed:translate-y-4 data-closed:opacity-0 data-enter:duration-300 data-enter:ease-out data-leave:duration-200 data-leave:ease-in sm:my-8 sm:w-full sm:max-w-lg sm:p-6 data-closed:sm:translate-y-0 data-closed:sm:scale-95"
            >
              <DialogTitle
                as="h3"
                className="text-base font-semibold text-gray-900"
              >
                {`Quitar marca - Semana ${selectedAbsenceWeek ?? ""}`}
              </DialogTitle>

              <div className="mt-4 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
                {`La semana ${
                  selectedAbsenceWeek ?? ""
                } volverá a contar para el promedio de trabajo cotidiano y quedará sin calificar, lista para que le pongas nota.`}
              </div>

              <div className="mt-5 sm:mt-4 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  disabled={submitting || isReadOnly}
                  onClick={handleClearWeekMark}
                  className="inline-flex w-full justify-center rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white shadow-xs hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed sm:ml-3 sm:w-auto"
                >
                  {submitting ? "Quitando..." : "Quitar marca"}
                </button>
                <button
                  type="button"
                  onClick={() => setClearMarkDialogOpen(false)}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cancelar
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Clear week grade confirmation. Reached from the X on a week that
          already has a grade. */}
      <Dialog
        open={clearGradeDialogOpen}
        onClose={() => setClearGradeDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop
          transition
          className="fixed inset-0 bg-gray-500/75 transition-opacity data-closed:opacity-0 data-enter:duration-300 data-enter:ease-out data-leave:duration-200 data-leave:ease-in"
        />

        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
            <DialogPanel
              transition
              className="relative w-full transform overflow-hidden rounded-lg bg-white px-4 pt-5 pb-4 text-left shadow-xl transition-all data-closed:translate-y-4 data-closed:opacity-0 data-enter:duration-300 data-enter:ease-out data-leave:duration-200 data-leave:ease-in sm:my-8 sm:w-full sm:max-w-lg sm:p-6 data-closed:sm:translate-y-0 data-closed:sm:scale-95"
            >
              <DialogTitle
                as="h3"
                className="text-base font-semibold text-gray-900"
              >
                {`Quitar nota - Semana ${selectedDailyWorkWeek ?? ""}`}
              </DialogTitle>

              <div className="mt-4 rounded-md bg-gray-50 p-3 text-sm text-gray-700">
                {`La semana ${
                  selectedDailyWorkWeek ?? ""
                } quedará sin calificar. Seguirá contando para el promedio de trabajo cotidiano, así que hasta que le pongas una nota contará como cero.`}
              </div>

              <div className="mt-5 sm:mt-4 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  disabled={submitting || isReadOnly}
                  onClick={handleClearWeekGrade}
                  className="inline-flex w-full justify-center rounded-md bg-red-600 px-3 py-2 text-sm font-semibold text-white shadow-xs hover:bg-red-500 disabled:opacity-50 disabled:cursor-not-allowed sm:ml-3 sm:w-auto"
                >
                  {submitting ? "Quitando..." : "Quitar nota"}
                </button>
                <button
                  type="button"
                  onClick={() => setClearGradeDialogOpen(false)}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cancelar
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Daily Work Dialog */}
      <Dialog
        open={dailyWorkDialogOpen}
        onClose={() => setDailyWorkDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-gray-500/75" />
        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-center justify-center p-4">
            <DialogPanel className="relative w-full max-w-lg transform overflow-hidden rounded-lg bg-white p-6 shadow-xl">
              <div className="absolute right-0 top-0 pr-4 pt-4">
                <button
                  onClick={() => setDailyWorkDialogOpen(false)}
                  className="rounded-md bg-white text-gray-400 hover:text-gray-500"
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>
              <div className="sm:flex sm:items-start">
                <div className="mx-auto flex size-12 shrink-0 items-center justify-center rounded-full bg-blue-100 sm:mx-0 sm:size-10">
                  <BiCalendarEdit className="size-6 text-blue-600" />
                </div>
                <div className="mt-3 text-center sm:mt-0 sm:ml-4 sm:text-left flex-1">
                  <DialogTitle
                    as="h3"
                    className="text-base font-semibold text-gray-900"
                  >
                    Trabajo Cotidiano - Semana {selectedDailyWorkWeek}
                  </DialogTitle>
                  <p className="mt-1 text-sm text-gray-500">
                    Califica el trabajo cotidiano del estudiante (máximo 10
                    puntos, con un decimal: 7,5)
                  </p>
                  <div className="mt-4">
                    <label className="block text-start text-sm font-medium text-gray-900">
                      Puntos (0 a 10)
                    </label>
                    {/* text, not number: a number input drops the comma. */}
                    <input
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      /* Headless UI decides initial focus, so
                         `data-autofocus` is how it is told to pick this
                         field; an existing grade starts selected so typing
                         replaces it. */
                      autoFocus
                      data-autofocus
                      onFocus={(e) => e.target.select()}
                      value={formDailyWorkGrade}
                      onChange={(e) => {
                        const next = e.target.value.replace(".", ",");
                        if (!isPartialGradeInput(next)) return;
                        setFormDailyWorkGrade(next);
                        setFormDailyWorkError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") handleSaveDailyWork();
                      }}
                      aria-invalid={formDailyWorkError ? true : undefined}
                      className={`mt-1 block w-full rounded-md px-3 py-1.5 text-sm outline-1 -outline-offset-1 focus-visible:outline-2 focus-visible:-outline-offset-2 ${
                        formDailyWorkError
                          ? "outline-red-400 focus-visible:outline-red-500"
                          : "outline-gray-300 focus-visible:outline-gray-900"
                      }`}
                      placeholder="Por ejemplo: 7,5"
                    />
                    {formDailyWorkError && (
                      <p className="mt-1.5 text-start text-sm text-red-600">
                        {formDailyWorkError}
                      </p>
                    )}
                  </div>
                </div>
              </div>
              <div className="mt-5 sm:flex sm:flex-row-reverse">
                <button
                  type="button"
                  disabled={submitting || isReadOnly}
                  onClick={handleSaveDailyWork}
                  className="inline-flex w-full justify-center rounded-md bg-primary px-3 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50 disabled:cursor-not-allowed sm:ml-3 sm:w-auto"
                >
                  {submitting ? "Guardando..." : "Guardar"}
                </button>
                <button
                  type="button"
                  onClick={() => setDailyWorkDialogOpen(false)}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cancelar
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Assign Subject Dialog (for matricula enrollments) */}
      <Dialog
        open={assignCourseDialogOpen}
        onClose={() => setAssignCourseDialogOpen(false)}
        className="relative z-50"
      >
        <DialogBackdrop className="fixed inset-0 bg-gray-500/75" />
        <div className="fixed inset-0 z-50 w-screen overflow-y-auto">
          <div className="flex min-h-full items-end justify-center p-4 text-center sm:items-center sm:p-0">
            <DialogPanel className="relative w-full max-w-lg transform overflow-hidden rounded-lg bg-white px-4 pt-5 pb-4 text-left shadow-xl sm:my-8 sm:p-6">
              <div className="absolute right-0 top-0 pr-4 pt-4">
                <button
                  type="button"
                  className="rounded-md bg-white text-gray-400 hover:text-gray-500"
                  onClick={() => setAssignCourseDialogOpen(false)}
                >
                  <XMarkIcon className="h-6 w-6" />
                </button>
              </div>
              <DialogTitle
                as="h3"
                className="text-base font-semibold text-gray-900"
              >
                Asignar asignatura
              </DialogTitle>
              <p className="mt-1 text-sm text-gray-500">
                Seleccione la asignatura específica para esta matrícula.
              </p>
              <div className="mt-4">
                <input
                  type="text"
                  value={assignCourseSearch}
                  onChange={(e) => setAssignCourseSearch(e.target.value)}
                  placeholder="Buscar por código o nombre..."
                  className="block w-full rounded-md bg-white px-3 py-1.5 text-base text-gray-900 outline-1 -outline-offset-1 outline-gray-300 placeholder:text-gray-400 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gray-900 sm:text-sm/6"
                />
                <ul className="mt-2 max-h-64 overflow-auto divide-y divide-gray-100 rounded-md border border-gray-200">
                  {assignCourseOptions.length === 0 ? (
                    <li className="px-3 py-3 text-sm text-gray-500">
                      No hay asignaturas que coincidan.
                    </li>
                  ) : (
                    assignCourseOptions.map((c) => (
                      <li key={c.id}>
                        <button
                          type="button"
                          disabled={submitting}
                          onClick={() => handleAssignCourse(c.id)}
                          className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-gray-50 disabled:opacity-50"
                        >
                          <span className="font-medium text-gray-900">
                            {c.name}
                          </span>
                          <span className="text-xs text-gray-500">{c.code}</span>
                        </button>
                      </li>
                    ))
                  )}
                </ul>
              </div>
              <div className="mt-5 sm:mt-4 sm:flex sm:flex-row-reverse">
                {courseData?.enrollment.assigned_course && (
                  <button
                    type="button"
                    disabled={submitting}
                    onClick={() => handleAssignCourse(null)}
                    className="inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-red-600 shadow-xs ring-1 ring-inset ring-red-300 hover:bg-red-50 disabled:opacity-50 sm:ml-3 sm:w-auto"
                  >
                    Quitar asignatura
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setAssignCourseDialogOpen(false)}
                  className="mt-3 inline-flex w-full justify-center rounded-md bg-white px-3 py-2 text-sm font-semibold text-gray-900 shadow-xs ring-1 ring-inset ring-gray-300 hover:bg-gray-50 sm:mt-0 sm:w-auto"
                >
                  Cerrar
                </button>
              </div>
            </DialogPanel>
          </div>
        </div>
      </Dialog>

      {/* Success Notification */}
      {typeof document !== "undefined" &&
        createPortal(
          <div
            aria-live="assertive"
            className="pointer-events-none fixed inset-0 flex items-end px-4 py-6 sm:items-start sm:p-6 z-[9999]"
          >
            <div className="flex w-full flex-col items-center space-y-4 sm:items-end">
              <Transition show={showSuccessNotification}>
                <div className="pointer-events-auto w-full max-w-sm rounded-lg bg-white shadow-lg outline-1 outline-black/5 ring-1 ring-black/5 transition data-closed:opacity-0 data-enter:transform data-enter:duration-300 data-enter:ease-out data-closed:data-enter:translate-y-2 data-leave:duration-100 data-leave:ease-in data-closed:data-enter:sm:translate-x-2 data-closed:data-enter:sm:translate-y-0">
                  <div className="p-4">
                    <div className="flex items-start">
                      <div className="shrink-0">
                        <CheckCircleIcon
                          aria-hidden="true"
                          className="size-6 text-primary"
                        />
                      </div>
                      <div className="ml-3 w-0 flex-1 pt-0.5">
                        <p className="text-sm font-medium text-gray-900">
                          ¡Éxito!
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                          {notificationMessage}
                        </p>
                      </div>
                      <div className="ml-4 flex shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowSuccessNotification(false)}
                          className="inline-flex hover:cursor-pointer rounded-md text-gray-400 hover:text-gray-500 focus:outline-2 focus:outline-offset-2 focus:outline-gray-900"
                        >
                          <span className="sr-only">Cerrar</span>
                          <XMarkIcon aria-hidden="true" className="size-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </Transition>
            </div>
          </div>,
          document.body,
        )}

      {/* Error Notification */}
      {typeof document !== "undefined" &&
        createPortal(
          <div
            aria-live="assertive"
            className="pointer-events-none fixed inset-0 flex items-end px-4 py-6 sm:items-start sm:p-6 z-[9999]"
          >
            <div className="flex w-full flex-col items-center space-y-4 sm:items-end">
              <Transition show={showErrorNotification}>
                <div className="pointer-events-auto w-full max-w-sm rounded-lg bg-white shadow-lg outline-1 outline-black/5 ring-1 ring-black/5 transition data-closed:opacity-0 data-enter:transform data-enter:duration-300 data-enter:ease-out data-closed:data-enter:translate-y-2 data-leave:duration-100 data-leave:ease-in data-closed:data-enter:sm:translate-x-2 data-closed:data-enter:sm:translate-y-0">
                  <div className="p-4">
                    <div className="flex items-start">
                      <div className="shrink-0">
                        <XCircleIcon
                          aria-hidden="true"
                          className="size-6 text-red-600"
                        />
                      </div>
                      <div className="ml-3 w-0 flex-1 pt-0.5">
                        <p className="text-sm font-medium text-gray-900">
                          Error
                        </p>
                        <p className="mt-1 text-sm text-gray-500">
                          {notificationMessage}
                        </p>
                      </div>
                      <div className="ml-4 flex shrink-0">
                        <button
                          type="button"
                          onClick={() => setShowErrorNotification(false)}
                          className="inline-flex hover:cursor-pointer rounded-md text-gray-400 hover:text-gray-500 focus:outline-2 focus:outline-offset-2 focus:outline-gray-900"
                        >
                          <span className="sr-only">Cerrar</span>
                          <XMarkIcon aria-hidden="true" className="size-5" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              </Transition>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}

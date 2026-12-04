"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowDown,
  ArrowUp,
  Check,
  CheckCheck,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Copy,
  GripVertical,
  ImagePlus,
  Info,
  LockKeyhole,
  Plus,
  Save,
  Settings2,
  ShieldCheck,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { api, dateLabel, uploadFile } from "@/lib/client";
import { newExam, newQuestion } from "@/lib/exam-defaults";
import { DEMO } from "@/lib/config";
import {
  QUESTION_TYPES,
  totalPoints,
  type Exam,
  type Question,
  type QuestionType,
} from "@/lib/types";
import { examSchema } from "@/lib/validation";
import { useApp } from "./providers";
import { Shell } from "./shell";
import { Badge, Spinner } from "./ui";
import { ShareExam } from "./share-exam";
type Editable = ReturnType<typeof newExam>;
const localDate = (iso: string) => {
  if (!iso || !Number.isFinite(Date.parse(iso))) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
};
export function ExamEditor({ id }: { id?: string }) {
  const { user, toast } = useApp();
  const [exam, setExam] = useState<Editable>(() => newExam());
  const [stored, setStored] = useState<Exam | null>(null);
  const [loading, setLoading] = useState(!!id);
  const [error, setError] = useState("");
  const [step, setStep] = useState(0);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [share, setShare] = useState<Exam | null>(null);
  const [pro, setPro] = useState(false);
  const router = useRouter();
  useEffect(() => {
    if (user?.role === "teacher" && !DEMO)
      void api<{ pro: boolean }>("/api/billing")
        .then((value) => setPro(value.pro))
        .catch(() => {});
  }, [user?.id, user?.role]);
  useEffect(() => {
    if (!user) return;
    if (id) {
      api<Exam>(`/api/exams/${id}`)
        .then((e) => {
          setExam(e);
          setStored(e);
        })
        .catch((e) => setError(e.message))
        .finally(() => setLoading(false));
    } else setExam((e) => ({ ...e, teacherName: user.name }));
  }, [id, user]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const locked = !!stored && Date.now() >= Date.parse(stored.startsAt);
  const monitoring = exam.monitoring || {
    camera: false,
    recording: false,
    recordAudio: false,
    faceDetection: false,
    phoneDetection: false,
    answerReview: false,
  };
  function update<K extends keyof Editable>(key: K, value: Editable[K]) {
    setExam((e) => ({ ...e, [key]: value }));
    setDirty(true);
  }
  function updateQuestion(index: number, change: Partial<Question>) {
    update(
      "questions",
      exam.questions.map((q, i) => (i === index ? { ...q, ...change } : q)),
    );
  }
  function changeType(index: number, type: QuestionType) {
    const options =
      type === "true_false"
        ? ["True", "False"]
        : ["single", "multiple"].includes(type)
          ? ["Option A", "Option B", "Option C", "Option D"]
          : type === "matching"
            ? ["Term 1 → Definition 1", "Term 2 → Definition 2"]
            : type === "ordering"
              ? ["First item", "Second item", "Third item"]
              : [];
    updateQuestion(index, { type, options, correctAnswers: [] });
  }
  function move(index: number, direction: number) {
    const list = [...exam.questions];
    [list[index], list[index + direction]] = [
      list[index + direction],
      list[index],
    ];
    update("questions", list);
  }
  async function save(status: Exam["status"]) {
    if (
      exam.questions.some((q) => !Number.isFinite(q.points) || q.points < 0.5)
    ) {
      setStep(1);
      setError(
        "Set the marks for every question before saving. There is no default one-mark question.",
      );
      return;
    }
    if (
      status === "published" &&
      (!exam.startsAt || !exam.endsAt || exam.duration < 1)
    ) {
      setStep(3);
      setError(
        "Set the exam duration, opening and closing time in Schedule & publish.",
      );
      return;
    }
    const payload = { ...exam, status };
    // Demo assets are local data URLs; production validation only permits owned Blob references.
    const validation = examSchema.safeParse({
      ...payload,
      questions: payload.questions.map((q) => ({
        ...q,
        image: DEMO && q.image?.startsWith("data:") ? undefined : q.image,
      })),
    });
    if (!validation.success) {
      setError(
        validation.error.issues
          .map((i) => `${i.path.join(" → ")}: ${i.message}`)
          .join(". "),
      );
      toast("Check the highlighted exam details before saving.", true);
      return;
    }
    setSaving(true);
    setError("");
    try {
      const result = await api<Exam>(
        id ? `/api/exams/${id}` : "/api/exams",
        id ? "PATCH" : "POST",
        payload,
      );
      setDirty(false);
      setStored(result);
      setExam(result);
      toast(
        status === "published"
          ? "Your exam is published. Share it when you’re ready."
          : "Draft saved. Your ideas are safe.",
      );
      if (status === "published") setShare(result);
      if (!id) router.replace(`/workspace/exams/${result.id}`);
    } catch (e) {
      setError((e as Error).message);
      toast((e as Error).message, true);
    } finally {
      setSaving(false);
    }
  }
  return (
    <Shell active="exams">
      {loading ? (
        <Spinner />
      ) : user?.role !== "teacher" ? (
        <div className="panel">
          <h2>A teacher workspace is needed.</h2>
          <Link href="/workspace">Back to workspace</Link>
        </div>
      ) : (
        <>
          <Link className="back-link" href="/workspace?tab=exams">
            <ChevronLeft size={16} />
            Back to my exams
          </Link>
          <div className="page-heading editor-heading">
            <div>
              <span className="kicker">MAKE ROOM FOR A GOOD QUESTION</span>
              <h1>
                {id
                  ? locked
                    ? "Your exam, at a glance."
                    : "Make it your own."
                  : "Build something worth answering."}
              </h1>
              <p>
                {locked
                  ? "The exam has started. Questions and timing are locked."
                  : "All the tools you need. One clear place to create."}
              </p>
            </div>
            <div className="button-row">
              {stored && (
                <Link
                  className="button secondary"
                  href={`/workspace/exams/${stored.id}/submissions`}
                >
                  View submissions
                </Link>
              )}
              {!locked && (
                <>
                  <button
                    className="button secondary"
                    disabled={saving}
                    onClick={() => save("draft")}
                  >
                    <Save size={17} />
                    Save draft
                  </button>
                  <button
                    className="button primary"
                    disabled={saving}
                    onClick={() => save("published")}
                  >
                    <Upload size={17} />
                    {saving
                      ? "Saving…"
                      : stored?.status === "published"
                        ? "Save changes"
                        : "Publish exam"}
                  </button>
                </>
              )}
            </div>
          </div>
          {error && (
            <div className="callout warning" role="alert">
              {error}
            </div>
          )}
          {locked && (
            <div className="callout">
              <LockKeyhole size={18} />
              Editing is locked to keep every student’s exam consistent. You can
              still review submissions and release results.
            </div>
          )}
          <div className="editor-layout">
            <div>
              <div className="editor-steps">
                {[
                  "Exam details",
                  "Questions",
                  "Exam rules",
                  "Schedule & publish",
                ].map((name, i) => (
                  <button
                    key={name}
                    className={
                      step === i ? "active" : step > i ? "complete" : ""
                    }
                    onClick={() => setStep(i)}
                  >
                    <span>{step > i ? <Check size={15} /> : i + 1}</span>
                    {name}
                  </button>
                ))}
              </div>
              <fieldset className="editor-fieldset" disabled={locked || saving}>
                {step === 0 && (
                  <div className="panel editor-panel">
                    <div className="panel-title">
                      <span className="feature-icon purple">
                        <ClipboardList />
                      </span>
                      <div>
                        <h2>Start with the essentials.</h2>
                        <p>A name, a plan, and a little room to think.</p>
                      </div>
                    </div>
                    <label className="field">
                      <span>
                        Exam name <em>*</em>
                      </span>
                      <input
                        value={exam.title}
                        onChange={(e) => update("title", e.target.value)}
                        placeholder="e.g. Data Structures · Midterm"
                        maxLength={150}
                      />
                    </label>
                    <div className="form-grid">
                      <label className="field">
                        <span>
                          Subject <em>*</em>
                        </span>
                        <input
                          value={exam.subject}
                          onChange={(e) => update("subject", e.target.value)}
                          placeholder="e.g. Computer Science"
                          maxLength={80}
                        />
                      </label>
                      <label className="field">
                        <span>
                          Teacher name <em>*</em>
                        </span>
                        <input
                          value={exam.teacherName}
                          onChange={(e) =>
                            update("teacherName", e.target.value)
                          }
                          maxLength={100}
                        />
                      </label>
                    </div>
                    <label className="field">
                      <span>Instructions for students</span>
                      <textarea
                        rows={4}
                        value={exam.description}
                        onChange={(e) => update("description", e.target.value)}
                        placeholder="What should your students know before they begin?"
                        maxLength={5000}
                      />
                    </label>
                    <div className="form-divider" />
                    <h3>A little structure goes a long way.</h3>
                    <div className="form-grid">
                      <label className="field">
                        <span>Number of questions</span>
                        <input
                          type="number"
                          min={1}
                          max={100}
                          value={exam.questions.length}
                          onChange={(e) => {
                            const n = Math.min(
                              100,
                              Math.max(1, Number(e.target.value)),
                            );
                            update(
                              "questions",
                              Array.from(
                                { length: n },
                                (_, i) => exam.questions[i] || newQuestion(),
                              ),
                            );
                          }}
                        />
                      </label>
                      <label className="field">
                        <span>Total marks</span>
                        <input value={totalPoints(exam)} readOnly />
                      </label>
                    </div>

                    <div className="form-divider" />
                    <div className="list-heading">
                      <div>
                        <h3>Know who’s in the room.</h3>
                        <p className="muted">
                          Name and verified email are included automatically.
                        </p>
                      </div>
                      <button
                        className="button secondary small"
                        disabled={exam.fields.length >= 8}
                        onClick={() =>
                          update("fields", [
                            ...exam.fields,
                            {
                              id: crypto.randomUUID(),
                              label: "",
                              required: true,
                            },
                          ])
                        }
                      >
                        <Plus size={15} />
                        Add field
                      </button>
                    </div>
                    {exam.fields.map((field, i) => (
                      <div className="custom-field-row" key={field.id}>
                        <input
                          aria-label={`Student field ${i + 1}`}
                          placeholder="e.g. Student ID, class, or section"
                          value={field.label}
                          maxLength={80}
                          onChange={(e) =>
                            update(
                              "fields",
                              exam.fields.map((f) =>
                                f.id === field.id
                                  ? { ...f, label: e.target.value }
                                  : f,
                              ),
                            )
                          }
                        />
                        <label className="checkbox-label">
                          <input
                            type="checkbox"
                            checked={field.required}
                            onChange={(e) =>
                              update(
                                "fields",
                                exam.fields.map((f) =>
                                  f.id === field.id
                                    ? { ...f, required: e.target.checked }
                                    : f,
                                ),
                              )
                            }
                          />
                          Required
                        </label>
                        <button
                          className="icon-button danger"
                          aria-label="Remove student field"
                          onClick={() =>
                            update(
                              "fields",
                              exam.fields.filter((f) => f.id !== field.id),
                            )
                          }
                        >
                          <Trash2 size={17} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
                {step === 1 && (
                  <div className="question-builder">
                    <div className="question-builder-heading">
                      <div>
                        <h2>Good questions open doors.</h2>
                        <p className="muted">
                          Mix formats. Make room for different ways of thinking.
                        </p>
                      </div>
                      <Badge tone="purple">
                        {exam.questions.length} questions · {totalPoints(exam)}{" "}
                        marks
                      </Badge>
                    </div>
                    {exam.questions.map((q, index) => (
                      <div className="panel question-editor" key={q.id}>
                        <div className="question-toolbar">
                          <span className="question-index">
                            <GripVertical size={17} />
                            Question {index + 1}
                          </span>
                          <div>
                            <button
                              className="icon-button"
                              aria-label={`Move question ${index + 1} up`}
                              disabled={index === 0}
                              onClick={() => move(index, -1)}
                            >
                              <ArrowUp size={16} />
                            </button>
                            <button
                              className="icon-button"
                              aria-label={`Move question ${index + 1} down`}
                              disabled={index === exam.questions.length - 1}
                              onClick={() => move(index, 1)}
                            >
                              <ArrowDown size={16} />
                            </button>
                            <button
                              className="icon-button"
                              aria-label={`Duplicate question ${index + 1}`}
                              disabled={exam.questions.length >= 100}
                              onClick={() => {
                                const list = [...exam.questions];
                                list.splice(index + 1, 0, {
                                  ...q,
                                  id: crypto.randomUUID(),
                                });
                                update("questions", list);
                              }}
                            >
                              <Copy size={16} />
                            </button>
                            <button
                              className="icon-button danger"
                              aria-label={`Delete question ${index + 1}`}
                              disabled={exam.questions.length === 1}
                              onClick={() =>
                                update(
                                  "questions",
                                  exam.questions.filter(
                                    (item) => item.id !== q.id,
                                  ),
                                )
                              }
                            >
                              <Trash2 size={16} />
                            </button>
                          </div>
                        </div>
                        <div className="question-content">
                          <div className="form-grid question-type-row">
                            <label className="field">
                              <span>Question type</span>
                              <select
                                value={q.type}
                                onChange={(e) =>
                                  changeType(
                                    index,
                                    e.target.value as QuestionType,
                                  )
                                }
                              >
                                {Object.entries(QUESTION_TYPES).map(
                                  ([key, name]) => (
                                    <option value={key} key={key}>
                                      {name}
                                    </option>
                                  ),
                                )}
                              </select>
                            </label>
                            <label className="field">
                              <span>Marks</span>
                              <input
                                type="number"
                                min={0.5}
                                max={1000}
                                step={0.5}
                                required
                                value={q.points || ""}
                                placeholder="Set marks"
                                onChange={(e) =>
                                  updateQuestion(index, {
                                    points: Number(e.target.value),
                                  })
                                }
                              />
                            </label>
                          </div>
                          <label className="field">
                            <span>
                              Question <em>*</em>
                            </span>
                            <textarea
                              value={q.prompt}
                              rows={3}
                              placeholder="What would you like to ask?"
                              onChange={(e) =>
                                updateQuestion(index, {
                                  prompt: e.target.value,
                                })
                              }
                              maxLength={10000}
                            />
                          </label>
                          <div className="question-media">
                            {q.image ? (
                              <div className="image-preview">
                                <img
                                  src={q.image}
                                  alt={`Image for question ${index + 1}`}
                                />
                                <button
                                  className="icon-button"
                                  aria-label="Remove image"
                                  onClick={() =>
                                    updateQuestion(index, { image: undefined })
                                  }
                                >
                                  <X size={16} />
                                </button>
                              </div>
                            ) : (
                              <label className="upload-label">
                                <ImagePlus size={17} />
                                Add question image
                                <input
                                  type="file"
                                  accept="image/jpeg,image/png,image/webp"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (file) {
                                      try {
                                        const image = await uploadFile(file);
                                        updateQuestion(index, { image });
                                        toast("Question image added.");
                                      } catch (err) {
                                        toast((err as Error).message, true);
                                      }
                                      e.target.value = "";
                                    }
                                  }}
                                />
                              </label>
                            )}
                            <small>
                              JPG, PNG, WebP · up to{" "}
                              {DEMO ? "600 KB in demo" : "3 MB"}
                            </small>
                          </div>
                          {q.options.length > 0 && (
                            <div className="options-editor">
                              <label className="field-label">
                                {q.type === "matching"
                                  ? "Pairs (use term → definition). Students will match them."
                                  : q.type === "ordering"
                                    ? "Items (students will arrange these in order)"
                                    : "Answer options"}
                              </label>
                              {q.options.map((option, oi) => (
                                <div className="option-editor" key={oi}>
                                  {["single", "multiple"].includes(q.type) ? (
                                    <input
                                      type={
                                        q.type === "single"
                                          ? "radio"
                                          : "checkbox"
                                      }
                                      aria-label={`Correct answer ${oi + 1} for question ${index + 1}`}
                                      name={`answer-${q.id}`}
                                      checked={
                                        q.correctAnswers?.includes(option) ||
                                        false
                                      }
                                      onChange={() =>
                                        updateQuestion(index, {
                                          correctAnswers:
                                            q.type === "single"
                                              ? [option]
                                              : q.correctAnswers?.includes(
                                                    option,
                                                  )
                                                ? q.correctAnswers.filter(
                                                    (a) => a !== option,
                                                  )
                                                : [
                                                    ...(q.correctAnswers || []),
                                                    option,
                                                  ],
                                        })
                                      }
                                    />
                                  ) : (
                                    <span className="option-letter">
                                      {String.fromCharCode(65 + oi)}
                                    </span>
                                  )}
                                  <input
                                    aria-label={`Question ${index + 1} option ${oi + 1}`}
                                    value={option}
                                    readOnly={q.type === "true_false"}
                                    maxLength={2000}
                                    onChange={(e) => {
                                      const options = [...q.options];
                                      options[oi] = e.target.value;
                                      updateQuestion(index, {
                                        options,
                                        correctAnswers: q.correctAnswers?.map(
                                          (a) =>
                                            a === option ? e.target.value : a,
                                        ),
                                      });
                                    }}
                                  />
                                  {q.type !== "true_false" && (
                                    <button
                                      className="icon-button"
                                      aria-label={`Remove option ${oi + 1}`}
                                      disabled={q.options.length <= 2}
                                      onClick={() =>
                                        updateQuestion(index, {
                                          options: q.options.filter(
                                            (_, n) => n !== oi,
                                          ),
                                          correctAnswers:
                                            q.correctAnswers?.filter(
                                              (a) => a !== option,
                                            ),
                                        })
                                      }
                                    >
                                      <X size={15} />
                                    </button>
                                  )}
                                </div>
                              ))}
                              {q.type !== "true_false" && (
                                <button
                                  className="text-link"
                                  disabled={q.options.length >= 20}
                                  onClick={() =>
                                    updateQuestion(index, {
                                      options: [
                                        ...q.options,
                                        `Option ${q.options.length + 1}`,
                                      ],
                                    })
                                  }
                                >
                                  <Plus size={15} />
                                  Add option
                                </button>
                              )}
                            </div>
                          )}
                          <div
                            className={`answer-key-note ${["single", "multiple"].includes(q.type) ? "" : "manual"}`}
                          >
                            <CheckCheck size={17} />
                            <span>
                              {["single", "multiple"].includes(q.type)
                                ? "Select the correct option(s) to mark automatically. Leave unselected to review manually."
                                : "You’ll review and mark this response manually after submission."}
                            </span>
                          </div>
                          <label className="field">
                            <span>
                              Marking notes <small>Only visible to you</small>
                            </span>
                            <textarea
                              rows={2}
                              value={q.explanation || ""}
                              maxLength={10000}
                              onChange={(e) =>
                                updateQuestion(index, {
                                  explanation: e.target.value,
                                })
                              }
                              placeholder="A model answer, rubric, or reminder for marking…"
                            />
                          </label>
                        </div>
                      </div>
                    ))}
                    <button
                      className="add-question"
                      disabled={exam.questions.length >= 100}
                      onClick={() =>
                        update("questions", [...exam.questions, newQuestion()])
                      }
                    >
                      <Plus size={20} />
                      Add another question
                    </button>
                  </div>
                )}
                {step === 2 && (
                  <div className="panel editor-panel">
                    <div className="panel-title">
                      <span className="feature-icon teal">
                        <ShieldCheck />
                      </span>
                      <div>
                        <h2>Set the tone for a fair exam.</h2>
                        <p>Clear expectations help everyone do their best.</p>
                      </div>
                    </div>
                    {(
                      [
                        [
                          "strictFocus",
                          "Monitor tab & app switching",
                          "Record when students leave the exam tab or change focus. Repeated violations end the exam.",
                        ],
                        [
                          "fullscreen",
                          "Require fullscreen",
                          "Desktop and supported mobile browsers must stay in fullscreen. Unsupported devices cannot start.",
                        ],
                        [
                          "blockClipboard",
                          "Restrict copy, paste & context menu",
                          "Reduce copying of questions and pasting of prepared answers.",
                        ],
                        [
                          "shuffle",
                          "Shuffle question order",
                          "Give each student a different question order while keeping marking consistent.",
                        ],
                      ] as const
                    ).map(([key, title, text]) => (
                      <label className="toggle-row" key={key}>
                        <span>
                          <b>{title}</b>
                          <small>{text}</small>
                        </span>
                        <input
                          className="switch"
                          type="checkbox"
                          checked={exam.security[key]}
                          onChange={(e) =>
                            update("security", {
                              ...exam.security,
                              [key]: e.target.checked,
                            })
                          }
                        />
                      </label>
                    ))}
                    <label className="field violations-field">
                      <span>Security warnings before ending the exam</span>
                      <select
                        value={exam.security.maxViolations}
                        onChange={(e) =>
                          update("security", {
                            ...exam.security,
                            maxViolations: Number(e.target.value),
                          })
                        }
                      >
                        {[1, 2, 3, 4, 5].map((n) => (
                          <option value={n} key={n}>
                            {n}{" "}
                            {n === 1
                              ? "violation — end immediately"
                              : "violations"}
                          </option>
                        ))}
                      </select>
                    </label>
                    <div className="callout">
                      <Info size={20} />
                      <div>
                        <b>Always on</b>
                        <p>
                          Server-side timing, one attempt per student,
                          restricted developer shortcuts, and ending the exam on
                          connection loss. A missing heartbeat for 35 seconds
                          also ends the attempt.
                        </p>
                      </div>
                    </div>
                    <p className="field-help">
                      A website can detect common browser actions. It cannot
                      prevent every developer tool, screenshot, extension, or
                      second device. For high-stakes exams, combine these
                      controls with supervised assessment.{" "}
                      <Link href="/help#security">
                        Read the security guide.
                      </Link>
                    </p>
                  </div>
                )}
              </fieldset>
              {step === 2 && (
                <div className="panel editor-panel monitoring-options">
                  <h2>Camera and review settings</h2>
                  <p className="muted">
                    Camera preview and saved recording are different modes.
                    Students see the policy before starting.
                  </p>
                  <fieldset disabled={locked || saving}>
                    {(
                      [
                        [
                          "camera",
                          "Camera monitoring",
                          "Show a local preview. Students must pass camera and microphone checks before starting; audio is saved only if enabled below.",
                        ],
                        [
                          "faceDetection",
                          "Face and multiple-face checks",
                          "Local model signals for teacher review; no face recognition or identity matching.",
                        ],
                        [
                          "phoneDetection",
                          "Visible phone checks",
                          "Flag a possible phone visible in the camera image.",
                        ],
                        [
                          "recording",
                          "Save session recording (Pro)",
                          "Save private video clips against each student's attempt.",
                        ],
                        [
                          "recordAudio",
                          "Include microphone audio",
                          "Save audio with video only when recording is enabled.",
                        ],
                        [
                          "answerReview",
                          "Written-answer AI and code integrity review",
                          "Allow teacher-requested text checks with Copyleaks and local code-similarity review.",
                        ],
                      ] as const
                    ).map(([key, label, help]) => (
                      <label className="checkbox-label" key={key}>
                        <input
                          type="checkbox"
                          checked={monitoring[key]}
                          disabled={
                            (key === "recording" &&
                              (!pro || !monitoring.camera)) ||
                            (key === "recordAudio" &&
                              (!pro || !monitoring.recording)) ||
                            (["faceDetection", "phoneDetection"].includes(
                              key,
                            ) &&
                              !monitoring.camera)
                          }
                          onChange={(event) =>
                            update("monitoring", {
                              ...monitoring,
                              [key]: event.target.checked,
                              ...(key === "camera" && !event.target.checked
                                ? { recording: false, recordAudio: false }
                                : {}),
                              ...(key === "recording" && !event.target.checked
                                ? { recordAudio: false }
                                : {}),
                            })
                          }
                        />
                        <span>
                          <b>{label}</b>
                          <small>{help}</small>
                        </span>
                      </label>
                    ))}
                  </fieldset>
                  {!pro && (
                    <p className="field-help">
                      Saved recording requires an active Pro subscription.{" "}
                      <Link href="/workspace/billing">View Invigilo Pro</Link>
                    </p>
                  )}
                  <div className="callout">
                    Visual and AI signals can be incorrect. Review evidence
                    before making a decision; these signals do not change marks
                    or automatically end an exam.
                  </div>
                </div>
              )}
              {step === 3 && (
                <div className="panel editor-panel">
                  <div className="panel-title">
                    <span className="feature-icon purple">
                      <CheckCheck />
                    </span>
                    <div>
                      <h2>A final look. Then you’re ready.</h2>
                      <p>Everything your students need to get started.</p>
                    </div>
                  </div>
                  <fieldset
                    className="schedule-fields"
                    disabled={locked || saving}
                  >
                    <h3>Set the exam timing</h3>
                    <p className="muted">
                      Choose the duration and exam window after your questions
                      and rules are ready.
                    </p>
                    <div className="form-grid">
                      <label className="field">
                        <span>Duration (minutes)</span>
                        <input
                          type="number"
                          min={1}
                          max={480}
                          value={exam.duration || ""}
                          placeholder="Set duration"
                          onChange={(e) =>
                            update("duration", Number(e.target.value))
                          }
                        />
                      </label>
                    </div>
                    <div className="form-grid">
                      <label className="field">
                        <span>Exam opens</span>
                        <input
                          type="datetime-local"
                          value={localDate(exam.startsAt)}
                          onChange={(e) =>
                            e.target.value &&
                            update(
                              "startsAt",
                              new Date(e.target.value).toISOString(),
                            )
                          }
                        />
                      </label>
                      <label className="field">
                        <span>Exam closes</span>
                        <input
                          type="datetime-local"
                          value={localDate(exam.endsAt)}
                          onChange={(e) =>
                            e.target.value &&
                            update(
                              "endsAt",
                              new Date(e.target.value).toISOString(),
                            )
                          }
                        />
                      </label>
                    </div>
                    <p className="field-help">
                      Times use your device’s timezone (
                      {Intl.DateTimeFormat().resolvedOptions().timeZone}).
                      Students get the duration above, capped by the closing
                      time.
                    </p>
                  </fieldset>
                  <h2>{exam.title || "Your untitled exam"}</h2>
                  <p className="muted">
                    {exam.subject || "Subject"} · {exam.teacherName}
                  </p>
                  <div className="review-stats">
                    <span>
                      <b>{exam.questions.length}</b>Questions
                    </span>
                    <span>
                      <b>{totalPoints(exam)}</b>Total marks
                    </span>
                    <span>
                      <b>{exam.duration} min</b>Duration
                    </span>
                  </div>
                  <div className="review-detail">
                    <b>Opens</b>
                    <span>{dateLabel(exam.startsAt)}</span>
                  </div>
                  <div className="review-detail">
                    <b>Closes</b>
                    <span>{dateLabel(exam.endsAt)}</span>
                  </div>
                  <div className="review-detail">
                    <b>Student details</b>
                    <span>
                      Name, email
                      {exam.fields.map((f) => `, ${f.label}`).join("")}
                    </span>
                  </div>
                  <div className="review-detail">
                    <b>Marking</b>
                    <span>
                      {
                        exam.questions.filter(
                          (q) =>
                            ["single", "multiple"].includes(q.type) &&
                            q.correctAnswers?.length,
                        ).length
                      }{" "}
                      auto-graded MCQs · Remaining responses marked manually
                    </span>
                  </div>
                  <div className="review-detail">
                    <b>Results</b>
                    <span>Private until you release them</span>
                  </div>
                  <div className="callout">
                    <ShieldCheck size={18} />
                    <span>
                      Students will read the exam rules and complete site
                      feedback after submitting.
                    </span>
                  </div>
                  {stored ? (
                    <button
                      className="button primary full"
                      onClick={() => setShare(stored)}
                    >
                      <Copy size={16} />
                      Get exam link & code
                    </button>
                  ) : (
                    <button
                      className="button primary full"
                      disabled={saving}
                      onClick={() => save("published")}
                    >
                      <Upload size={17} />
                      {saving ? "Publishing…" : "Publish & get share code"}
                    </button>
                  )}
                </div>
              )}
              <div className="editor-navigation">
                <button
                  className="button secondary"
                  disabled={step === 0}
                  onClick={() => setStep(step - 1)}
                >
                  <ChevronLeft size={16} />
                  Previous
                </button>
                <span>
                  {dirty
                    ? "Unsaved changes"
                    : stored
                      ? "All changes saved"
                      : "Your next exam starts here"}
                </span>
                <button
                  className="button primary"
                  disabled={step === 3}
                  onClick={() => setStep(step + 1)}
                >
                  Continue
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
            <aside className="editor-summary">
              <div className="panel">
                <span className="kicker">YOUR EXAM AT A GLANCE</span>
                <h3>{exam.title || "A new idea in the making"}</h3>
                <div className="summary-line">
                  <ClipboardList size={17} />
                  <span>{exam.questions.length} questions</span>
                </div>
                <div className="summary-line">
                  <CheckCheck size={17} />
                  <span>{totalPoints(exam)} total marks</span>
                </div>
                <div className="summary-line">
                  <Settings2 size={17} />
                  <span>{exam.duration} minutes</span>
                </div>
                <div className="form-divider" />
                <div className="summary-note">
                  <ShieldCheck size={20} />
                  <p>
                    Answer keys and marking notes stay private to your teacher
                    account.
                  </p>
                </div>
              </div>
              <div className="editor-help">
                <BookOpenIcon />
                <h4>Stuck on a tool?</h4>
                <p>A quick walkthrough is always close by.</p>
                <Link href="/help#builder">
                  Open the builder guide
                  <ChevronRight size={15} />
                </Link>
              </div>
            </aside>
          </div>
          {share && <ShareExam exam={share} close={() => setShare(null)} />}
        </>
      )}
    </Shell>
  );
}
function BookOpenIcon() {
  return <ClipboardList size={25} />;
}

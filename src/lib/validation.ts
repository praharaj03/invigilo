import { z } from "zod";
const id = z.string().uuid();
export const questionSchema = z
  .object({
    id,
    type: z.enum([
      "single",
      "multiple",
      "true_false",
      "short",
      "long",
      "numeric",
      "fill_blank",
      "matching",
      "ordering",
      "file",
      "code",
    ]),
    prompt: z.string().trim().min(1).max(10000),
    points: z.number().min(0.5).max(1000),
    options: z.array(z.string().trim().min(1).max(2000)).max(20),
    correctAnswers: z.array(z.string().max(2000)).max(20).optional(),
    image: z
      .string()
      .regex(/^\/api\/files\/[a-f0-9-]+$/i)
      .optional(),
    explanation: z.string().max(10000).optional(),
    language: z.string().trim().max(40).optional(),
  })
  .superRefine((q, ctx) => {
    if (
      ["single", "multiple", "true_false", "matching", "ordering"].includes(
        q.type,
      ) &&
      q.options.length < 2
    )
      ctx.addIssue({ code: "custom", message: "Add at least two options" });
    if (new Set(q.options).size !== q.options.length)
      ctx.addIssue({ code: "custom", message: "Options must be unique" });
    if (q.correctAnswers?.some((a) => !q.options.includes(a)))
      ctx.addIssue({
        code: "custom",
        message: "Answer key must use existing options",
      });
    if (q.type === "single" && (q.correctAnswers?.length ?? 0) > 1)
      ctx.addIssue({ code: "custom", message: "Choose one correct answer" });
    if (
      q.type === "matching" &&
      q.options.some(
        (option) =>
          option.split(/\s*→\s*/).length !== 2 ||
          option.split(/\s*→\s*/).some((part) => !part.trim()),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Enter matching pairs as term → definition",
      });
  });
export const examSchema = z
  .object({
    title: z.string().trim().min(3).max(150),
    subject: z.string().trim().min(1).max(80),
    teacherName: z.string().trim().min(1).max(100),
    description: z.string().max(5000),
    duration: z.number().int().min(0).max(480),
    startsAt: z.union([
      z.literal(""),
      z
        .string()
        .datetime()
        .transform((value) => new Date(value).toISOString()),
    ]),
    endsAt: z.union([
      z.literal(""),
      z
        .string()
        .datetime()
        .transform((value) => new Date(value).toISOString()),
    ]),
    status: z.enum(["draft", "published"]),
    questions: z.array(questionSchema).min(1).max(100),
    fields: z
      .array(
        z.object({
          id,
          label: z.string().trim().min(1).max(80),
          required: z.boolean(),
        }),
      )
      .max(8),
    security: z.object({
      fullscreen: z.boolean(),
      strictFocus: z.boolean(),
      blockClipboard: z.boolean(),
      maxViolations: z.number().int().min(1).max(5),
      shuffle: z.boolean(),
    }),
    monitoring: z
      .object({
        camera: z.boolean(),
        recording: z.boolean(),
        recordAudio: z.boolean(),
        faceDetection: z.boolean(),
        phoneDetection: z.boolean(),
        answerReview: z.boolean(),
      })
      .optional(),
  })
  .superRefine((e, ctx) => {
    if (
      e.startsAt &&
      e.endsAt &&
      Date.parse(e.endsAt) <= Date.parse(e.startsAt)
    )
      ctx.addIssue({
        code: "custom",
        message: "End time must follow start time",
      });
    if (
      e.status === "published" &&
      (!e.startsAt ||
        !e.endsAt ||
        e.duration < 1 ||
        Date.parse(e.endsAt) <= Date.now())
    )
      ctx.addIssue({
        code: "custom",
        message:
          "Set the exam opening, future closing time, and duration in the final step",
      });
    if (e.monitoring?.recording && !e.monitoring.camera)
      ctx.addIssue({
        code: "custom",
        message: "Saved recording requires camera monitoring",
      });
    if (new Set(e.questions.map((q) => q.id)).size !== e.questions.length)
      ctx.addIssue({ code: "custom", message: "Question IDs must be unique" });
    if (new Set(e.fields.map((f) => f.id)).size !== e.fields.length)
      ctx.addIssue({
        code: "custom",
        message: "Student field IDs must be unique",
      });
  });
export const answerSchema = z.object({
  clientId: id,
  revision: z.number().int().nonnegative(),
  reviewIds: z.array(z.string().uuid()).max(100).optional(),
  answers: z.record(
    z.string().max(100),
    z.union([z.string().max(20000), z.array(z.string().max(2000)).max(20)]),
  ),
});
export const feedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  ease: z.number().int().min(1).max(5),
  comment: z.string().trim().max(2000),
});

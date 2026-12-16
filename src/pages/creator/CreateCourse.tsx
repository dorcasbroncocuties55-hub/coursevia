import { useEffect, useMemo, useState } from "react";
import { 
  ArrowLeft, 
  Upload, 
  Plus, 
  GripVertical, 
  Trash2, 
  Eye,
  Save,
  LoaderCircle,
  X,
  CircleHelp,
} from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { createCourse, createCourseLesson, createSection, deleteCourse, deleteCourseLesson, deleteSection, publishCourse, updateCourse, updateCourseLesson, updateSection } from "@/lib/api/courseService";
import { deleteCourseThumbnail, deleteLessonVideo, uploadCourseThumbnail, uploadLessonVideo } from "@/lib/api/storageService";

// ── Figma-exact Creator Portal design tokens ──────────────────────────────────
const S = {
  accent: "#4F46E5",
  accentLight: "#EEF2FF",
  bg: "#F8FAFC",
  card: "#FFFFFF",
  border: "#E2E8F0",
  dim: "#64748B",
  full: "#0F172A",
  success: "#10B981",
};

interface Lesson {
  id: string;
  title: string;
  duration: string;
  type: "video" | "article";
  description: string;
  videoFile: File | null;
  videoUrl: string | null;
  quiz: LessonQuiz;
}

interface QuizQuestion {
  id: string;
  prompt: string;
  options: { id: string; text: string }[];
  correctOptionId: string;
}

interface LessonQuiz {
  enabled: boolean;
  required: boolean;
  passingScore: number;
  maxAttempts: number;
  questions: QuizQuestion[];
}

interface Section {
  id: string;
  title: string;
  lessons: Lesson[];
}

interface CourseCategory {
  id: string;
  name: string;
  creator_id?: string | null;
}

const formatDurationInput = (seconds: number) => {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
};

const createEmptyQuestion = (): QuizQuestion => {
  const options = ["A", "B", "C", "D"].map(() => ({ id: crypto.randomUUID(), text: "" }));
  return {
    id: crypto.randomUUID(),
    prompt: "",
    options,
    correctOptionId: options[0].id,
  };
};

export default function CreateCourse() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const editingCourseId = searchParams.get("id");
  const { user } = useAuth();
  const [activeTab, setActiveTab] = useState<"basic" | "curriculum" | "pricing">("basic");
  const [categories, setCategories] = useState<CourseCategory[]>([]);
  const [categoryLoading, setCategoryLoading] = useState(true);
  const [categoryError, setCategoryError] = useState("");
  const [categoryDraft, setCategoryDraft] = useState("");
  const [categoryFormOpen, setCategoryFormOpen] = useState(false);
  const [categorySaving, setCategorySaving] = useState(false);
  const [categoryDeletingId, setCategoryDeletingId] = useState("");
  const [saving, setSaving] = useState(false);
  const [courseLoading, setCourseLoading] = useState(Boolean(editingCourseId));
  const [existingThumbnailUrl, setExistingThumbnailUrl] = useState("");
  const [previewOpen, setPreviewOpen] = useState(false);
  const [formError, setFormError] = useState("");
  const [thumbnailPreview, setThumbnailPreview] = useState("");
  const [courseData, setCourseData] = useState({
    title: "",
    description: "",
    categoryId: "",
    level: "beginner",
    price: "",
    thumbnail: null as File | null,
    certificateEnabled: false,
  });
  
  const [sections, setSections] = useState<Section[]>([]);

  useEffect(() => {
    if (!editingCourseId || !user?.id) {
      setCourseLoading(false);
      return;
    }

    let active = true;
    const loadCourse = async () => {
      setCourseLoading(true);
      setFormError("");
      try {
        const { data: course, error: courseError } = await supabase
          .from("courses")
          .select("*")
          .eq("id", editingCourseId)
          .eq("creator_id", user.id)
          .maybeSingle();
        if (courseError) throw courseError;
        if (!course) throw new Error("Course not found or you do not have permission to edit it.");

        const { data: courseSections, error: sectionsError } = await supabase
          .from("course_sections")
          .select("id, title, sort_order, course_lessons(id, title, description, video_url, duration_seconds, sort_order, is_preview)")
          .eq("course_id", course.id)
          .order("sort_order", { ascending: true });
        if (sectionsError) throw sectionsError;
        const lessonIds = (courseSections || []).flatMap((section) => (section.course_lessons || []).map((lesson) => lesson.id));
        const quizQuery = lessonIds.length
          ? await supabase.from("lesson_quizzes" as any).select("*").in("lesson_id", lessonIds)
          : { data: [], error: null };
        if (quizQuery.error) throw quizQuery.error;
        const quizzes = quizQuery.data || [];
        const quizIds = quizzes.map((quiz: any) => quiz.id);
        const questionQuery = quizIds.length
          ? await supabase.from("lesson_quiz_questions" as any).select("*").in("quiz_id", quizIds).order("sort_order")
          : { data: [], error: null };
        if (questionQuery.error) throw questionQuery.error;
        const questions = questionQuery.data || [];
        const questionIds = questions.map((question: any) => question.id);
        const [optionQuery, answerQuery] = questionIds.length
          ? await Promise.all([
              supabase.from("lesson_quiz_options" as any).select("*").in("question_id", questionIds).order("sort_order"),
              supabase.from("lesson_quiz_answer_keys" as any).select("question_id, option_id").in("question_id", questionIds),
            ])
          : [{ data: [], error: null }, { data: [], error: null }];
        if (optionQuery.error) throw optionQuery.error;
        if (answerQuery.error) throw answerQuery.error;
        const quizzesByLesson = new Map<string, any>();
        for (const quiz of quizzes) quizzesByLesson.set(quiz.lesson_id, quiz);
        const optionsByQuestion = new Map<string, any[]>();
        for (const option of optionQuery.data || []) {
          optionsByQuestion.set(option.question_id, [...(optionsByQuestion.get(option.question_id) || []), option]);
        }
        const answerByQuestion = new Map((answerQuery.data || []).map((answer: any) => [answer.question_id, answer.option_id]));
        const questionsByQuiz = new Map<string, QuizQuestion[]>();
        for (const question of questions) {
          const items = (optionsByQuestion.get(question.id) || []).map((option: any) => ({ id: option.id, text: option.option_text }));
          questionsByQuiz.set(question.quiz_id, [
            ...(questionsByQuiz.get(question.quiz_id) || []),
            {
              id: question.id,
              prompt: question.prompt,
              options: items,
              correctOptionId: String(answerByQuestion.get(question.id) || items[0]?.id || ""),
            },
          ]);
        }

        const [{ data: categoryRows, error: categoryLoadError }, { data: courseCategory, error: courseCategoryError }] = await Promise.all([
          supabase
            .from("categories")
            .select("id, name, creator_id")
            .or(`creator_id.is.null,creator_id.eq.${user.id}`)
            .order("name"),
          course.category_id
            ? supabase.from("categories").select("id, name, creator_id").eq("id", course.category_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (categoryLoadError) throw categoryLoadError;
        if (courseCategoryError) throw courseCategoryError;
        if (!active) return;

        const availableCategories = [...(categoryRows || [])];
        if (courseCategory && !availableCategories.some((category) => category.id === courseCategory.id)) {
          availableCategories.push(courseCategory);
        }
        setCategories(availableCategories.sort((a, b) => a.name.localeCompare(b.name)));
        setCourseData({
          title: course.title || "",
          description: course.description || "",
          categoryId: course.category_id || "",
          level: course.level || "beginner",
          price: String(course.price ?? 0),
          thumbnail: null,
          certificateEnabled: Boolean(course.certificate_enabled),
        });
        setExistingThumbnailUrl(course.thumbnail_url || "");
        setSections((courseSections || []).map((section) => ({
          id: section.id,
          title: section.title,
          lessons: [...(section.course_lessons || [])]
            .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
            .map((lesson) => ({
              id: lesson.id,
              title: lesson.title,
              duration: lesson.duration_seconds ? formatDurationInput(lesson.duration_seconds) : "",
              type: lesson.video_url ? "video" as const : "article" as const,
              description: lesson.description || "",
              videoFile: null,
              videoUrl: lesson.video_url,
              quiz: (() => {
                const quiz = quizzesByLesson.get(lesson.id);
                return {
                  enabled: Boolean(quiz),
                  required: Boolean(quiz?.is_required),
                  passingScore: Number(quiz?.passing_score || 70),
                  maxAttempts: Number(quiz?.max_attempts || 3),
                  questions: quiz ? questionsByQuiz.get(quiz.id) || [] : [],
                };
              })(),
            })),
        })));
      } catch (error) {
        if (active) {
          const message = error instanceof Error ? error.message : "Could not load this course.";
          setFormError(message);
          toast.error(message);
        }
      } finally {
        if (active) setCourseLoading(false);
      }
    };

    void loadCourse();
    return () => { active = false; };
  }, [editingCourseId, user?.id]);

  useEffect(() => {
    let active = true;
    const loadCategories = async () => {
      setCategoryLoading(true);
      setCategoryError("");
      if (!user?.id) {
        setCategoryLoading(false);
        return;
      }
      const { data, error } = await supabase
        .from("categories")
        .select("id, name, creator_id")
        .or(`creator_id.is.null,creator_id.eq.${user.id}`)
        .order("name");
      if (!active) return;
      if (error) {
        setCategoryError(error.message);
        setCategories([]);
      } else {
        setCategories(data || []);
      }
      setCategoryLoading(false);
    };
    void loadCategories();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!courseData.thumbnail) {
      setThumbnailPreview("");
      return;
    }
    const url = URL.createObjectURL(courseData.thumbnail);
    setThumbnailPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [courseData.thumbnail]);

  const categoryName = useMemo(
    () => categories.find((category) => category.id === courseData.categoryId)?.name || "",
    [categories, courseData.categoryId],
  );

  const createCategory = async () => {
    const name = categoryDraft.trim();
    if (!name || !user?.id) return;

    const existing = categories.find((category) => category.name.toLowerCase() === name.toLowerCase());
    if (existing) {
      setCourseData((current) => ({ ...current, categoryId: existing.id }));
      setCategoryDraft("");
      setCategoryFormOpen(false);
      return;
    }

    setCategorySaving(true);
    setCategoryError("");
    try {
      const slugBase = name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "") || "course-category";
      const { data, error } = await supabase
        .from("categories")
        .insert({
          name,
          slug: `${slugBase}-${crypto.randomUUID().slice(0, 8)}`,
          creator_id: user.id,
        })
        .select("id, name, creator_id")
        .single();
      if (error) throw error;
      if (!data) throw new Error("The new category was not returned by the database.");

      setCategories((current) => [...current, data].sort((a, b) => a.name.localeCompare(b.name)));
      updateCourseField("categoryId", data.id);
      setCategoryError("");
      setCategoryDraft("");
      setCategoryFormOpen(false);
      toast.success("Your course category was created.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not create this category.";
      toast.error(message);
    } finally {
      setCategorySaving(false);
    }
  };

  const deleteCreatorCategory = async (category: CourseCategory) => {
    if (!user?.id || category.creator_id !== user.id || categoryDeletingId) return;
    if (!window.confirm(`Delete "${category.name}"? A category assigned to a course cannot be deleted.`)) return;

    setCategoryDeletingId(category.id);
    try {
      const { data, error } = await supabase
        .from("categories")
        .delete()
        .eq("id", category.id)
        .eq("creator_id", user.id)
        .select("id")
        .maybeSingle();
      if (error) {
        if (error.code === "23503") {
          throw new Error("This category is assigned to a course. Change that course’s category and save it before deleting.");
        }
        throw error;
      }
      if (!data) throw new Error("This category could not be deleted. Refresh the page and try again.");

      setCategories((current) => current.filter((item) => item.id !== category.id));
      setCourseData((current) => current.categoryId === category.id ? { ...current, categoryId: "" } : current);
      toast.success("Category deleted.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not delete this category.";
      toast.error(message);
    } finally {
      setCategoryDeletingId("");
    }
  };

  const addSection = () => {
    setSections([
      ...sections,
      {
        id: crypto.randomUUID(),
        title: "",
        lessons: [],
      },
    ]);
  };

  const addLesson = (sectionId: string) => {
    setSections(sections.map(section => 
      section.id === sectionId
        ? {
            ...section,
            lessons: [
              ...section.lessons,
              {
                id: crypto.randomUUID(),
                title: "",
                duration: "",
                type: "video",
                description: "",
                videoFile: null,
                videoUrl: null,
                quiz: {
                  enabled: false,
                  required: false,
                  passingScore: 70,
                  maxAttempts: 3,
                  questions: [],
                },
              },
            ],
          }
        : section
    ));
  };

  const deleteSection = (sectionId: string) => {
    setSections(sections.filter(s => s.id !== sectionId));
  };

  const deleteLesson = (sectionId: string, lessonId: string) => {
    setSections(sections.map(section =>
      section.id === sectionId
        ? { ...section, lessons: section.lessons.filter(l => l.id !== lessonId) }
        : section
    ));
  };

  const updateLesson = (sectionId: string, lessonId: string, updates: Partial<Lesson>) => {
    setSections((current) => current.map((section) => section.id !== sectionId ? section : {
        ...section,
        lessons: section.lessons.map((lesson) => lesson.id === lessonId ? { ...lesson, ...updates } : lesson),
    }));
  };

  const updateLessonQuiz = (sectionId: string, lessonId: string, updates: Partial<LessonQuiz>) => {
    setSections((current) => current.map((section) => section.id !== sectionId ? section : ({
      ...section,
      lessons: section.lessons.map((lesson) => lesson.id !== lessonId ? lesson : ({
        ...lesson,
        quiz: { ...lesson.quiz, ...updates },
      })),
    })));
  };

  const updateQuizQuestion = (sectionId: string, lessonId: string, questionId: string, updates: Partial<QuizQuestion>) => {
    setSections((current) => current.map((section) => section.id !== sectionId ? section : ({
      ...section,
      lessons: section.lessons.map((lesson) => lesson.id !== lessonId ? lesson : ({
        ...lesson,
        quiz: {
          ...lesson.quiz,
          questions: lesson.quiz.questions.map((question) => question.id === questionId ? { ...question, ...updates } : question),
        },
      })),
    })));
  };

  const parseDuration = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) return null;
    const parts = trimmed.split(":").map(Number);
    if (!parts.length || parts.some((part) => !Number.isInteger(part) || part < 0)) return null;
    if (parts.length === 1) return parts[0];
    if (parts.length === 2) return parts[1] < 60 ? parts[0] * 60 + parts[1] : null;
    if (parts.length === 3) return parts[1] < 60 && parts[2] < 60 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : null;
    return null;
  };

  const persistCourse = async (publish: boolean) => {
    setFormError("");
    const title = courseData.title.trim();
    const description = courseData.description.trim();
    const price = courseData.price.trim() ? Number(courseData.price) : 0;
    if (!title) {
        setActiveTab("basic");
        setFormError("Add a course title before saving.");
        return;
    }
    if (!Number.isFinite(price) || price < 0) {
        setActiveTab("pricing");
        setFormError("Enter a valid course price of zero or more.");
        return;
    }
    if (publish) {
        if (!description || !courseData.categoryId || (!courseData.thumbnail && !existingThumbnailUrl)) {
          setActiveTab("basic");
          setFormError("Add a description, choose a category, and upload a thumbnail before publishing.");
          return;
        }
        if (!sections.length || sections.some((section) => !section.title.trim() || !section.lessons.length)) {
          setActiveTab("curriculum");
          setFormError("Publishing needs at least one named section, with at least one lesson in every section.");
          return;
        }
        if (sections.some((section) => section.lessons.some((lesson) =>
          !lesson.title.trim()
          || (lesson.type === "video" && !lesson.videoFile && !lesson.videoUrl)
          || (lesson.type === "article" && !lesson.description.trim())
          || parseDuration(lesson.duration) === null
        ))) {
          setActiveTab("curriculum");
          setFormError("Complete each lesson title, duration, and video or article content before publishing.");
          return;
        }
    }
    if (sections.some((section) => !section.title.trim() && (section.lessons.length > 0 || publish))
        || sections.some((section) => section.lessons.some((lesson) => !lesson.title.trim()))) {
        setActiveTab("curriculum");
        setFormError("Name each section and lesson, or remove empty items before saving.");
        return;
    }
    if (sections.some((section) => section.lessons.some((lesson) => lesson.quiz.enabled && (
      !lesson.quiz.questions.length
      || lesson.quiz.questions.some((question) =>
        !question.prompt.trim()
        || question.options.length !== 4
        || question.options.some((option) => !option.text.trim())
        || !question.options.some((option) => option.id === question.correctOptionId)
      )
      || !Number.isInteger(lesson.quiz.passingScore)
      || lesson.quiz.passingScore < 1
      || lesson.quiz.passingScore > 100
      || !Number.isInteger(lesson.quiz.maxAttempts)
      || lesson.quiz.maxAttempts < 1
      || lesson.quiz.maxAttempts > 20
    )))) {
      setActiveTab("curriculum");
      setFormError("Complete each quiz question, all four options, correct answer, passing score, and attempt limit.");
      return;
    }
    if (!user?.id) {
        setFormError("Your session has expired. Sign in again to create a course.");
        return;
    }
    if (editingCourseId && courseLoading) return;
    if (editingCourseId && formError) return;
    if (categoryError) {
        setActiveTab("basic");
        setFormError(`Categories could not be loaded: ${categoryError}`);
        return;
    }

    setSaving(true);
    let createdCourseId: string | null = null;
    const uploadedVideos: string[] = [];
    let uploadedThumbnail: string | null = null;
    try {
        const existingContent = editingCourseId
          ? await supabase
              .from("course_sections")
              .select("id, course_lessons(id, video_url)")
              .eq("course_id", editingCourseId)
          : null;
        if (existingContent?.error) throw existingContent.error;

        let savedCourse: NonNullable<Awaited<ReturnType<typeof createCourse>>["data"]>;
        if (editingCourseId) {
          const updated = await updateCourse(editingCourseId, {
            title,
            description: description || null,
            short_description: description.slice(0, 180) || null,
            category_id: courseData.categoryId || null,
            level: courseData.level as "beginner" | "intermediate" | "advanced",
            price,
            certificate_enabled: courseData.certificateEnabled,
          });
          if (updated.error) throw updated.error;
          if (!updated.data) throw new Error("Could not update this course.");
          savedCourse = updated.data;
          createdCourseId = updated.data.id;
        } else {
          const created = await createCourse({
            title,
            description: description || undefined,
            short_description: description.slice(0, 180) || undefined,
            category_id: courseData.categoryId || undefined,
            level: courseData.level as "beginner" | "intermediate" | "advanced",
            price,
            certificate_enabled: courseData.certificateEnabled,
          });
          if (created.error) throw created.error;
          if (!created.data) throw new Error("Course creation did not return a saved course.");
          savedCourse = created.data;
          createdCourseId = created.data.id;
        }

        if (courseData.thumbnail) {
          const upload = await uploadCourseThumbnail(createdCourseId, courseData.thumbnail);
          if (upload.error) throw upload.error;
          if (!upload.data) throw new Error("Course thumbnail upload returned no file.");
          uploadedThumbnail = upload.data.path;
          const thumbnailUpdate = await updateCourse(createdCourseId, { thumbnail_url: upload.data.url });
          if (thumbnailUpdate.error) throw thumbnailUpdate.error;
          if (!thumbnailUpdate.data) throw new Error("Could not save the course thumbnail.");
          setExistingThumbnailUrl(upload.data.url);
        }

        const savedSectionIds = new Set<string>();
        const savedLessonIds = new Set<string>();
        for (const [sectionIndex, section] of sections.entries()) {
          if (!section.title.trim()) continue;
          let sectionId = section.id;
          if (editingCourseId && (existingContent?.data || []).some((existing) => existing.id === section.id)) {
            const updatedSection = await updateSection(section.id, {
              title: section.title.trim(),
              sort_order: sectionIndex,
            });
            if (updatedSection.error) throw updatedSection.error;
            if (!updatedSection.data) throw new Error(`Could not update section "${section.title}".`);
            sectionId = updatedSection.data.id;
          } else {
            const createdSection = await createSection({
              course_id: createdCourseId,
              title: section.title.trim(),
              sort_order: sectionIndex,
            });
            if (createdSection.error) throw createdSection.error;
            if (!createdSection.data) throw new Error(`Could not save section "${section.title}".`);
            sectionId = createdSection.data.id;
          }
          savedSectionIds.add(sectionId);

          for (const [lessonIndex, lesson] of section.lessons.entries()) {
            if (!lesson.title.trim()) continue;
            let videoPath: string | null = lesson.type === "video" ? lesson.videoUrl : null;
            if (lesson.type === "video" && lesson.videoFile) {
              const upload = await uploadLessonVideo(lesson.id, lesson.videoFile);
              if (upload.error) throw upload.error;
              if (!upload.data) throw new Error(`Could not upload video for "${lesson.title}".`);
              videoPath = upload.data.path;
              uploadedVideos.push(upload.data.path);
            }
            const lessonData = {
              section_id: sectionId,
              title: lesson.title.trim(),
              description: lesson.description.trim() || null,
              video_url: videoPath,
              duration_seconds: parseDuration(lesson.duration) || 0,
              sort_order: lessonIndex,
              is_preview: false,
            };
            const existingLesson = (existingContent?.data || []).some((existingSection) =>
              (existingSection.course_lessons || []).some((existingLessonRow) => existingLessonRow.id === lesson.id),
            );
            if (editingCourseId && existingLesson) {
              const updatedLesson = await updateCourseLesson(lesson.id, lessonData);
              if (updatedLesson.error) throw updatedLesson.error;
              if (!updatedLesson.data) throw new Error(`Could not update lesson "${lesson.title}".`);
              savedLessonIds.add(updatedLesson.data.id);
            } else {
              const createdLesson = await createCourseLesson({ id: lesson.id, ...lessonData });
              if (createdLesson.error) throw createdLesson.error;
              if (!createdLesson.data) throw new Error(`Could not save lesson "${lesson.title}".`);
              savedLessonIds.add(createdLesson.data.id);
            }
            if (lesson.quiz.enabled) {
              if (!lesson.quiz.questions.length) {
                throw new Error(`Add at least one question to the quiz for "${lesson.title}".`);
              }
              const { data: previousQuiz, error: previousQuizError } = await supabase
                .from("lesson_quizzes" as any)
                .select("id, is_required, passing_score, max_attempts")
                .eq("lesson_id", lesson.id)
                .maybeSingle();
              if (previousQuizError) throw previousQuizError;
              let quizChanged = Boolean(previousQuiz && (
                previousQuiz.is_required !== lesson.quiz.required
                || Number(previousQuiz.passing_score) !== lesson.quiz.passingScore
                || Number(previousQuiz.max_attempts) !== lesson.quiz.maxAttempts
              ));
              if (previousQuiz) {
                const { data: previousQuestions, error: previousQuestionError } = await supabase
                  .from("lesson_quiz_questions" as any)
                  .select("id, prompt, sort_order")
                  .eq("quiz_id", previousQuiz.id)
                  .order("sort_order");
                if (previousQuestionError) throw previousQuestionError;
                const previousQuestionIds = (previousQuestions || []).map((question: any) => question.id);
                const [{ data: previousOptions, error: previousOptionError }, { data: previousAnswers, error: previousAnswerError }] = previousQuestionIds.length
                  ? await Promise.all([
                      supabase.from("lesson_quiz_options" as any).select("id, question_id, option_text, sort_order").in("question_id", previousQuestionIds).order("sort_order"),
                      supabase.from("lesson_quiz_answer_keys" as any).select("question_id, option_id").in("question_id", previousQuestionIds),
                    ])
                  : [{ data: [], error: null }, { data: [], error: null }];
                if (previousOptionError) throw previousOptionError;
                if (previousAnswerError) throw previousAnswerError;
                const oldOptionsByQuestion = new Map<string, any[]>();
                for (const option of previousOptions || []) {
                  oldOptionsByQuestion.set(option.question_id, [...(oldOptionsByQuestion.get(option.question_id) || []), option]);
                }
                const oldAnswerByQuestion = new Map((previousAnswers || []).map((answer: any) => [answer.question_id, answer.option_id]));
                if ((previousQuestions || []).length !== lesson.quiz.questions.length) quizChanged = true;
                for (const [questionIndex, question] of lesson.quiz.questions.entries()) {
                  const oldQuestion = (previousQuestions || [])[questionIndex];
                  if (!oldQuestion) {
                    quizChanged = true;
                    continue;
                  }
                  const oldOptions = oldOptionsByQuestion.get(oldQuestion.id) || [];
                  const currentCorrectIndex = question.options.findIndex((option) => option.id === question.correctOptionId);
                  const oldCorrectIndex = oldOptions.findIndex((option) => option.id === oldAnswerByQuestion.get(oldQuestion.id));
                  if (
                    oldQuestion.prompt !== question.prompt.trim()
                    || oldOptions.length !== question.options.length
                    || oldOptions.some((option: any, optionIndex: number) => option.option_text !== question.options[optionIndex]?.text.trim())
                    || oldCorrectIndex !== currentCorrectIndex
                  ) {
                    quizChanged = true;
                  }
                }
              }
              if (previousQuiz && quizChanged) {
                const { error: resetAttemptsError } = await supabase.rpc("reset_lesson_quiz_attempts" as any, {
                  p_quiz_id: previousQuiz.id,
                });
                if (resetAttemptsError) throw resetAttemptsError;
              }
              const { data: quiz, error: quizError } = await supabase
                .from("lesson_quizzes" as any)
                .upsert(
                  {
                    lesson_id: lesson.id,
                    is_required: lesson.quiz.required,
                    passing_score: lesson.quiz.passingScore,
                    max_attempts: lesson.quiz.maxAttempts,
                    updated_at: new Date().toISOString(),
                  },
                  { onConflict: "lesson_id" },
                )
                .select("id")
                .single();
              if (quizError) throw quizError;
              if (!quiz?.id) throw new Error(`Could not save quiz for "${lesson.title}".`);

              const { data: questionsToReplace, error: previousQuestionError } = await supabase
                .from("lesson_quiz_questions" as any)
                .select("id")
                .eq("quiz_id", quiz.id);
              if (previousQuestionError) throw previousQuestionError;
              const previousQuestionIds = (questionsToReplace || []).map((question: any) => question.id);
              if (previousQuestionIds.length) {
                const { error: deleteQuestionError } = await supabase
                  .from("lesson_quiz_questions" as any)
                  .delete()
                  .in("id", previousQuestionIds);
                if (deleteQuestionError) throw deleteQuestionError;
              }

              for (const [questionIndex, question] of lesson.quiz.questions.entries()) {
                const prompt = question.prompt.trim();
                if (!prompt || question.options.some((option) => !option.text.trim())) {
                  throw new Error(`Complete the question and all four answer options in "${lesson.title}".`);
                }
                const { data: savedQuestion, error: saveQuestionError } = await supabase
                  .from("lesson_quiz_questions" as any)
                  .insert({
                    quiz_id: quiz.id,
                    prompt,
                    sort_order: questionIndex,
                  })
                  .select("id")
                  .single();
                if (saveQuestionError) throw saveQuestionError;
                if (!savedQuestion?.id) throw new Error("Could not save a quiz question.");

                const { data: savedOptions, error: saveOptionsError } = await supabase
                  .from("lesson_quiz_options" as any)
                  .insert(question.options.map((option, optionIndex) => ({
                    question_id: savedQuestion.id,
                    option_text: option.text.trim(),
                    sort_order: optionIndex,
                  })))
                  .select("id, sort_order");
                if (saveOptionsError) throw saveOptionsError;
                const correctIndex = question.options.findIndex((option) => option.id === question.correctOptionId);
                const correctOption = (savedOptions || []).find((option: any) => option.sort_order === correctIndex);
                if (!correctOption) throw new Error("Choose a correct answer for every quiz question.");
                const { error: answerError } = await supabase
                  .from("lesson_quiz_answer_keys" as any)
                  .insert({ question_id: savedQuestion.id, option_id: correctOption.id });
                if (answerError) throw answerError;
              }
            } else {
              const { error: removeQuizError } = await supabase
                .from("lesson_quizzes" as any)
                .delete()
                .eq("lesson_id", lesson.id);
              if (removeQuizError) throw removeQuizError;
            }
          }
        }

        if (editingCourseId) {
          const oldSections = existingContent?.data || [];
          for (const section of oldSections) {
            for (const lesson of section.course_lessons || []) {
              if (!savedLessonIds.has(lesson.id)) {
                const deletedLesson = await deleteCourseLesson(lesson.id);
                if (deletedLesson.error) throw deletedLesson.error;
                if (lesson.video_url) {
                  const deletedVideo = await deleteLessonVideo(lesson.video_url);
                  if (deletedVideo.error) console.error("Could not delete removed lesson video:", deletedVideo.error);
                }
              }
            }
            if (!savedSectionIds.has(section.id)) {
              const deletedSection = await deleteSection(section.id);
              if (deletedSection.error) throw deletedSection.error;
            }
          }
        }

        if (publish) {
          const published = await publishCourse(createdCourseId);
          if (published.error) throw published.error;
          if (!published.data) throw new Error("Course was saved but publishing did not complete.");
          savedCourse = published.data;
        }

        toast.success(editingCourseId
          ? publish ? "Course updated and published." : "Course changes saved."
          : publish ? "Course published successfully." : "Course draft saved.");
        navigate(publish ? `/courses/${savedCourse.slug}` : "/creator/courses");
    } catch (error) {
        const message = error instanceof Error ? error.message : "Could not save the course.";
        if (createdCourseId && !editingCourseId) {
          const cleanup = await deleteCourse(createdCourseId);
          if (cleanup.error) console.error("Could not clean up incomplete course:", cleanup.error);
        }
        if (uploadedThumbnail && !editingCourseId) {
          const cleanup = await deleteCourseThumbnail(uploadedThumbnail);
          if (cleanup.error) console.error("Could not clean up course thumbnail:", cleanup.error);
        }
        if (uploadedVideos.length && !editingCourseId) {
          const cleanupResults = await Promise.all(uploadedVideos.map((path) => deleteLessonVideo(path)));
          cleanupResults.forEach((result) => {
            if (result.error) console.error("Could not clean up lesson video:", result.error);
          });
        }
        setFormError(message);
        toast.error(message);
    } finally {
        setSaving(false);
    }
  };

  const updateCourseField = <K extends keyof typeof courseData>(key: K, value: (typeof courseData)[K]) => {
    setCourseData((current) => ({ ...current, [key]: value }));
  };

  if (courseLoading) {
    return (
      <div role="status" style={{ display: "grid", minHeight: 360, placeItems: "center", color: S.dim }}>
        Loading course for editing…
      </div>
    );
  }

  return (
    <div style={{ fontFamily: "Inter,sans-serif", maxWidth: 1200, margin: "0 auto" }}>
      {/* Header */}
      <div style={{ marginBottom: 32 }}>
        <Link 
          to="/creator/courses"
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 8,
            color: S.accent,
            fontSize: 14,
            fontWeight: 500,
            textDecoration: "none",
            marginBottom: 16,
          }}
        >
          <ArrowLeft size={16} />
          Back to Courses
        </Link>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 16 }}>
          <div>
            <h1 style={{ fontSize: 28, fontWeight: 700, color: S.full, margin: 0, marginBottom: 8 }}>
              {editingCourseId ? "Edit Course" : "Create New Course"}
            </h1>
            <p style={{ fontSize: 15, color: S.dim, margin: 0 }}>
              {editingCourseId ? "Update course details, pricing, and curriculum." : "Build your course content and curriculum"}
            </p>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
            <button type="button" onClick={() => setPreviewOpen(true)} style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 18px",
              background: S.card,
              border: `1px solid ${S.border}`,
              borderRadius: 8,
              fontSize: 15,
              fontWeight: 500,
              color: S.full,
              cursor: "pointer",
            }}>
              <Eye size={18} />
              Preview
            </button>
            <button type="button" onClick={() => void persistCourse(false)} disabled={saving || courseLoading} style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 18px",
              background: S.card,
              border: `1px solid ${S.border}`,
              borderRadius: 8,
              fontSize: 15,
              fontWeight: 600,
              color: S.full,
              cursor: saving ? "wait" : "pointer",
              opacity: saving ? .7 : 1,
            }}>
              {saving ? <LoaderCircle size={18} className="animate-spin" /> : <Save size={18} />}
              {editingCourseId ? "Save Changes" : "Save Draft"}
            </button>
            <button type="button" onClick={() => void persistCourse(true)} disabled={saving || courseLoading} style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              padding: "10px 18px",
              background: S.accent,
              border: "none",
              borderRadius: 8,
              fontSize: 15,
              fontWeight: 600,
              color: "#FFFFFF",
              cursor: saving ? "wait" : "pointer",
              opacity: saving ? .7 : 1,
            }}>
              {saving ? <LoaderCircle size={18} className="animate-spin" /> : <Save size={18} />}
              {saving ? "Saving…" : editingCourseId ? "Save & Publish" : "Publish Course"}
            </button>
          </div>
        </div>
      </div>

      {formError && (
        <div role="alert" style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 16, padding: "12px 16px", marginBottom: 20, color: "#B42318", background: "#FEF3F2", border: "1px solid #FECDCA", borderRadius: 10, fontSize: 14 }}>
          <span>{formError}</span>
          <button type="button" onClick={() => setFormError("")} aria-label="Dismiss error" style={{ border: 0, background: "transparent", color: "#B42318", cursor: "pointer" }}>
            <X size={16} />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div style={{ 
        display: "flex", 
        gap: 0, 
        borderBottom: `2px solid ${S.border}`,
        marginBottom: 32,
      }}>
        {(["basic", "curriculum", "pricing"] as const).map(tab => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab)}
            style={{
              padding: "12px 24px",
              background: "transparent",
              border: "none",
              borderBottom: `3px solid ${activeTab === tab ? S.accent : "transparent"}`,
              color: activeTab === tab ? S.accent : S.dim,
              fontSize: 15,
              fontWeight: 600,
              cursor: "pointer",
              textTransform: "capitalize",
              marginBottom: -2,
            }}
          >
            {tab === "basic" ? "Basic Info" : tab}
          </button>
        ))}
      </div>

      {/* Tab Content */}
      {activeTab === "basic" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{
            background: S.card,
            borderRadius: 12,
            border: `1px solid ${S.border}`,
            padding: 32,
          }}>
            <h2 style={{ fontSize: 20, fontWeight: 600, color: S.full, margin: 0, marginBottom: 24 }}>
              Course Information
            </h2>
            
            <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
              {/* Title */}
              <div>
                <label style={{ 
                  display: "block", 
                  fontSize: 14, 
                  fontWeight: 600, 
                  color: S.full, 
                  marginBottom: 8 
                }}>
                  Course Title *
                </label>
                <input
                  type="text"
                  placeholder="e.g., Advanced React Patterns"
                  value={courseData.title}
                  onChange={(e) => updateCourseField("title", e.target.value)}
                  required
                  style={{
                    width: "100%",
                    padding: "12px 16px",
                    border: `1px solid ${S.border}`,
                    borderRadius: 8,
                    fontSize: 15,
                    fontFamily: "Inter,sans-serif",
                    outline: "none",
                  }}
                />
              </div>

              {/* Description */}
              <div>
                <label style={{ 
                  display: "block", 
                  fontSize: 14, 
                  fontWeight: 600, 
                  color: S.full, 
                  marginBottom: 8 
                }}>
                  Description *
                </label>
                <textarea 
                  placeholder="Describe what students will learn..."
                  value={courseData.description}
                  onChange={(e) => updateCourseField("description", e.target.value)}
                  rows={5}
                  required
                  style={{
                    width: "100%",
                    padding: "12px 16px",
                    border: `1px solid ${S.border}`,
                    borderRadius: 8,
                    fontSize: 15,
                    fontFamily: "Inter,sans-serif",
                    outline: "none",
                    resize: "vertical",
                  }}
                />
              </div>

              {/* Category & Level */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                <div>
                  <label style={{ 
                    display: "block", 
                    fontSize: 14, 
                    fontWeight: 600, 
                    color: S.full, 
                    marginBottom: 8 
                  }}>
                    Category *
                  </label>
                  <div style={{ display: "flex", gap: 8 }}>
                    <select
                      value={courseData.categoryId}
                      onChange={(e) => updateCourseField("categoryId", e.target.value)}
                      disabled={categoryLoading || !!categoryError}
                      style={{
                        flex: 1,
                        minWidth: 0,
                        padding: "12px 16px",
                        border: `1px solid ${S.border}`,
                        borderRadius: 8,
                        fontSize: 15,
                        fontFamily: "Inter,sans-serif",
                        outline: "none",
                        background: S.card,
                      }}
                    >
                      <option value="">{categoryLoading ? "Loading categories…" : "Select a category"}</option>
                      {categories.map((category) => <option key={category.id} value={category.id}>{category.name}</option>)}
                    </select>
                    <button
                      type="button"
                      onClick={() => setCategoryFormOpen((open) => !open)}
                      style={{
                        flexShrink: 0,
                        display: "inline-flex",
                        alignItems: "center",
                        gap: 6,
                        padding: "0 12px",
                        border: `1px solid ${S.border}`,
                        borderRadius: 8,
                        background: S.card,
                        color: S.accent,
                        fontSize: 13,
                        fontWeight: 600,
                        cursor: "pointer",
                      }}
                    >
                      <Plus size={15} /> New category
                    </button>
                  </div>
                  {categoryFormOpen && (
                    <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                      <input
                        type="text"
                        value={categoryDraft}
                        onChange={(event) => setCategoryDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === "Enter") {
                            event.preventDefault();
                            void createCategory();
                          }
                        }}
                        maxLength={80}
                        placeholder="Name your course category"
                        aria-label="New course category name"
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: "10px 12px",
                          border: `1px solid ${S.border}`,
                          borderRadius: 8,
                          fontSize: 14,
                          fontFamily: "Inter,sans-serif",
                        }}
                      />
                      <button
                        type="button"
                        onClick={() => void createCategory()}
                        disabled={categorySaving || !categoryDraft.trim()}
                        style={{
                          padding: "10px 14px",
                          border: 0,
                          borderRadius: 8,
                          background: categorySaving || !categoryDraft.trim() ? "#CBD5E1" : S.accent,
                          color: "#fff",
                          fontSize: 13,
                          fontWeight: 600,
                          cursor: categorySaving || !categoryDraft.trim() ? "not-allowed" : "pointer",
                        }}
                      >
                        {categorySaving ? "Creating…" : "Create category"}
                      </button>
                    </div>
                  )}
                  {categoryError && <p role="alert" style={{ color: "#B42318", fontSize: 12, margin: "6px 0 0" }}>Could not load categories: {categoryError}</p>}
                  {categories.some((category) => category.creator_id === user?.id) && (
                    <div style={{ marginTop: 12 }}>
                      <p style={{ color: S.dim, fontSize: 12, fontWeight: 600, margin: "0 0 7px" }}>Your categories</p>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                        {categories
                          .filter((category) => category.creator_id === user?.id)
                          .map((category) => (
                            <span
                              key={category.id}
                              style={{
                                display: "inline-flex",
                                alignItems: "center",
                                gap: 8,
                                padding: "5px 8px 5px 10px",
                                border: `1px solid ${S.border}`,
                                borderRadius: 999,
                                color: S.full,
                                fontSize: 12,
                              }}
                            >
                              {category.name}
                              <button
                                type="button"
                                onClick={() => void deleteCreatorCategory(category)}
                                disabled={Boolean(categoryDeletingId)}
                                aria-label={`Delete ${category.name} category`}
                                title="Delete category"
                                style={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  justifyContent: "center",
                                  width: 22,
                                  height: 22,
                                  padding: 0,
                                  border: 0,
                                  borderRadius: "50%",
                                  background: "transparent",
                                  color: categoryDeletingId === category.id ? S.dim : "#B42318",
                                  cursor: categoryDeletingId ? "wait" : "pointer",
                                }}
                              >
                                {categoryDeletingId === category.id
                                  ? <LoaderCircle size={13} className="animate-spin" />
                                  : <Trash2 size={13} />}
                              </button>
                            </span>
                          ))}
                      </div>
                    </div>
                  )}
                </div>
                <div>
                  <label style={{ 
                    display: "block", 
                    fontSize: 14, 
                    fontWeight: 600, 
                    color: S.full, 
                    marginBottom: 8 
                  }}>
                    Level *
                  </label>
                  <select 
                    value={courseData.level}
                    onChange={(e) => updateCourseField("level", e.target.value)}
                    style={{
                      width: "100%",
                      padding: "12px 16px",
                      border: `1px solid ${S.border}`,
                      borderRadius: 8,
                      fontSize: 15,
                      fontFamily: "Inter,sans-serif",
                      outline: "none",
                      background: S.card,
                    }}
                  >
                    <option value="beginner">Beginner</option>
                    <option value="intermediate">Intermediate</option>
                    <option value="advanced">Advanced</option>
                  </select>
                </div>
              </div>

              {/* Thumbnail Upload */}
              <div>
                <label style={{ 
                  display: "block", 
                  fontSize: 14, 
                  fontWeight: 600, 
                  color: S.full, 
                  marginBottom: 8 
                }}>
                  Course Thumbnail *
                </label>
                <label htmlFor="course-thumbnail" style={{
                  border: `2px dashed ${S.border}`,
                  borderRadius: 8,
                  padding: 40,
                  textAlign: "center",
                  cursor: "pointer",
                  display: "block",
                }}>
                  <input
                    id="course-thumbnail"
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={(event) => updateCourseField("thumbnail", event.target.files?.[0] || null)}
                    style={{ display: "none" }}
                  />
                  {thumbnailPreview || existingThumbnailUrl
                    ? <img src={thumbnailPreview || existingThumbnailUrl} alt="Course thumbnail preview" style={{ display: "block", width: "100%", maxHeight: 220, objectFit: "cover", borderRadius: 8, marginBottom: 12 }} />
                    : <Upload size={32} style={{ color: S.dim, margin: "0 auto 12px" }} />}
                  <p style={{ fontSize: 14, color: S.dim, margin: 0, marginBottom: 4 }}>
                    {courseData.thumbnail?.name || (existingThumbnailUrl
                      ? <>Current thumbnail · <span style={{ color: S.accent, fontWeight: 600 }}>replace image</span></>
                      : <>Choose an image <span style={{ color: S.accent, fontWeight: 600 }}>browse files</span></>)}
                  </p>
                  <p style={{ fontSize: 13, color: S.dim, margin: 0 }}>
                    JPEG, PNG or WebP · up to 5 MB · 16:9 recommended
                  </p>
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeTab === "curriculum" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          {/* Sections */}
          {sections.map((section, sectionIndex) => (
            <div 
              key={section.id}
              style={{
                background: S.card,
                borderRadius: 12,
                border: `1px solid ${S.border}`,
                overflow: "hidden",
              }}
            >
              {/* Section Header */}
              <div style={{
                padding: "20px 24px",
                background: S.accentLight,
                borderBottom: `1px solid ${S.border}`,
                display: "flex",
                alignItems: "center",
                gap: 12,
              }}>
                <GripVertical size={20} style={{ color: S.dim, cursor: "grab" }} />
                <div style={{ flex: 1 }}>
                  <input 
                    type="text"
                    value={section.title}
                    onChange={(e) => setSections((current) => current.map((item) => item.id === section.id ? { ...item, title: e.target.value } : item))}
                    placeholder={`Section ${sectionIndex + 1}`}
                    style={{
                      width: "100%",
                      padding: "8px 12px",
                      border: `1px solid ${S.border}`,
                      borderRadius: 6,
                      fontSize: 16,
                      fontWeight: 600,
                      fontFamily: "Inter,sans-serif",
                      outline: "none",
                      background: S.card,
                    }}
                  />
                </div>
                <button
                  onClick={() => addLesson(section.id)}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    gap: 6,
                    padding: "8px 14px",
                    background: S.accent,
                    color: "#FFFFFF",
                    border: "none",
                    borderRadius: 6,
                    fontSize: 13,
                    fontWeight: 600,
                    cursor: "pointer",
                  }}
                >
                  <Plus size={16} />
                  Add Lesson
                </button>
                <button
                  onClick={() => deleteSection(section.id)}
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 6,
                    border: `1px solid ${S.border}`,
                    background: S.card,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    cursor: "pointer",
                  }}
                >
                  <Trash2 size={16} style={{ color: "#EF4444" }} />
                </button>
              </div>

              {/* Lessons */}
              <div style={{ padding: 0 }}>
                {section.lessons.map((lesson, lessonIndex) => (
                  <div 
                    key={lesson.id}
                    style={{
                      padding: "16px 24px",
                      borderBottom: lessonIndex < section.lessons.length - 1 ? `1px solid ${S.border}` : "none",
                      display: "flex",
                                    flexDirection: "column",
                      gap: 12,
                    }}
                  >
                                  <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
                                  <GripVertical size={18} style={{ color: S.dim, cursor: "grab" }} />
                                  <div className="grid flex-1 grid-cols-1 items-end gap-3 sm:grid-cols-[minmax(0,1fr)_170px_130px]">
                                    <div>
                                      <label htmlFor={`lesson-title-${lesson.id}`} style={{ display: "block", marginBottom: 6, color: S.full, fontSize: 12, fontWeight: 600 }}>
                                        Lesson title <span aria-hidden="true">*</span>
                                      </label>
                                      <input
                                        id={`lesson-title-${lesson.id}`}
                                        type="text"
                                        value={lesson.title}
                                        onChange={(event) => updateLesson(section.id, lesson.id, { title: event.target.value })}
                                        placeholder="e.g. Course introduction"
                                        required
                                        style={{
                                          width: "100%",
                                          boxSizing: "border-box",
                                          padding: "9px 11px",
                                          border: `1px solid ${S.border}`,
                                          borderRadius: 6,
                                          fontSize: 14,
                                          fontFamily: "Inter,sans-serif",
                                          outline: "none",
                                        }}
                                      />
                                    </div>
                                    <div>
                                      <label htmlFor={`lesson-type-${lesson.id}`} style={{ display: "block", marginBottom: 6, color: S.full, fontSize: 12, fontWeight: 600 }}>
                                        Lesson format
                                      </label>
                                      <select
                                        id={`lesson-type-${lesson.id}`}
                                        value={lesson.type}
                                        onChange={(event) => updateLesson(section.id, lesson.id, {
                                          type: event.target.value as "video" | "article",
                                          videoFile: null,
                                        })}
                                        style={{
                                          width: "100%",
                                          boxSizing: "border-box",
                                          padding: "9px 11px",
                                          border: `1px solid ${S.border}`,
                                          borderRadius: 6,
                                          fontSize: 14,
                                          fontFamily: "Inter,sans-serif",
                                          outline: "none",
                                          background: S.card,
                                        }}
                                      >
                                        <option value="video">Video lesson</option>
                                        <option value="article">Text lesson</option>
                                      </select>
                                    </div>
                                    <div>
                                      <label htmlFor={`lesson-duration-${lesson.id}`} style={{ display: "block", marginBottom: 6, color: S.full, fontSize: 12, fontWeight: 600 }}>
                                        Duration *
                                      </label>
                                      <input
                                        id={`lesson-duration-${lesson.id}`}
                                        type="text"
                                        inputMode="numeric"
                                        value={lesson.duration}
                                        onChange={(event) => updateLesson(section.id, lesson.id, { duration: event.target.value })}
                                        placeholder="mm:ss"
                                        aria-describedby={`lesson-duration-help-${lesson.id}`}
                                        required
                                        style={{
                                          width: "100%",
                                          boxSizing: "border-box",
                                          padding: "9px 11px",
                                          border: `1px solid ${S.border}`,
                                          borderRadius: 6,
                                          fontSize: 14,
                                          fontFamily: "Inter,sans-serif",
                                          outline: "none",
                                        }}
                                      />
                                      <span id={`lesson-duration-help-${lesson.id}`} style={{ display: "block", marginTop: 4, color: S.dim, fontSize: 11 }}>
                                        Minutes:seconds
                                      </span>
                                    </div>
                                  </div>
                    <button
                      type="button"
                      onClick={() => deleteLesson(section.id, lesson.id)}
                      style={{
                        width: 32,
                        height: 32,
                        borderRadius: 6,
                        border: "none",
                        background: "transparent",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        cursor: "pointer",
                      }}
                    >
                      <Trash2 size={16} style={{ color: S.dim }} />
                    </button>
                    </div>
                    <div style={{ padding: "0 0 0 30px" }}>
                      {lesson.type === "video" ? (
                        <div>
                          <label htmlFor={`lesson-video-${lesson.id}`} style={{ display: "block", marginBottom: 6, color: S.full, fontSize: 12, fontWeight: 600 }}>
                            Lesson video <span aria-hidden="true">*</span>
                          </label>
                          <label htmlFor={`lesson-video-${lesson.id}`} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: 10, border: `1px dashed ${S.border}`, borderRadius: 8, color: S.dim, fontSize: 13, cursor: "pointer" }}>
                            <span style={{ display: "inline-flex", alignItems: "center", gap: 7, padding: "7px 10px", border: `1px solid ${S.border}`, borderRadius: 7, color: S.accent, fontWeight: 600 }}>
                              <Upload size={15} /> {lesson.videoFile ? "Replace video" : "Choose video"}
                            </span>
                            <span>{lesson.videoFile?.name || (lesson.videoUrl ? "Current video saved · choose a file to replace it" : "MP4, WebM or MOV · up to 500 MB")}</span>
                            <input
                              id={`lesson-video-${lesson.id}`}
                              type="file"
                              accept="video/mp4,video/webm,video/quicktime,video/x-m4v"
                              onChange={(event) => {
                                updateLesson(section.id, lesson.id, { videoFile: event.target.files?.[0] || null });
                                event.currentTarget.value = "";
                              }}
                              style={{ position: "absolute", width: 1, height: 1, padding: 0, margin: -1, overflow: "hidden", clip: "rect(0, 0, 0, 0)", whiteSpace: "nowrap", border: 0 }}
                            />
                          </label>
                          <label htmlFor={`lesson-summary-${lesson.id}`} style={{ display: "block", margin: "12px 0 6px", color: S.full, fontSize: 12, fontWeight: 600 }}>
                            Lesson summary <span style={{ color: S.dim, fontWeight: 400 }}>(optional)</span>
                          </label>
                          <textarea
                            id={`lesson-summary-${lesson.id}`}
                            value={lesson.description}
                            onChange={(event) => updateLesson(section.id, lesson.id, { description: event.target.value })}
                            placeholder="Briefly explain what learners will cover in this video."
                            rows={3}
                            style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", border: `1px solid ${S.border}`, borderRadius: 7, color: S.full, font: "14px Inter,sans-serif", resize: "vertical" }}
                          />
                        </div>
                      ) : (
                        <div>
                          <label htmlFor={`lesson-article-${lesson.id}`} style={{ display: "block", marginBottom: 6, color: S.full, fontSize: 12, fontWeight: 600 }}>
                            Reading content <span aria-hidden="true">*</span>
                          </label>
                          <textarea
                            id={`lesson-article-${lesson.id}`}
                            value={lesson.description}
                            onChange={(event) => updateLesson(section.id, lesson.id, { description: event.target.value })}
                            placeholder="Write the explanation, steps, examples, or notes your learners should study."
                            aria-describedby={`lesson-article-help-${lesson.id}`}
                            rows={7}
                            required
                            style={{ width: "100%", boxSizing: "border-box", padding: "10px 12px", border: `1px solid ${S.border}`, borderRadius: 7, color: S.full, font: "14px Inter,sans-serif", lineHeight: 1.6, resize: "vertical" }}
                          />
                          <span id={`lesson-article-help-${lesson.id}`} style={{ display: "block", marginTop: 5, color: S.dim, fontSize: 11 }}>
                            This text appears in the learner course player.
                          </span>
                        </div>
                      )}
                      <section style={{ marginTop: 18, overflow: "hidden", border: `1px solid ${lesson.quiz.enabled ? `${S.accent}55` : S.border}`, borderRadius: 12, background: lesson.quiz.enabled ? "#FAFAFF" : S.card }}>
                        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, padding: "14px 16px" }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 11 }}>
                            <span style={{ display: "grid", width: 38, height: 38, placeItems: "center", borderRadius: 11, background: S.accentLight, color: S.accent }}>
                              <CircleHelp size={19} />
                            </span>
                            <div>
                              <strong style={{ display: "block", color: S.full, fontSize: 13 }}>Lesson quiz</strong>
                              <span style={{ display: "block", marginTop: 3, color: S.dim, fontSize: 11 }}>
                                {lesson.quiz.enabled ? `${lesson.quiz.questions.length} question${lesson.quiz.questions.length === 1 ? "" : "s"} configured` : "Add an optional knowledge check after this lesson"}
                              </span>
                            </div>
                          </div>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 9, cursor: "pointer", color: S.full, fontSize: 12, fontWeight: 600 }}>
                            <input
                              type="checkbox"
                              checked={lesson.quiz.enabled}
                              onChange={(event) => updateLessonQuiz(section.id, lesson.id, { enabled: event.target.checked })}
                              aria-label={`Add quiz to ${lesson.title || "lesson"}`}
                              style={{ width: 17, height: 17, accentColor: S.accent }}
                            />
                            Add quiz
                          </label>
                        </div>
                        {lesson.quiz.enabled && (
                          <div style={{ display: "grid", gap: 16, padding: 16, borderTop: `1px solid ${S.border}` }}>
                            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                              <label style={{ display: "flex", alignItems: "flex-start", gap: 9, padding: 12, border: `1px solid ${S.border}`, borderRadius: 9, background: "#fff", color: S.full, fontSize: 12, fontWeight: 600 }}>
                                <input
                                  type="checkbox"
                                  checked={lesson.quiz.required}
                                  onChange={(event) => updateLessonQuiz(section.id, lesson.id, { required: event.target.checked })}
                                  style={{ marginTop: 1, accentColor: S.accent }}
                                />
                                <span>Required to complete course</span>
                              </label>
                              <label style={{ display: "grid", gap: 5, color: S.full, fontSize: 11, fontWeight: 600 }}>
                                Passing score (%)
                                <input
                                  type="number"
                                  min={1}
                                  max={100}
                                  value={lesson.quiz.passingScore}
                                  onChange={(event) => updateLessonQuiz(section.id, lesson.id, { passingScore: Number(event.target.value) })}
                                  style={{ width: "100%", boxSizing: "border-box", padding: "9px 10px", border: `1px solid ${S.border}`, borderRadius: 7, font: "13px Inter,sans-serif" }}
                                />
                              </label>
                              <label style={{ display: "grid", gap: 5, color: S.full, fontSize: 11, fontWeight: 600 }}>
                                Maximum attempts
                                <input
                                  type="number"
                                  min={1}
                                  max={20}
                                  value={lesson.quiz.maxAttempts}
                                  onChange={(event) => updateLessonQuiz(section.id, lesson.id, { maxAttempts: Number(event.target.value) })}
                                  style={{ width: "100%", boxSizing: "border-box", padding: "9px 10px", border: `1px solid ${S.border}`, borderRadius: 7, font: "13px Inter,sans-serif" }}
                                />
                              </label>
                            </div>
                            {!lesson.quiz.required && (
                              <p style={{ margin: "-6px 0 0", color: S.dim, fontSize: 11 }}>
                                This quiz is for practice and won’t block course completion.
                              </p>
                            )}
                            <div style={{ display: "grid", gap: 12 }}>
                              {lesson.quiz.questions.map((question, questionIndex) => (
                                <article key={question.id} style={{ padding: 14, border: `1px solid ${S.border}`, borderRadius: 10, background: "#fff" }}>
                                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, marginBottom: 10 }}>
                                    <strong style={{ color: S.full, fontSize: 12 }}>Question {questionIndex + 1}</strong>
                                    <button
                                      type="button"
                                      onClick={() => updateLessonQuiz(section.id, lesson.id, {
                                        questions: lesson.quiz.questions.filter((item) => item.id !== question.id),
                                      })}
                                      aria-label={`Remove question ${questionIndex + 1}`}
                                      style={{ display: "grid", width: 30, height: 30, placeItems: "center", border: 0, borderRadius: 7, background: "#FEF2F2", color: "#DC2626", cursor: "pointer" }}
                                    >
                                      <Trash2 size={14} />
                                    </button>
                                  </div>
                                  <textarea
                                    value={question.prompt}
                                    onChange={(event) => updateQuizQuestion(section.id, lesson.id, question.id, { prompt: event.target.value })}
                                    rows={2}
                                    placeholder="Write the question…"
                                    aria-label={`Question ${questionIndex + 1}`}
                                    style={{ width: "100%", boxSizing: "border-box", resize: "vertical", padding: "10px 11px", border: `1px solid ${S.border}`, borderRadius: 8, color: S.full, font: "13px Inter,sans-serif" }}
                                  />
                                  <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                                    {question.options.map((option, optionIndex) => (
                                      <label key={option.id} style={{ display: "flex", alignItems: "center", gap: 9 }}>
                                        <input
                                          type="radio"
                                          name={`correct-${question.id}`}
                                          checked={question.correctOptionId === option.id}
                                          onChange={() => updateQuizQuestion(section.id, lesson.id, question.id, { correctOptionId: option.id })}
                                          aria-label={`Mark option ${String.fromCharCode(65 + optionIndex)} correct`}
                                          style={{ accentColor: S.accent }}
                                        />
                                        <span style={{ display: "grid", width: 25, height: 25, flexShrink: 0, placeItems: "center", borderRadius: 7, background: question.correctOptionId === option.id ? S.accentLight : "#F1F5F9", color: question.correctOptionId === option.id ? S.accent : S.dim, fontSize: 11, fontWeight: 700 }}>
                                          {String.fromCharCode(65 + optionIndex)}
                                        </span>
                                        <input
                                          type="text"
                                          value={option.text}
                                          onChange={(event) => updateQuizQuestion(section.id, lesson.id, question.id, {
                                            options: question.options.map((item) => item.id === option.id ? { ...item, text: event.target.value } : item),
                                          })}
                                          placeholder={`Answer option ${String.fromCharCode(65 + optionIndex)}`}
                                          aria-label={`Answer option ${String.fromCharCode(65 + optionIndex)}`}
                                          style={{ minWidth: 0, flex: 1, boxSizing: "border-box", padding: "8px 10px", border: `1px solid ${S.border}`, borderRadius: 7, color: S.full, font: "12px Inter,sans-serif" }}
                                        />
                                      </label>
                                    ))}
                                  </div>
                                  <p style={{ margin: "9px 0 0", color: S.dim, fontSize: 10 }}>Select the radio button beside the correct answer.</p>
                                </article>
                              ))}
                              <button
                                type="button"
                                onClick={() => updateLessonQuiz(section.id, lesson.id, { questions: [...lesson.quiz.questions, createEmptyQuestion()] })}
                                style={{ display: "flex", minHeight: 40, alignItems: "center", justifyContent: "center", gap: 7, border: `1px dashed ${S.accent}70`, borderRadius: 9, background: "#fff", color: S.accent, font: "600 12px Inter,sans-serif", cursor: "pointer" }}
                              >
                                <Plus size={15} /> Add question
                              </button>
                            </div>
                          </div>
                        )}
                      </section>
                    </div>
                  </div>
                ))}
                {section.lessons.length === 0 && (
                  <div style={{ 
                    padding: "32px 24px", 
                    textAlign: "center",
                    color: S.dim,
                    fontSize: 14,
                  }}>
                    No lessons yet. Click "Add Lesson" to get started.
                  </div>
                )}
              </div>
            </div>
          ))}

          {/* Add Section Button */}
          <button
            onClick={addSection}
            style={{
              width: "100%",
              padding: "16px",
              background: S.card,
              border: `2px dashed ${S.border}`,
              borderRadius: 12,
              color: S.accent,
              fontSize: 15,
              fontWeight: 600,
              cursor: "pointer",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              gap: 8,
            }}
          >
            <Plus size={20} />
            Add New Section
          </button>
        </div>
      )}

      {activeTab === "pricing" && (
        <div style={{
          background: S.card,
          borderRadius: 12,
          border: `1px solid ${S.border}`,
          padding: 32,
        }}>
          <h2 style={{ fontSize: 20, fontWeight: 600, color: S.full, margin: 0, marginBottom: 24 }}>
            Pricing & Settings
          </h2>
          
          <div style={{ display: "flex", flexDirection: "column", gap: 20, maxWidth: 500 }}>
            <div>
              <label style={{ 
                display: "block", 
                fontSize: 14, 
                fontWeight: 600, 
                color: S.full, 
                marginBottom: 8 
              }}>
                Course Price *
              </label>
              <div style={{ position: "relative" }}>
                <span style={{
                  position: "absolute",
                  left: 16,
                  top: "50%",
                  transform: "translateY(-50%)",
                  fontSize: 15,
                  color: S.dim,
                  fontWeight: 600,
                }}>
                  $
                </span>
                <input 
                  type="number"
                  placeholder="0.00"
                  min="0"
                  step="0.01"
                  value={courseData.price}
                  onChange={(e) => updateCourseField("price", e.target.value)}
                  style={{
                    width: "100%",
                    padding: "12px 16px 12px 32px",
                    border: `1px solid ${S.border}`,
                    borderRadius: 8,
                    fontSize: 15,
                    fontFamily: "Inter,sans-serif",
                    outline: "none",
                  }}
                />
              </div>
              <p style={{ fontSize: 13, color: S.dim, margin: "8px 0 0" }}>
                Set to $0 for a free course
              </p>
            </div>

            <div style={{
            padding: 18,
            background: "#fff",
            borderRadius: 12,
            border: `1px solid ${S.border}`,
            }}>
            <label style={{ display: "flex", alignItems: "flex-start", gap: 12, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={courseData.certificateEnabled}
                onChange={(event) => updateCourseField("certificateEnabled", event.target.checked)}
                style={{ width: 18, height: 18, marginTop: 2, accentColor: S.accent }}
              />
              <span>
                <strong style={{ display: "block", color: S.full, fontSize: 14 }}>Award a completion certificate</strong>
                <span style={{ display: "block", marginTop: 5, color: S.dim, fontSize: 12, lineHeight: 1.55 }}>
                  Learners can download a verifiable certificate after completing every lesson and passing all required quizzes.
                </span>
              </span>
            </label>
            </div>
          </div>
        </div>
      )}

      {previewOpen && (
        <div
          role="presentation"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setPreviewOpen(false);
          }}
          style={{ position: "fixed", inset: 0, zIndex: 100, display: "grid", placeItems: "center", padding: 20, background: "rgba(15,23,42,.58)" }}
        >
          <section role="dialog" aria-modal="true" aria-labelledby="course-preview-title" style={{ width: "min(760px, 100%)", maxHeight: "90vh", overflowY: "auto", borderRadius: 16, background: "#fff", boxShadow: "0 24px 70px rgba(15,23,42,.3)" }}>
            <header style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "16px 20px", borderBottom: `1px solid ${S.border}` }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: S.dim }}>Learner preview · unsaved</span>
              <button type="button" onClick={() => setPreviewOpen(false)} aria-label="Close preview" style={{ width: 34, height: 34, border: 0, borderRadius: 8, background: "#F1F5F9", color: S.full, display: "grid", placeItems: "center", cursor: "pointer" }}>
                <X size={17} />
              </button>
            </header>
            {(thumbnailPreview || existingThumbnailUrl) && <img src={thumbnailPreview || existingThumbnailUrl} alt="" style={{ width: "100%", maxHeight: 300, objectFit: "cover" }} />}
            <div style={{ padding: "24px clamp(20px, 5vw, 40px)" }}>
              {categoryName && <span style={{ color: S.accent, fontSize: 12, fontWeight: 700 }}>{categoryName}</span>}
              <h2 id="course-preview-title" style={{ color: S.full, fontSize: 28, lineHeight: 1.2, margin: "8px 0" }}>{courseData.title || "Your course title"}</h2>
              <p style={{ color: S.dim, fontSize: 14, lineHeight: 1.65, whiteSpace: "pre-wrap" }}>{courseData.description || "Your course description will appear here."}</p>
              <p style={{ color: S.full, fontSize: 18, fontWeight: 700, margin: "18px 0" }}>
                {courseData.price && Number(courseData.price) > 0 ? `$${Number(courseData.price).toFixed(2)}` : "Free"}
              </p>
              <h3 style={{ color: S.full, fontSize: 17, margin: "24px 0 12px" }}>Course content</h3>
              {sections.length ? sections.map((section, index) => (
                <div key={section.id} style={{ borderTop: `1px solid ${S.border}`, padding: "14px 0" }}>
                  <strong style={{ color: S.full, fontSize: 14 }}>{section.title || `Section ${index + 1}`}</strong>
                  {section.lessons.map((lesson, lessonIndex) => (
                    <p key={lesson.id} style={{ color: S.dim, fontSize: 13, margin: "9px 0 0 12px" }}>
                      {lesson.title || `Lesson ${lessonIndex + 1}`} · {lesson.type === "video" ? "Video" : "Article"}
                    </p>
                  ))}
                </div>
              )) : <p style={{ color: S.dim, fontSize: 13 }}>Add sections and lessons to show the course curriculum.</p>}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

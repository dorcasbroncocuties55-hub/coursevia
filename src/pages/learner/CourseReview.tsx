import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, BookOpen, CheckCircle2, Loader2, Star } from "lucide-react";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type ReviewPageState = "loading" | "ready" | "denied" | "error";

export default function CourseReview() {
  const { courseId = "" } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [pageState, setPageState] = useState<ReviewPageState>("loading");
  const [courseTitle, setCourseTitle] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    const loadReview = async () => {
      if (!user?.id || !courseId) {
        setPageState("error");
        setErrorMessage("Sign in to review this course.");
        return;
      }

      setPageState("loading");
      try {
        const { data: course, error: courseError } = await supabase
          .from("courses")
          .select("id, title, creator_id")
          .eq("id", courseId)
          .maybeSingle();
        if (courseError) throw courseError;
        if (!course) throw new Error("This course could not be found.");

        const [accessResult, enrollmentResult, sectionResult, reviewResult] = await Promise.all([
          supabase
            .from("content_access")
            .select("id")
            .eq("user_id", user.id)
            .eq("content_id", courseId)
            .eq("content_type", "course")
            .maybeSingle(),
          supabase
            .from("course_enrollments" as any)
            .select("id")
            .eq("student_id", user.id)
            .eq("course_id", courseId)
            .in("status", ["active", "completed"])
            .maybeSingle(),
          supabase.from("course_sections").select("id").eq("course_id", courseId),
          supabase
            .from("course_reviews" as any)
            .select("rating, comment")
            .eq("course_id", courseId)
            .eq("student_id", user.id)
            .maybeSingle(),
        ]);
        if (accessResult.error) throw accessResult.error;
        if (enrollmentResult.error) throw enrollmentResult.error;
        if (sectionResult.error) throw sectionResult.error;
        if (reviewResult.error) throw reviewResult.error;

        const sectionIds = (sectionResult.data || []).map((section) => section.id);
        const lessonsResult = sectionIds.length
          ? await supabase.from("course_lessons").select("id").in("section_id", sectionIds)
          : { data: [], error: null };
        if (lessonsResult.error) throw lessonsResult.error;
        const lessonIds = (lessonsResult.data || []).map((lesson) => lesson.id);
        const progressResult = lessonIds.length
          ? await supabase
              .from("course_progress")
              .select("lesson_id, completed")
              .eq("user_id", user.id)
              .eq("course_id", courseId)
              .in("lesson_id", lessonIds)
          : { data: [], error: null };
        if (progressResult.error) throw progressResult.error;

        const completedIds = new Set(
          (progressResult.data || [])
            .filter((progress) => progress.completed && progress.lesson_id)
            .map((progress) => progress.lesson_id as string),
        );
        const { data: requiredQuizzes, error: requiredQuizError } = lessonIds.length
          ? await supabase
              .from("lesson_quizzes" as any)
              .select("id, passing_score")
              .in("lesson_id", lessonIds)
              .eq("is_required", true)
          : { data: [], error: null };
        if (requiredQuizError) throw requiredQuizError;
        const requiredQuizIds = (requiredQuizzes || []).map((quiz: any) => quiz.id);
        const { data: passedAttempts, error: attemptsError } = requiredQuizIds.length
          ? await supabase
              .from("lesson_quiz_attempts" as any)
              .select("quiz_id, score")
              .eq("user_id", user.id)
              .in("quiz_id", requiredQuizIds)
          : { data: [], error: null };
        if (attemptsError) throw attemptsError;
        const passedQuizIds = new Set(
          (passedAttempts || [])
            .filter((attempt: any) => requiredQuizzes?.some((quiz: any) =>
              quiz.id === attempt.quiz_id && Number(attempt.score) >= Number(quiz.passing_score),
            ))
            .map((attempt: any) => attempt.quiz_id),
        );
        const requiredQuizzesPassed = (requiredQuizzes || []).every((quiz: any) => passedQuizIds.has(quiz.id));
        const hasCourseAccess = Boolean(accessResult.data || enrollmentResult.data);
        if (course.creator_id === user.id) {
          if (active) setPageState("denied");
          return;
        }
        if (!hasCourseAccess || !lessonIds.length || completedIds.size < lessonIds.length || !requiredQuizzesPassed) {
          if (active) setPageState("denied");
          return;
        }

        if (active) {
          setCourseTitle(course.title);
          setRating(Number(reviewResult.data?.rating || 0));
          setComment(reviewResult.data?.comment || "");
          setPageState("ready");
        }
      } catch (error) {
        if (active) {
          setErrorMessage(error instanceof Error ? error.message : "Could not load the course review.");
          setPageState("error");
        }
      }
    };

    const returnLater = async () => {
      if (!user?.id || !courseId) return;
      try {
        const { error } = await supabase
          .from("course_review_reminders" as any)
          .upsert(
            {
              user_id: user.id,
              course_id: courseId,
              snoozed_until: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,course_id" },
          );
        if (error) throw error;
        navigate(`/learner/courses/${courseId}`, { replace: true });
      } catch (error) {
        console.error("Could not snooze course review reminder:", error);
        toast.error(error instanceof Error ? error.message : "Could not snooze the reminder.");
      }
    };

    void loadReview();
    return () => { active = false; };
  }, [courseId, user?.id]);

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user?.id || !courseId || rating < 1 || rating > 5) {
      toast.error("Choose a star rating before submitting.");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("course_reviews" as any)
        .upsert(
          {
            course_id: courseId,
            student_id: user.id,
            rating,
            comment: comment.trim() || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "course_id,student_id" },
        );
      if (error) throw error;

      toast.success("Your course review has been saved.");
      navigate(`/learner/courses/${courseId}`, { replace: true });
    } catch (error) {
      console.error("Could not save course review:", error);
      toast.error(error instanceof Error ? error.message : "Could not save your review.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <DashboardLayout role="learner">
      <main className="min-h-[calc(100vh-5rem)] bg-slate-50 px-4 py-10 sm:px-6">
        <div className="mx-auto max-w-2xl">
          {pageState === "loading" ? (
            <div className="flex min-h-80 items-center justify-center text-primary" role="status">
              <Loader2 className="animate-spin" size={30} />
            </div>
          ) : pageState === "error" || pageState === "denied" ? (
            <section className="rounded-3xl border border-slate-200 bg-white p-8 text-center shadow-sm sm:p-12">
              <BookOpen className="mx-auto text-slate-400" size={32} />
              <h1 className="mt-4 text-xl font-bold text-slate-900">
                {pageState === "denied" ? "Course completion required" : "Review unavailable"}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {pageState === "denied"
                  ? "Complete every lesson and pass all required quizzes before leaving a review."
                  : errorMessage}
              </p>
              <Link className="mt-6 inline-flex items-center gap-2 font-semibold text-primary" to={`/learner/courses/${courseId}`}>
                <ArrowLeft size={16} /> Return to course
              </Link>
            </section>
          ) : (
            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
              <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-teal-900 px-7 py-8 text-white sm:px-10">
                <button
                  type="button"
                  onClick={() => void returnLater()}
                  className="inline-flex items-center gap-2 text-sm font-medium text-white/70 hover:text-white"
                >
                  <ArrowLeft size={15} /> Back to course
                </button>
                <div className="mt-8 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-amber-300">
                  <Star size={23} fill="currentColor" />
                </div>
                <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-teal-200">Course completed</p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Rate your learning experience</h1>
                <p className="mt-2 line-clamp-2 text-sm text-white/70">{courseTitle}</p>
              </div>

              <form className="space-y-7 p-7 sm:p-10" onSubmit={(event) => void submitReview(event)}>
                <fieldset>
                  <legend className="text-sm font-semibold text-slate-900">How would you rate this course?</legend>
                  <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Course rating">
                    {[1, 2, 3, 4, 5].map((value) => (
                      <button
                        key={value}
                        type="button"
                        role="radio"
                        aria-checked={rating === value}
                        aria-label={`${value} star${value === 1 ? "" : "s"}`}
                        onClick={() => setRating(value)}
                        className={`grid h-12 w-12 place-items-center rounded-xl border transition ${
                          rating >= value
                            ? "border-amber-300 bg-amber-50 text-amber-500"
                            : "border-slate-200 bg-white text-slate-300 hover:border-amber-200 hover:text-amber-400"
                        }`}
                      >
                        <Star size={22} fill={rating >= value ? "currentColor" : "none"} />
                      </button>
                    ))}
                    <span className="self-center pl-2 text-sm font-medium text-slate-600">
                      {rating ? ["", "Poor", "Fair", "Good", "Very good", "Excellent"][rating] : "Select a rating"}
                    </span>
                  </div>
                </fieldset>

                <div>
                  <label htmlFor="course-review-comment" className="text-sm font-semibold text-slate-900">
                    Share more about your experience <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <textarea
                    id="course-review-comment"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    maxLength={2000}
                    rows={5}
                    placeholder="What did you enjoy? What could help future learners?"
                    className="mt-3 w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-4 focus:ring-primary/10"
                  />
                  <p className="mt-1 text-right text-xs text-slate-400">{comment.length}/2000</p>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void returnLater()}
                    disabled={saving}
                    className="inline-flex min-h-11 items-center justify-center rounded-xl px-5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Remind me in 7 days
                  </button>
                  <button
                    type="submit"
                    disabled={saving || rating < 1}
                    className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-6 text-sm font-semibold text-primary-foreground transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="animate-spin" size={16} /> : <CheckCircle2 size={16} />}
                    {saving ? "Saving review…" : "Submit review"}
                  </button>
                </div>
              </form>
            </section>
          )}
        </div>
      </main>
    </DashboardLayout>
  );
}

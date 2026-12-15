import { useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { ArrowLeft, ArrowRight, BookOpen, Check, ChevronDown, ChevronRight, Loader2, LockKeyhole, Play, Save, ShieldCheck, Star, X } from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { getVideoStreamUrl } from "@/lib/api/storageService";
import "./LearnerCoursePlayer.css";

type CourseData = {
  id: string;
  title: string;
  description: string | null;
  thumbnail_url: string | null;
  creator_id: string;
};

type LessonData = {
  id: string;
  title: string;
  description: string | null;
  video_url: string | null;
  duration_seconds: number | null;
  sort_order: number | null;
  is_preview: boolean | null;
  sectionId: string;
  sectionTitle: string;
};

type CourseSectionData = {
  id: string;
  title: string;
  sort_order: number | null;
  course_lessons: Array<{
    id: string;
    title: string;
    description: string | null;
    video_url: string | null;
    duration_seconds: number | null;
    sort_order: number | null;
    is_preview: boolean | null;
  }> | null;
};

type PlayerTab = "overview" | "resources" | "notes";
type PlayerLoadState = "loading" | "ready" | "denied" | "error";

async function getPlayableLessonUrl(source: string) {
  let storagePath = source;
  if (/^https?:\/\//i.test(source)) {
    const parsedUrl = new URL(source);
    const match = parsedUrl.pathname.match(/\/storage\/v1\/object\/(?:public|sign)\/course-videos\/(.+)$/);
    if (!match) return source;
    storagePath = decodeURIComponent(match[1]);
  }

  const result = await getVideoStreamUrl(storagePath, 60 * 60);
  if (result.error) throw result.error;
  if (!result.data?.url) throw new Error("No secure playback URL was returned.");
  return result.data.url;
}

const formatDuration = (value: number | null | undefined) => {
  const seconds = Number(value || 0);
  if (!seconds) return "";
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${minutes}:${String(remainder).padStart(2, "0")}`;
};

export default function LearnerCoursePlayer() {
  const { courseId = "" } = useParams();
  const [searchParams, setSearchParams] = useSearchParams();
  const { user } = useAuth();
  const [loadState, setLoadState] = useState<PlayerLoadState>("loading");
  const [errorMessage, setErrorMessage] = useState("");
  const [course, setCourse] = useState<CourseData | null>(null);
  const [instructorName, setInstructorName] = useState<string | null>(null);
  const [lessons, setLessons] = useState<LessonData[]>([]);
  const [completedLessonIds, setCompletedLessonIds] = useState<Set<string>>(new Set());
  const [activeTab, setActiveTab] = useState<PlayerTab>("overview");
  const [videoUrl, setVideoUrl] = useState("");
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoError, setVideoError] = useState("");
  const [note, setNote] = useState("");
  const [noteLoading, setNoteLoading] = useState(false);
  const [noteSaving, setNoteSaving] = useState(false);
  const [lessonCompleteSaving, setLessonCompleteSaving] = useState(false);
  const [openSections, setOpenSections] = useState<Set<string>>(new Set());
  const [reviewReminderOpen, setReviewReminderOpen] = useState(false);
  const [reviewReminderSaving, setReviewReminderSaving] = useState(false);

  const activeLessonId = searchParams.get("lesson");

  const maybePromptForReview = async (
    completed: Set<string>,
    lessonIds: string[],
    targetCourseId: string,
    learnerId: string,
    isCurrent: () => boolean = () => true,
  ) => {
    if (!lessonIds.length || !lessonIds.every((lessonId) => completed.has(lessonId))) return;
    try {
      const [{ data: review, error: reviewError }, { data: reminder, error: reminderError }] = await Promise.all([
        supabase
          .from("course_reviews" as any)
          .select("id")
          .eq("course_id", targetCourseId)
          .eq("student_id", learnerId)
          .maybeSingle(),
        supabase
          .from("course_review_reminders" as any)
          .select("snoozed_until")
          .eq("course_id", targetCourseId)
          .eq("user_id", learnerId)
          .maybeSingle(),
      ]);
      if (reviewError) throw reviewError;
      if (reminderError) throw reminderError;
      if (!isCurrent()) return;
      if (review) {
        setReviewReminderOpen(false);
        return;
      }
      const snoozedUntil = reminder?.snoozed_until ? new Date(reminder.snoozed_until).getTime() : 0;
      setReviewReminderOpen(!snoozedUntil || snoozedUntil <= Date.now());
    } catch (error) {
      console.error("Could not check course review reminder:", error);
      toast.error(error instanceof Error ? error.message : "Could not check your course review reminder.");
    }
  };

  useEffect(() => {
    let active = true;
    const loadCourse = async () => {
      if (!user?.id || !courseId) {
        setLoadState("error");
        setErrorMessage("Sign in to access your courses.");
        return;
      }

      setLoadState("loading");
      setErrorMessage("");
      setReviewReminderOpen(false);
      try {
        const [courseResult, accessResult, enrollmentResult] = await Promise.all([
          supabase
            .from("courses")
            .select("id, title, description, thumbnail_url, creator_id")
            .eq("id", courseId)
            .eq("status", "published")
            .maybeSingle(),
          supabase
            .from("content_access")
            .select("id")
            .eq("user_id", user.id)
            .eq("content_id", courseId)
            .eq("content_type", "course")
            .maybeSingle(),
          supabase
            .from("course_enrollments" as any)
            .select("id, status")
            .eq("student_id", user.id)
            .eq("course_id", courseId)
            .in("status", ["active", "completed"])
            .maybeSingle(),
        ]);
        if (courseResult.error) throw courseResult.error;
        if (accessResult.error) throw accessResult.error;
        if (enrollmentResult.error) throw enrollmentResult.error;
        if (!courseResult.data) throw new Error("This course is unavailable.");

        if (!accessResult.data && !enrollmentResult.data) {
          if (active) {
            setCourse(courseResult.data);
            setLoadState("denied");
          }
          return;
        }

        const [sectionsResult, progressResult, instructorResult] = await Promise.all([
          supabase
            .from("course_sections")
            .select("id, title, sort_order, course_lessons(id, title, description, video_url, duration_seconds, sort_order, is_preview)")
            .eq("course_id", courseId)
            .order("sort_order", { ascending: true }),
          supabase
            .from("course_progress")
            .select("lesson_id, completed")
            .eq("user_id", user.id)
            .eq("course_id", courseId),
          supabase
            .from("profiles")
            .select("full_name")
            .eq("user_id", courseResult.data.creator_id)
            .maybeSingle(),
        ]);
        if (sectionsResult.error) throw sectionsResult.error;
        if (progressResult.error) throw progressResult.error;
        if (instructorResult.error) throw instructorResult.error;

        const sections = (sectionsResult.data || []) as CourseSectionData[];
        const flattenedLessons = sections.flatMap((section) =>
          [...(section.course_lessons || [])]
            .sort((a, b) => (a.sort_order || 0) - (b.sort_order || 0))
            .map((lesson) => ({
              ...lesson,
              sectionId: section.id,
              sectionTitle: section.title,
            })),
        );
        const completed = new Set(
          (progressResult.data || [])
            .filter((progress) => progress.completed && progress.lesson_id)
            .map((progress) => progress.lesson_id as string),
        );

        if (active) {
          setCourse(courseResult.data);
          setInstructorName(instructorResult.data?.full_name || null);
          setLessons(flattenedLessons);
          setCompletedLessonIds(completed);
          setOpenSections(new Set(sections.map((section) => section.id)));
          setLoadState("ready");
          void maybePromptForReview(
            completed,
            flattenedLessons.map((lesson) => lesson.id),
            courseId,
            user.id,
            () => active,
          );
        }
      } catch (error) {
        console.error("Could not load course player:", error);
        if (active) {
          setErrorMessage(error instanceof Error ? error.message : "Could not load this course.");
          setLoadState("error");
        }
      }
    };

    void loadCourse();
    return () => { active = false; };
  }, [courseId, user?.id]);

  const currentLesson = useMemo(() => {
    if (!lessons.length) return null;
    return lessons.find((lesson) => lesson.id === activeLessonId) || lessons[0];
  }, [activeLessonId, lessons]);
  const currentIndex = currentLesson ? lessons.findIndex((lesson) => lesson.id === currentLesson.id) : -1;
  const previousLesson = currentIndex > 0 ? lessons[currentIndex - 1] : null;
  const nextLesson = currentIndex >= 0 && currentIndex < lessons.length - 1 ? lessons[currentIndex + 1] : null;
  const completedCount = lessons.filter((lesson) => completedLessonIds.has(lesson.id)).length;
  const courseProgress = lessons.length ? Math.round((completedCount / lessons.length) * 100) : 0;

  useEffect(() => {
    if (!currentLesson) return;
    if (activeLessonId !== currentLesson.id) {
      setSearchParams({ lesson: currentLesson.id }, { replace: true });
    }
    setVideoUrl("");
    setVideoError("");
    setNote("");
    setNoteLoading(true);
    if (!currentLesson.video_url) {
      setVideoLoading(false);
    } else {
      let active = true;
      setVideoLoading(true);
      const resolveVideo = async () => {
        try {
          const playableUrl = await getPlayableLessonUrl(currentLesson.video_url!);
          if (active) setVideoUrl(playableUrl);
        } catch (error) {
          console.error("Could not open lesson video:", error);
          if (active) setVideoError(error instanceof Error ? error.message : "Could not open this lesson video.");
        } finally {
          if (active) setVideoLoading(false);
        }
      };
      void resolveVideo();
      return () => { active = false; };
    }
    return undefined;
  }, [currentLesson, activeLessonId, setSearchParams]);

  useEffect(() => {
    let active = true;
    const loadNote = async () => {
      if (!user?.id || !courseId || !currentLesson) {
        setNoteLoading(false);
        return;
      }
      setNoteLoading(true);
      try {
        const { data, error } = await supabase
          .from("learner_course_notes")
          .select("note_text")
          .eq("user_id", user.id)
          .eq("lesson_id", currentLesson.id)
          .maybeSingle();
        if (error) throw error;
        if (active) setNote(data?.note_text || "");
      } catch (error) {
        console.error("Could not load lesson note:", error);
        if (active) toast.error(error instanceof Error ? error.message : "Could not load your note.");
      } finally {
        if (active) setNoteLoading(false);
      }
    };
    void loadNote();
    return () => { active = false; };
  }, [courseId, currentLesson, user?.id]);

  const selectLesson = (lessonId: string) => {
    setSearchParams({ lesson: lessonId });
    setActiveTab("overview");
  };

  const saveLessonNote = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user?.id || !course || !currentLesson) return;
    setNoteSaving(true);
    try {
      if (!note.trim()) {
        const { error } = await supabase
          .from("learner_course_notes")
          .delete()
          .eq("user_id", user.id)
          .eq("lesson_id", currentLesson.id);
        if (error) throw error;
      } else {
        const { error } = await supabase
          .from("learner_course_notes")
          .upsert(
            {
              user_id: user.id,
              course_id: course.id,
              lesson_id: currentLesson.id,
              note_text: note.trim(),
              updated_at: new Date().toISOString(),
            },
            { onConflict: "user_id,lesson_id" },
          );
        if (error) throw error;
      }
      toast.success("Lesson note saved.");
    } catch (error) {
      console.error("Could not save lesson note:", error);
      toast.error(error instanceof Error ? error.message : "Could not save your note.");
    } finally {
      setNoteSaving(false);
    }
  };

  const markLessonComplete = async () => {
    if (!user?.id || !course || !currentLesson || completedLessonIds.has(currentLesson.id)) return;
    setLessonCompleteSaving(true);
    try {
      const { data: existing, error: existingError } = await supabase
        .from("course_progress")
        .select("id")
        .eq("user_id", user.id)
        .eq("course_id", course.id)
        .eq("lesson_id", currentLesson.id)
        .maybeSingle();
      if (existingError) throw existingError;

      const result = existing
        ? await supabase.from("course_progress").update({ completed: true, updated_at: new Date().toISOString() }).eq("id", existing.id)
        : await supabase.from("course_progress").insert({
            user_id: user.id,
            course_id: course.id,
            lesson_id: currentLesson.id,
            completed: true,
          });
      if (result.error) throw result.error;

      const updated = new Set(completedLessonIds);
      updated.add(currentLesson.id);
      setCompletedLessonIds(updated);
      toast.success("Lesson marked complete.");
      if (lessons.every((lesson) => updated.has(lesson.id))) {
        void maybePromptForReview(updated, lessons.map((lesson) => lesson.id), course.id, user.id);
      }
    } catch (error) {
      console.error("Could not mark lesson complete:", error);
      toast.error(error instanceof Error ? error.message : "Could not update lesson progress.");
    } finally {
      setLessonCompleteSaving(false);
    }
  };

  const toggleSection = (sectionId: string) => {
    const updated = new Set(openSections);
    if (updated.has(sectionId)) updated.delete(sectionId);
    else updated.add(sectionId);
    setOpenSections(updated);
  };

  const snoozeCourseReview = async () => {
    if (!user?.id || !course) return;
    setReviewReminderSaving(true);
    try {
      const snoozedUntil = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
      const { error } = await supabase
        .from("course_review_reminders" as any)
        .upsert(
          {
            user_id: user.id,
            course_id: course.id,
            snoozed_until: snoozedUntil,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,course_id" },
        );
      if (error) throw error;
      setReviewReminderOpen(false);
    } catch (error) {
      console.error("Could not snooze course review reminder:", error);
      toast.error(error instanceof Error ? error.message : "Could not snooze the reminder.");
    } finally {
      setReviewReminderSaving(false);
    }
  };

  const groupedLessons = useMemo(() => {
    const groups = new Map<string, { title: string; lessons: LessonData[] }>();
    for (const lesson of lessons) {
      const group = groups.get(lesson.sectionId) || { title: lesson.sectionTitle, lessons: [] };
      group.lessons.push(lesson);
      groups.set(lesson.sectionId, group);
    }
    return [...groups.entries()].map(([id, value]) => ({ id, ...value }));
  }, [lessons]);

  const renderPlayerState = (title: string, message: string, denied = false) => (
    <div className="learner-course-player-state">
      {denied ? <LockKeyhole size={32} /> : <BookOpen size={32} />}
      <strong>{title}</strong>
      <span>{message}</span>
      <Link to="/dashboard/videos"><ArrowLeft size={15} /> Back to video courses</Link>
    </div>
  );

  return (
    <DashboardLayout role="learner">
      <main className="learner-course-player-page">
        <div className="learner-course-player-inner">
          {loadState === "loading" && renderPlayerState("Loading course", "Fetching your course and lesson data…")}
          {loadState === "error" && renderPlayerState("Course unavailable", errorMessage)}
          {loadState === "denied" && renderPlayerState("Course access required", "You need an active enrollment to view this course.", true)}

          {loadState === "ready" && course && (
            <>
              {reviewReminderOpen && (
                <div className="learner-course-review-backdrop" role="presentation">
                  <section
                    className="learner-course-review-card"
                    role="dialog"
                    aria-modal="true"
                    aria-labelledby="course-review-reminder-title"
                  >
                    <button
                      type="button"
                      className="learner-course-review-close"
                      onClick={() => void snoozeCourseReview()}
                      disabled={reviewReminderSaving}
                      aria-label="Remind me in seven days"
                    >
                      <X size={18} />
                    </button>
                    <div className="learner-course-review-icon"><Star size={23} fill="currentColor" /></div>
                    <p className="learner-course-review-eyebrow">Course completed</p>
                    <h2 id="course-review-reminder-title">How was {course.title}?</h2>
                    <p className="learner-course-review-copy">
                      Your feedback helps other learners choose what to study next.
                    </p>
                    <Link className="learner-course-review-primary" to={`/learner/courses/${course.id}/review`}>
                      Rate this course
                    </Link>
                    <button
                      type="button"
                      className="learner-course-review-secondary"
                      onClick={() => void snoozeCourseReview()}
                      disabled={reviewReminderSaving}
                    >
                      {reviewReminderSaving ? "Saving…" : "No thanks"}
                    </button>
                    <span className="learner-course-review-footnote">We’ll remind you in 7 days when you revisit this course.</span>
                  </section>
                </div>
              )}
              <header className="learner-course-player-header">
                <Link className="learner-course-player-back" to="/dashboard/videos"><ArrowLeft size={15} />{course.title}</Link>
                <div className="learner-course-player-title-row">
                  <div>
                    <h1>{currentLesson?.title || course.title}</h1>
                    <p>{currentLesson ? `Lesson ${currentIndex + 1} of ${lessons.length}${currentLesson.sectionTitle ? ` · ${currentLesson.sectionTitle}` : ""}` : "Course lessons"}</p>
                  </div>
                  {currentLesson && (
                    <button
                      type="button"
                      className="learner-course-player-complete"
                      onClick={() => void markLessonComplete()}
                      disabled={completedLessonIds.has(currentLesson.id) || lessonCompleteSaving}
                    >
                      {lessonCompleteSaving ? <Loader2 className="learner-course-player-spinner" size={16} /> : <Check size={16} />}
                      {completedLessonIds.has(currentLesson.id) ? "Completed" : "Mark as complete"}
                    </button>
                  )}
                </div>
              </header>

              {lessons.length === 0 ? (
                renderPlayerState("No lessons available", "This course does not have any published lessons yet.")
              ) : (
                <div className="learner-course-player-layout">
                  <div className="learner-course-player-main">
                    <section className="learner-video-frame">
                      {videoUrl ? (
                        <video key={currentLesson?.id} src={videoUrl} poster={course.thumbnail_url || undefined} controls playsInline preload="metadata">
                          Your browser does not support video playback.
                        </video>
                      ) : (
                        <div className="learner-video-message">
                          {currentLesson?.description && !currentLesson.video_url ? (
                            <article>
                              <BookOpen size={26} />
                              <strong>Lesson text</strong>
                              <p>{currentLesson.description}</p>
                            </article>
                          ) : (
                            <>
                              {videoLoading ? <Loader2 className="learner-course-player-spinner" size={28} /> : videoError ? <LockKeyhole size={26} /> : <Play size={26} />}
                              <strong>{videoLoading ? "Loading lesson video" : videoError ? "Video unavailable" : "No video for this lesson"}</strong>
                              {videoError && <span>{videoError}</span>}
                            </>
                          )}
                        </div>
                      )}
                    </section>

                    <section className="learner-lesson-details">
                      <nav className="learner-lesson-tabs" aria-label="Lesson information">
                        {(["overview", "resources", "notes"] as const).map((item) => (
                          <button key={item} type="button" className={activeTab === item ? "is-active" : ""} onClick={() => setActiveTab(item)}>
                            {item}
                          </button>
                        ))}
                      </nav>

                      {activeTab === "overview" && (
                        <div className="learner-lesson-panel">
                          <h2>About this lesson</h2>
                          <p>{currentLesson?.description || "No lesson description has been added."}</p>
                          {instructorName && <span className="learner-lesson-instructor">Course by {instructorName}</span>}
                        </div>
                      )}

                      {activeTab === "resources" && (
                        <div className="learner-lesson-panel">
                          <h2>Lesson resources</h2>
                          <p>No resources are attached to this lesson.</p>
                        </div>
                      )}

                      {activeTab === "notes" && (
                        <form className="learner-lesson-panel learner-lesson-notes" onSubmit={(event) => void saveLessonNote(event)}>
                          <label htmlFor="learner-lesson-note">Your notes for this lesson</label>
                          <textarea
                            id="learner-lesson-note"
                            value={note}
                            onChange={(event) => setNote(event.target.value)}
                            disabled={noteLoading}
                            placeholder="Write and save your own notes for this lesson."
                            rows={6}
                          />
                          <button type="submit" className="learner-course-player-complete" disabled={noteLoading || noteSaving}>
                            {noteSaving ? <Loader2 className="learner-course-player-spinner" size={15} /> : <Save size={15} />}
                            Save notes
                          </button>
                        </form>
                      )}

                      <div className="learner-course-player-pagination">
                        <button type="button" onClick={() => previousLesson && selectLesson(previousLesson.id)} disabled={!previousLesson}>
                          <ArrowLeft size={15} /> Previous lesson
                        </button>
                        <button type="button" onClick={() => nextLesson && selectLesson(nextLesson.id)} disabled={!nextLesson}>
                          Next lesson <ArrowRight size={15} />
                        </button>
                      </div>
                    </section>
                  </div>

                  <aside className="learner-course-outline">
                    <div className="learner-course-outline-heading">
                      <h2>Course content</h2>
                      <span>{completedCount} of {lessons.length} lessons completed</span>
                      <div className="learner-course-outline-progress" role="progressbar" aria-valuenow={courseProgress} aria-valuemin={0} aria-valuemax={100}>
                        <span style={{ width: `${courseProgress}%` }} />
                      </div>
                    </div>

                    {groupedLessons.map((group) => (
                      <section className="learner-course-outline-section" key={group.id}>
                        <button className="learner-course-section-toggle" type="button" onClick={() => toggleSection(group.id)}>
                          <span>{group.title}</span>
                          {openSections.has(group.id) ? <ChevronDown size={16} /> : <ChevronRight size={16} />}
                        </button>
                        {openSections.has(group.id) && (
                          <div className="learner-course-outline-lessons">
                            {group.lessons.map((lesson) => {
                              const selected = lesson.id === currentLesson?.id;
                              const complete = completedLessonIds.has(lesson.id);
                              return (
                                <button
                                  type="button"
                                  key={lesson.id}
                                  className={`learner-course-outline-lesson${selected ? " is-current" : ""}`}
                                  onClick={() => selectLesson(lesson.id)}
                                >
                                  <span className={`learner-course-lesson-status${complete ? " is-complete" : selected ? " is-current" : ""}`}>
                                    {complete ? <Check size={14} /> : selected ? currentIndex + 1 : <Play size={12} />}
                                  </span>
                                  <span className="learner-course-lesson-copy">
                                    <strong>{lesson.title}</strong>
                                    <small>{complete ? "Completed" : selected ? "In progress" : "Not started"}</small>
                                  </span>
                                  {formatDuration(lesson.duration_seconds) && <time>{formatDuration(lesson.duration_seconds)}</time>}
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </section>
                    ))}
                    <div className="learner-course-outline-footer">
                      <ShieldCheck size={15} /> Your lesson progress is saved to your account.
                    </div>
                  </aside>
                </div>
              )}
            </>
          )}
        </div>
      </main>
    </DashboardLayout>
  );
}

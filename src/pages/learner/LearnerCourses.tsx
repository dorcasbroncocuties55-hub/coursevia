import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowRight, BookOpen, Loader2, Play, Search } from "lucide-react";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import "./LearnerCourses.css";

type CourseRecord = {
  id: string;
  title: string;
  slug: string;
  description: string | null;
  short_description: string | null;
  thumbnail_url: string | null;
  creator_id: string;
  category_id: string | null;
  status: string | null;
};

type CourseCardData = CourseRecord & {
  instructorName: string | null;
  categoryName: string | null;
  lessonCount: number;
  completedLessons: number;
  progress: number;
  isCompleted: boolean;
};

type CourseTab = "my-courses" | "all-courses" | "completed";

const getReadableError = (error: unknown) =>
  error instanceof Error ? error.message : "Could not load courses. Please try again.";

export default function LearnerCourses() {
  const { user } = useAuth();
  const [courses, setCourses] = useState<CourseCardData[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [activeTab, setActiveTab] = useState<CourseTab>("my-courses");
  const [search, setSearch] = useState("");
  const [enrolledIds, setEnrolledIds] = useState<Set<string>>(new Set());
  const [showAllMyCourses, setShowAllMyCourses] = useState(false);

  const changeTab = (tab: CourseTab) => {
    setActiveTab(tab);
    setShowAllMyCourses(false);
    if (tab === "my-courses") setSearch("");
  };

  useEffect(() => {
    let active = true;
    const loadCourses = async () => {
      if (!user?.id) {
        setCourses([]);
        setLoading(false);
        return;
      }

      setLoading(true);
      setErrorMessage("");
      try {
        const [coursesResult, accessResult, enrollmentsResult, progressResult] = await Promise.all([
          supabase
            .from("courses")
            .select("id, title, slug, description, short_description, thumbnail_url, creator_id, category_id, status")
            .eq("status", "published")
            .order("created_at", { ascending: false }),
          supabase
            .from("content_access")
            .select("content_id")
            .eq("user_id", user.id)
            .eq("content_type", "course"),
          supabase
            .from("course_enrollments" as any)
            .select("course_id, status, progress_percentage, completed_lessons")
            .eq("student_id", user.id)
            .in("status", ["active", "completed"]),
          supabase
            .from("course_progress")
            .select("course_id, lesson_id, completed")
            .eq("user_id", user.id),
        ]);
        if (coursesResult.error) throw coursesResult.error;
        if (accessResult.error) throw accessResult.error;
        if (enrollmentsResult.error) throw enrollmentsResult.error;
        if (progressResult.error) throw progressResult.error;

        const enrollmentRows = (enrollmentsResult.data || []) as Array<{
          course_id: string;
          status: string | null;
          progress_percentage: number | null;
          completed_lessons: number | null;
        }>;
        const enrollmentByCourse = new Map(enrollmentRows.map((row) => [row.course_id, row]));
        const courseIds = new Set([
          ...(accessResult.data || []).map((row) => row.content_id),
          ...enrollmentRows
            .filter((row) => row.status === "active" || row.status === "completed")
            .map((row) => row.course_id),
        ]);
        const rows = (coursesResult.data || []) as CourseRecord[];
        const creatorIds = [...new Set(rows.map((course) => course.creator_id))];
        const categoryIds = [...new Set(rows.map((course) => course.category_id).filter((id): id is string => Boolean(id)))];
        const [{ data: creators, error: creatorsError }, { data: categories, error: categoriesError }, { data: sections, error: sectionsError }] =
          await Promise.all([
            creatorIds.length
              ? supabase.from("profiles").select("user_id, full_name").in("user_id", creatorIds)
              : Promise.resolve({ data: [], error: null }),
            categoryIds.length
              ? supabase.from("categories").select("id, name").in("id", categoryIds)
              : Promise.resolve({ data: [], error: null }),
            rows.length
              ? supabase.from("course_sections").select("id, course_id, course_lessons(id)").in("course_id", rows.map((course) => course.id))
              : Promise.resolve({ data: [], error: null }),
          ]);
        if (creatorsError) throw creatorsError;
        if (categoriesError) throw categoriesError;
        if (sectionsError) throw sectionsError;

        const creatorNameById = new Map((creators || []).map((creator) => [creator.user_id, creator.full_name]));
        const categoryNameById = new Map((categories || []).map((category) => [category.id, category.name]));
        const lessonCounts = new Map<string, number>();
        const courseByLessonId = new Map<string, string>();
        const lessonIds: string[] = [];
        for (const section of sections || []) {
          const lessons = (section as { course_lessons?: Array<{ id: string }> }).course_lessons || [];
          lessonCounts.set(section.course_id, (lessonCounts.get(section.course_id) || 0) + lessons.length);
          for (const lesson of lessons) {
            lessonIds.push(lesson.id);
            courseByLessonId.set(lesson.id, section.course_id);
          }
        }

        const progressByCourse = new Map<string, Set<string>>();
        for (const item of progressResult.data || []) {
          if (!item.completed || !item.lesson_id) continue;
          const complete = progressByCourse.get(item.course_id) || new Set<string>();
          complete.add(item.lesson_id);
          progressByCourse.set(item.course_id, complete);
        }

        const accessibleCourseIds = [...new Set([...courseIds].filter((id) => rows.some((course) => course.id === id)))];
        const accessibleLessonIds = lessonIds.filter((lessonId) => accessibleCourseIds.includes(courseByLessonId.get(lessonId) || ""));
        const { data: quizRows, error: quizError } = accessibleLessonIds.length
          ? await supabase
              .from("lesson_quizzes" as any)
              .select("id, lesson_id, is_required, passing_score")
              .in("lesson_id", accessibleLessonIds)
          : { data: [], error: null };
        if (quizError) throw quizError;
        const requiredQuizzes = (quizRows || []).filter((quiz: any) => quiz.is_required);
        const { data: quizAttempts, error: attemptsError } = requiredQuizzes.length
          ? await supabase
              .from("lesson_quiz_attempts" as any)
              .select("quiz_id, score")
              .eq("user_id", user.id)
              .in("quiz_id", requiredQuizzes.map((quiz: any) => quiz.id))
          : { data: [], error: null };
        if (attemptsError) throw attemptsError;
        const passedQuizIds = new Set(
          (quizAttempts || [])
            .filter((attempt: any) => requiredQuizzes.some((quiz: any) =>
              quiz.id === attempt.quiz_id && Number(attempt.score) >= Number(quiz.passing_score),
            ))
            .map((attempt: any) => attempt.quiz_id),
        );
        const requiredQuizzesByCourse = new Map<string, any[]>();
        for (const quiz of requiredQuizzes) {
          const courseId = courseByLessonId.get(quiz.lesson_id);
          if (courseId) {
            requiredQuizzesByCourse.set(courseId, [...(requiredQuizzesByCourse.get(courseId) || []), quiz]);
          }
        }

        const result = rows.map((course) => {
          const total = lessonCounts.get(course.id) || 0;
          const enrollment = enrollmentByCourse.get(course.id);
          const progressCount = progressByCourse.get(course.id)?.size || 0;
          const completed = Math.min(total, Math.max(progressCount, enrollment?.completed_lessons || 0));
          const calculatedProgress = total ? Math.round((completed / total) * 100) : 0;
          const courseQuizzes = requiredQuizzesByCourse.get(course.id) || [];
          const requiredQuizzesPassed = courseQuizzes.every((quiz) => passedQuizIds.has(quiz.id));
          const lessonsCompleted = total > 0 && (completed >= total || enrollment?.status === "completed");
          const isCompleted = lessonsCompleted && requiredQuizzesPassed;
          const progress = isCompleted
            ? 100
            : Math.min(99, Math.max(calculatedProgress, enrollment?.progress_percentage || 0));
          return {
            ...course,
            instructorName: creatorNameById.get(course.creator_id) || null,
            categoryName: course.category_id ? categoryNameById.get(course.category_id) || null : null,
            lessonCount: total,
            completedLessons: progress === 100 ? total : completed,
            progress: Math.min(100, progress),
            isCompleted,
          };
        });

        if (active) {
          setCourses(result);
          setEnrolledIds(courseIds);
        }
      } catch (error) {
        console.error("Could not load learner courses:", error);
        if (active) setErrorMessage(getReadableError(error));
      } finally {
        if (active) setLoading(false);
      }
    };

    void loadCourses();
    return () => { active = false; };
  }, [user?.id]);

  const myCourses = courses.filter((course) => enrolledIds.has(course.id));
  const completedCourses = myCourses.filter((course) => course.isCompleted);
  const inProgressCourses = myCourses.filter((course) => !course.isCompleted);
  const exploreCourses = courses.filter((course) => !enrolledIds.has(course.id));
  const visibleCourses = useMemo(() => {
    const source = activeTab === "my-courses"
      ? inProgressCourses
      : activeTab === "completed"
        ? completedCourses
        : courses;
    const normalized = search.trim().toLocaleLowerCase();
    if (!normalized) return source;
    return source.filter((course) => [
      course.title,
      course.description || "",
      course.short_description || "",
      course.instructorName || "",
      course.categoryName || "",
    ].some((value) => value.toLocaleLowerCase().includes(normalized)));
  }, [activeTab, completedCourses, courses, inProgressCourses, search]);
  const visibleExploreCourses = useMemo(() => {
    const normalized = search.trim().toLocaleLowerCase();
    if (!normalized) return exploreCourses;
    return exploreCourses.filter((course) => [
      course.title,
      course.description || "",
      course.short_description || "",
      course.instructorName || "",
      course.categoryName || "",
    ].some((value) => value.toLocaleLowerCase().includes(normalized)));
  }, [exploreCourses, search]);

  const nextCourse = inProgressCourses[0];

  return (
    <DashboardLayout role="learner">
      <main className="learner-courses-page">
        <div className="learner-courses-inner">
          <header className="learner-courses-header">
            <div>
              <h1>Video Courses</h1>
              <p>Build skills at your own pace with expert-led learning.</p>
            </div>
            <button type="button" className="learner-courses-primary-button" onClick={() => changeTab("all-courses")}>
              Browse all courses
            </button>
          </header>

          {!loading && nextCourse && activeTab === "my-courses" && (
            <section className="learner-courses-continue-banner">
              <div>
                <span className="learner-courses-eyebrow">Your learning</span>
                <h2>Keep your momentum going</h2>
                <p>You have {inProgressCourses.length} course{inProgressCourses.length === 1 ? "" : "s"} in progress. Pick up where you left off.</p>
              </div>
              <Link className="learner-courses-primary-button" to={`/learner/courses/${nextCourse.id}`}>
                Continue learning
              </Link>
            </section>
          )}

          <div className="learner-courses-controls">
            <nav className="learner-courses-tabs" aria-label="Course filters">
              <button className={activeTab === "my-courses" ? "is-active" : ""} onClick={() => changeTab("my-courses")}>
                My courses <span>{myCourses.length}</span>
              </button>
              <button className={activeTab === "all-courses" ? "is-active" : ""} onClick={() => changeTab("all-courses")}>
                All courses
              </button>
              <button className={activeTab === "completed" ? "is-active" : ""} onClick={() => changeTab("completed")}>
                Completed <span>{completedCourses.length}</span>
              </button>
            </nav>
            {activeTab !== "my-courses" && (
              <label className="learner-courses-search">
                <Search size={17} />
                <input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search courses" />
              </label>
            )}
          </div>

          {errorMessage ? (
            <div className="learner-courses-state learner-courses-error" role="alert">
              <strong>Courses couldn’t be loaded</strong>
              <span>{errorMessage}</span>
              <button type="button" onClick={() => window.location.reload()}>Reload page</button>
            </div>
          ) : loading ? (
            <div className="learner-courses-state"><Loader2 className="learner-courses-spinner" size={28} /> Loading courses…</div>
          ) : (
            <>
              {activeTab === "my-courses" && inProgressCourses.length > 0 && (
                <section className="learner-courses-section">
                  <div className="learner-courses-section-heading">
                    <h2>Continue learning</h2>
                    {visibleCourses.length > 3 && (
                      <button type="button" onClick={() => setShowAllMyCourses((showing) => !showing)}>
                        {showAllMyCourses ? "Show fewer" : `View all ${visibleCourses.length} courses`}
                        <ArrowRight size={15} />
                      </button>
                    )}
                  </div>
                  {visibleCourses.length > 0 ? (
                    <div className="learner-courses-grid">
                      {(showAllMyCourses ? visibleCourses : visibleCourses.slice(0, 3)).map((course) => (
                        <CourseCard key={course.id} course={course} enrolled />
                      ))}
                    </div>
                  ) : <p className="learner-courses-no-results">No courses match your search.</p>}
                </section>
              )}

              {activeTab === "my-courses" && inProgressCourses.length === 0 && myCourses.length === 0 && (
                <section className="learner-courses-state">
                  <BookOpen size={32} />
                  <strong>No courses in your library yet</strong>
                  <span>Courses you enroll in or purchase will appear here.</span>
                  <button type="button" className="learner-courses-primary-button" onClick={() => changeTab("all-courses")}>
                    Browse course library
                  </button>
                </section>
              )}

              {activeTab === "my-courses" && inProgressCourses.length === 0 && myCourses.length > 0 && (
                <section className="learner-courses-state">
                  <BookOpen size={32} />
                  <strong>You’re all caught up</strong>
                  <span>You’ve completed all your courses. Find something new to learn below.</span>
                  <button type="button" className="learner-courses-primary-button" onClick={() => changeTab("completed")}>
                    View completed courses
                  </button>
                </section>
              )}

              {activeTab === "my-courses" && (
                <section className="learner-courses-section">
                  <div className="learner-courses-section-heading">
                    <h2>Explore more</h2>
                    <button type="button" onClick={() => changeTab("all-courses")}>View course library <ArrowRight size={15} /></button>
                  </div>
                  {visibleExploreCourses.length > 0 ? (
                    <div className="learner-courses-grid learner-courses-grid-compact">
                      {visibleExploreCourses.slice(0, 3).map((course) => <CourseCard key={course.id} course={course} enrolled={false} />)}
                    </div>
                  ) : (
                    <p className="learner-courses-no-results">
                      {search ? "No other courses match your search." : "You already have access to every published course."}
                    </p>
                  )}
                </section>
              )}

              {activeTab !== "my-courses" && (
                <section className="learner-courses-section">
                  <div className="learner-courses-section-heading">
                    <h2>{activeTab === "completed" ? "Completed courses" : "Course library"}</h2>
                  </div>
                  {visibleCourses.length > 0 ? (
                    <div className="learner-courses-grid">
                      {visibleCourses.map((course) => <CourseCard key={course.id} course={course} enrolled={enrolledIds.has(course.id)} />)}
                    </div>
                  ) : (
                    <div className="learner-courses-state">
                      <BookOpen size={32} />
                      <strong>{search ? "No courses found" : activeTab === "completed" ? "No completed courses yet" : "No published courses available"}</strong>
                      <span>{search ? "Try another search." : activeTab === "completed" ? "Complete every lesson in a course to see it here." : "Published courses will appear here when available."}</span>
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </div>
      </main>
    </DashboardLayout>
  );
}

function CourseCard({ course, enrolled }: { course: CourseCardData; enrolled: boolean }) {
  const destination = enrolled ? `/learner/courses/${course.id}` : `/courses/${course.slug}`;
  const summary = course.short_description || course.description;

  return (
    <article className={`learner-course-card${enrolled ? "" : " is-compact"}`}>
      <Link to={destination} className="learner-course-card-main">
        <div className={`learner-course-cover${course.thumbnail_url ? "" : " is-placeholder"}`}>
          {course.thumbnail_url ? (
            <img src={course.thumbnail_url} alt="" loading="lazy" />
          ) : (
            <div className="learner-course-cover-empty"><BookOpen size={30} /></div>
          )}
          <div className="learner-course-cover-copy">
            {course.categoryName && <span>{course.categoryName}</span>}
            <strong>{course.title}</strong>
          </div>
        </div>
        <div className="learner-course-card-content">
          {!enrolled && course.categoryName && <span className="learner-course-category">{course.categoryName}</span>}
          <h3>{course.title}</h3>
          {enrolled ? (
            <>
              {course.instructorName && <p className="learner-course-instructor">with {course.instructorName}</p>}
              <div className="learner-course-progress-meta">
                <span>{course.completedLessons} of {course.lessonCount} lessons</span>
                <strong>{course.progress}%</strong>
              </div>
              <div className="learner-course-progress-bar" role="progressbar" aria-valuenow={course.progress} aria-valuemin={0} aria-valuemax={100}>
                <span style={{ width: `${course.progress}%` }} />
              </div>
            </>
          ) : (
            <>
              {course.instructorName && <p className="learner-course-instructor">with {course.instructorName}</p>}
              {summary && <p className="learner-course-summary">{summary}</p>}
            </>
          )}
        </div>
      </Link>
      {enrolled ? (
        <Link className="learner-course-action" to={destination}>
          <Play size={15} /> {course.isCompleted ? "Review course" : course.progress === 0 ? "Start course" : "Continue course"}
        </Link>
      ) : (
        <Link className="learner-course-explore" to={destination}>Explore course <ArrowRight size={15} /></Link>
      )}
    </article>
  );
}

import { useMemo } from "react";
import { Link } from "react-router-dom";
import {
  ArrowUpRight,
  Award,
  BookOpen,
  CalendarDays,
  CalendarPlus,
  CheckCircle2,
  Clock3,
  GraduationCap,
  LoaderCircle,
  MessageSquareText,
  Search,
  Video,
} from "lucide-react";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useAsync } from "@/lib/portalEngine";
import "./LearnerDashboard.css";

interface DashboardBooking {
  id: string;
  scheduled_at: string;
  duration_minutes: number;
  meeting_url: string | null;
  coach_id: string;
  coach_services: { title: string } | null;
}

interface CoachProfile {
  id: string;
  user_id: string;
}

interface PersonProfile {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
}

interface CourseEnrollment {
  id: string;
  course_id: string;
  status: string | null;
  enrolled_at: string;
  courses: { title: string } | null;
}

interface CertificateRecord {
  id: string;
  created_at: string;
  courses: { title: string } | null;
}

interface LearnerSession extends DashboardBooking {
  coach_name: string | null;
  coach_avatar: string | null;
}

interface ActivityItem {
  id: string;
  title: string;
  detail: string;
  occurredAt: string;
  kind: "session" | "enrollment" | "certificate";
}

interface LearnerDashboardData {
  coursesInProgress: number;
  hoursLearned: number;
  certificatesEarned: number;
  upcomingSessions: LearnerSession[];
  recentActivity: ActivityItem[];
  warnings: string[];
}

async function getDashboardRows<T>(
  table: string,
  accessToken: string | undefined,
  params: Record<string, string>,
): Promise<T[]> {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const publishableKey = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!supabaseUrl || !publishableKey || !accessToken) {
    throw new Error("Your session or Supabase configuration is missing.");
  }

  const url = new URL(`/rest/v1/${table}`, supabaseUrl);
  Object.entries(params).forEach(([key, value]) => url.searchParams.set(key, value));

  const rows: T[] = [];
  const pageSize = 1000;
  for (let offset = 0; ; offset += pageSize) {
    const response = await fetch(url, {
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${accessToken}`,
        Range: `${offset}-${offset + pageSize - 1}`,
      },
    });

    if (!response.ok) {
      const body = await response.text();
      console.error(`Learner dashboard ${table} request failed`, {
        status: response.status,
        statusText: response.statusText,
        body,
      });
      throw new Error(`${table} request failed (${response.status}): ${body || response.statusText}`);
    }

    const page = await response.json() as T[];
    rows.push(...page);
    if (page.length < pageSize) return rows;
  }
}

async function getCoachProfiles(
  coachIds: string[],
  accessToken: string | undefined,
): Promise<Map<string, PersonProfile>> {
  const uniqueCoachIds = [...new Set(coachIds.filter(Boolean))];
  if (uniqueCoachIds.length === 0) return new Map();

  const coachProfiles = await getDashboardRows<CoachProfile>("coach_profiles", accessToken, {
    select: "id,user_id",
    id: `in.(${uniqueCoachIds.join(",")})`,
  });
  const userIds = [...new Set(coachProfiles.map((coach) => coach.user_id).filter(Boolean))];
  if (userIds.length === 0) return new Map();

  const profiles = await getDashboardRows<PersonProfile>("profiles", accessToken, {
    select: "user_id,full_name,avatar_url",
    user_id: `in.(${userIds.join(",")})`,
  });
  const peopleByUserId = new Map(profiles.map((profile) => [profile.user_id, profile]));

  return new Map(
    coachProfiles.flatMap((coach) => {
      const person = peopleByUserId.get(coach.user_id);
      return person ? [[coach.id, person] as const] : [];
    }),
  );
}

async function loadLearnerDashboard(
  userId: string | undefined,
  accessToken: string | undefined,
): Promise<LearnerDashboardData> {
  if (!userId) {
    throw new Error("Sign in to load your learner dashboard.");
  }

  const now = new Date().toISOString();
  const warnings: string[] = [];
  const loadRows = <T,>(label: string, request: Promise<T[]>): Promise<T[]> =>
    request.catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Request failed.";
      console.error(`Could not load learner dashboard ${label}:`, error);
      warnings.push(`${label}: ${message}`);
      return [];
    });

  const [
    accessibleEnrollments,
    courseAccess,
    currentCourseProgress,
    learningTime,
    certificates,
    upcomingBookings,
    completedBookings,
    recentEnrollments,
    recentCertificates,
  ] = await Promise.all([
    loadRows("active course enrollments", getDashboardRows<{ id: string; course_id: string }>("course_enrollments", accessToken, {
      select: "id,course_id",
      student_id: `eq.${userId}`,
      status: "in.(active,completed)",
    })),
    loadRows("course access", getDashboardRows<{ content_id: string }>("content_access", accessToken, {
      select: "content_id",
      user_id: `eq.${userId}`,
      content_type: "eq.course",
    })),
    loadRows("course progress", getDashboardRows<{ course_id: string; lesson_id: string | null }>("course_progress", accessToken, {
      select: "course_id,lesson_id",
      user_id: `eq.${userId}`,
      completed: "eq.true",
    })),
    loadRows("learning time", getDashboardRows<{ time_spent_minutes: number | null }>("lesson_progress", accessToken, {
      select: "time_spent_minutes",
      student_id: `eq.${userId}`,
    })),
    loadRows("certificates", getDashboardRows<{ id: string }>("certificates", accessToken, {
      select: "id",
      student_id: `eq.${userId}`,
    })),
    loadRows("upcoming sessions", getDashboardRows<DashboardBooking>("bookings", accessToken, {
      select: "id,scheduled_at,duration_minutes,meeting_url,coach_id,coach_services(title)",
      learner_id: `eq.${userId}`,
      scheduled_at: `gte.${now}`,
      status: "eq.confirmed",
      order: "scheduled_at.asc",
      limit: "3",
    })),
    loadRows("completed sessions", getDashboardRows<DashboardBooking>("bookings", accessToken, {
      select: "id,scheduled_at,duration_minutes,meeting_url,coach_id,coach_services(title)",
      learner_id: `eq.${userId}`,
      scheduled_at: `lt.${now}`,
      status: "eq.completed",
      order: "scheduled_at.desc",
      limit: "5",
    })),
    loadRows("recent course enrollments", getDashboardRows<CourseEnrollment>("course_enrollments", accessToken, {
      select: "id,course_id,status,enrolled_at,courses(title)",
      student_id: `eq.${userId}`,
      status: "in.(active,completed)",
      order: "enrolled_at.desc",
      limit: "5",
    })),
    loadRows("recent certificates", getDashboardRows<CertificateRecord>("certificates", accessToken, {
      select: "id,created_at,courses(title)",
      student_id: `eq.${userId}`,
      order: "created_at.desc",
      limit: "5",
    })),
  ]);

  const accessibleCourseIds = [...new Set([
    ...accessibleEnrollments.map((enrollment) => enrollment.course_id),
    ...courseAccess.map((access) => access.content_id),
  ])];
  const courseRows = accessibleCourseIds.length
    ? await loadRows("accessible course details", getDashboardRows<{ id: string; status: string | null }>("courses", accessToken, {
        select: "id,status",
        id: `in.(${accessibleCourseIds.join(",")})`,
        status: "eq.published",
      }))
    : [];
  const publishedCourseIds = courseRows.map((course) => course.id);
  const sectionRows = publishedCourseIds.length
    ? await loadRows("accessible course lessons", getDashboardRows<{
        course_id: string;
        course_lessons: Array<{ id: string }> | null;
      }>("course_sections", accessToken, {
        select: "course_id,course_lessons(id)",
        course_id: `in.(${publishedCourseIds.join(",")})`,
      }))
    : [];
  const lessonToCourse = new Map<string, string>();
  const lessonCountByCourse = new Map<string, number>();
  for (const section of sectionRows) {
    for (const lesson of section.course_lessons || []) {
      lessonToCourse.set(lesson.id, section.course_id);
      lessonCountByCourse.set(section.course_id, (lessonCountByCourse.get(section.course_id) || 0) + 1);
    }
  }
  const progressByCourse = new Map<string, Set<string>>();
  for (const progress of currentCourseProgress) {
    if (!progress.lesson_id || !lessonToCourse.has(progress.lesson_id)) continue;
    const completed = progressByCourse.get(progress.course_id) || new Set<string>();
    completed.add(progress.lesson_id);
    progressByCourse.set(progress.course_id, completed);
  }

  const accessibleLessonIds = [...lessonToCourse.keys()];
  const requiredQuizzes = accessibleLessonIds.length
    ? await loadRows<{ id: string; lesson_id: string; passing_score: number }>(
        "required lesson quizzes",
        getDashboardRows("lesson_quizzes", accessToken, {
          select: "id,lesson_id,passing_score",
          lesson_id: `in.(${accessibleLessonIds.join(",")})`,
          is_required: "eq.true",
        }),
      )
    : [];
  const attempts = requiredQuizzes.length
    ? await loadRows<{ quiz_id: string; score: number }>(
        "required quiz results",
        getDashboardRows("lesson_quiz_attempts", accessToken, {
          select: "quiz_id,score",
          user_id: `eq.${userId}`,
          quiz_id: `in.(${requiredQuizzes.map((quiz) => quiz.id).join(",")})`,
        }),
      )
    : [];
  const passedQuizIds = new Set(
    attempts
      .filter((attempt) => requiredQuizzes.some((quiz) =>
        quiz.id === attempt.quiz_id && Number(attempt.score) >= Number(quiz.passing_score),
      ))
      .map((attempt) => attempt.quiz_id),
  );
  const requiredQuizzesByCourse = new Map<string, typeof requiredQuizzes>();
  for (const quiz of requiredQuizzes) {
    const courseId = lessonToCourse.get(quiz.lesson_id);
    if (courseId) {
      requiredQuizzesByCourse.set(courseId, [...(requiredQuizzesByCourse.get(courseId) || []), quiz]);
    }
  }
  const completedCourseIds = new Set(publishedCourseIds.filter((courseId) => {
    const totalLessons = lessonCountByCourse.get(courseId) || 0;
    const completedLessons = progressByCourse.get(courseId)?.size || 0;
    const allRequiredQuizzesPassed = (requiredQuizzesByCourse.get(courseId) || [])
      .every((quiz) => passedQuizIds.has(quiz.id));
    const markedCompleted = accessibleEnrollments.some((enrollment) =>
      enrollment.course_id === courseId && enrollment.status === "completed",
    );
    return totalLessons > 0 && (markedCompleted || completedLessons >= totalLessons) && allRequiredQuizzesPassed;
  }));

  const coachIds = [
    ...upcomingBookings.map((booking) => booking.coach_id),
    ...completedBookings.map((booking) => booking.coach_id),
  ];
  let coachesById = new Map<string, PersonProfile>();
  try {
    coachesById = await getCoachProfiles(coachIds, accessToken);
  } catch (error) {
    const message = error instanceof Error ? error.message : "Request failed.";
    console.error("Could not load learner dashboard coach details:", error);
    warnings.push(`Coach details: ${message}`);
  }

  const upcomingSessions = upcomingBookings.map((booking) => {
    const coach = coachesById.get(booking.coach_id);
    return {
      ...booking,
      coach_name: coach?.full_name ?? null,
      coach_avatar: coach?.avatar_url ?? null,
    };
  });

  const recentActivity: ActivityItem[] = [
    ...completedBookings.map((booking) => {
      const coachName = coachesById.get(booking.coach_id)?.full_name;
      const serviceTitle = booking.coach_services?.title;
      return {
        id: `session-${booking.id}`,
        title: coachName ? `Completed session with ${coachName}` : "Completed coaching session",
        detail: serviceTitle ? `Session: ${serviceTitle}` : "Coaching session completed",
        occurredAt: booking.scheduled_at,
        kind: "session" as const,
      };
    }),
    ...recentEnrollments.map((enrollment) => ({
      id: `enrollment-${enrollment.id}`,
      title: enrollment.courses?.title
        ? `Enrolled in ${enrollment.courses.title}`
        : "Course enrollment recorded",
      detail: enrollment.status === "completed" ? "Course completed" : "Enrollment recorded",
      occurredAt: enrollment.enrolled_at,
      kind: "enrollment" as const,
    })),
    ...recentCertificates.map((certificate) => ({
      id: `certificate-${certificate.id}`,
      title: "Certificate earned",
      detail: certificate.courses?.title ?? "Course details unavailable",
      occurredAt: certificate.created_at,
      kind: "certificate" as const,
    })),
  ]
    .sort((a, b) => new Date(b.occurredAt).getTime() - new Date(a.occurredAt).getTime())
    .slice(0, 4);

  const totalMinutesLearned = learningTime.reduce(
    (total, record) => total + Math.max(0, Number(record.time_spent_minutes) || 0),
    0,
  );

  return {
    coursesInProgress: publishedCourseIds.filter((courseId) => !completedCourseIds.has(courseId)).length,
    hoursLearned: totalMinutesLearned / 60,
    certificatesEarned: certificates.length,
    upcomingSessions,
    recentActivity,
    warnings,
  };
}

function formatRelativeTime(value: string) {
  const elapsedSeconds = Math.round((new Date(value).getTime() - Date.now()) / 1000);
  const units: Array<[Intl.RelativeTimeFormatUnit, number]> = [
    ["year", 31_536_000],
    ["month", 2_592_000],
    ["week", 604_800],
    ["day", 86_400],
    ["hour", 3_600],
    ["minute", 60],
  ];
  const formatter = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
  const unit = units.find(([, seconds]) => Math.abs(elapsedSeconds) >= seconds);
  if (!unit) return "just now";
  return formatter.format(Math.round(elapsedSeconds / unit[1]), unit[0]);
}

function formatSessionDate(value: string) {
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "short",
    day: "numeric",
  }).format(new Date(value));
}

function formatSessionTime(value: string) {
  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

export default function LearnerDashboard() {
  const { user, session, profile } = useAuth();
  const accessToken = session?.access_token;
  const {
    data,
    loading,
    error,
    refetch,
  } = useAsync(
    () => loadLearnerDashboard(user?.id, accessToken),
    [user?.id, accessToken],
  );

  const firstName = useMemo(() => {
    const fullName = profile?.full_name?.trim() ||
      (typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "");
    return fullName.split(/\s+/)[0] || "";
  }, [profile?.full_name, user?.user_metadata?.full_name]);

  const nextSession = data?.upcomingSessions[0];
  const sessionMessage = nextSession
    ? `Your next coaching session is ${formatRelativeTime(nextSession.scheduled_at)}.`
    : "Pick up where you left off and keep building your skills.";

  return (
    <DashboardLayout role="learner">
      <div className="learner-dashboard">
        <div className="learner-dashboard__content">
          {error && (
            <div className="learner-dashboard__error" role="alert">
              <span>We couldn’t load your dashboard data: {error}</span>
              <button type="button" onClick={refetch}>Retry</button>
            </div>
          )}
          {data && data.warnings.length > 0 && (
            <div className="learner-dashboard__warning" role="status">
              <div>
                <strong>Some dashboard information could not be loaded.</strong>
                <ul>
                  {data.warnings.map((warning) => <li key={warning}>{warning}</li>)}
                </ul>
              </div>
              <button type="button" onClick={refetch}>Retry</button>
            </div>
          )}

          {!error && (
            <>
              <section data-tour="learner-welcome" className="learner-dashboard__welcome" aria-label="Welcome">
                <div>
                  <h1>Welcome back{firstName ? `, ${firstName}` : ""}! <span aria-hidden="true">👋</span></h1>
                  <p>{sessionMessage}</p>
                </div>
                <div className="learner-dashboard__welcome-art" aria-hidden="true">
                  <span className="learner-dashboard__welcome-orbit"><GraduationCap size={34} /></span>
                  <span className="learner-dashboard__welcome-spark">✦</span>
                </div>
              </section>

              <section data-tour="learner-quick-actions" className="learner-dashboard__quick-actions" aria-labelledby="quick-actions-title">
                <h2 id="quick-actions-title">Quick Actions</h2>
                <div className="learner-dashboard__quick-grid">
                  <Link className="learner-dashboard__quick-card" to="/dashboard/bookings">
                    <span className="learner-dashboard__quick-icon"><CalendarPlus size={21} /></span>
                    <span className="learner-dashboard__quick-copy">
                      <strong>Book a Session</strong>
                      <span>Schedule a 1-on-1 session</span>
                    </span>
                    <span className="learner-dashboard__quick-button">Schedule</span>
                  </Link>
                  <Link className="learner-dashboard__quick-card" to="/learner/courses">
                    <span className="learner-dashboard__quick-icon"><Search size={22} /></span>
                    <span className="learner-dashboard__quick-copy">
                      <strong>Browse Courses</strong>
                      <span>Explore video courses</span>
                    </span>
                    <span className="learner-dashboard__quick-button">Explore</span>
                  </Link>
                  <Link className="learner-dashboard__quick-card" to="/dashboard/messages">
                    <span className="learner-dashboard__quick-icon"><MessageSquareText size={21} /></span>
                    <span className="learner-dashboard__quick-copy">
                      <strong>View Messages</strong>
                      <span>Connect with your coaches</span>
                    </span>
                    <span className="learner-dashboard__quick-button">Open Chat</span>
                  </Link>
                </div>
              </section>

              {loading ? (
                <div className="learner-dashboard__loading" role="status" aria-label="Loading dashboard">
                  <LoaderCircle className="animate-spin" size={30} />
                </div>
              ) : data ? (
                <div className="learner-dashboard__overview">
                  <div className="learner-dashboard__primary-column">
                    <section data-tour="learner-stats" className="learner-dashboard__stats" aria-label="Learning statistics">
                      <StatCard
                        icon={<BookOpen size={22} />}
                        value={data.coursesInProgress}
                        label="Courses In Progress"
                        tone="teal"
                      />
                      <StatCard
                        icon={<Clock3 size={22} />}
                        value={`${new Intl.NumberFormat("en", { maximumFractionDigits: 1 }).format(data.hoursLearned)}h`}
                        label="Hours Learned"
                        tone="green"
                      />
                      <StatCard
                        icon={<Award size={22} />}
                        value={data.certificatesEarned}
                        label="Certificates Earned"
                        tone="purple"
                      />
                    </section>

                    <section data-tour="learner-recent-activity" className="learner-dashboard__panel learner-dashboard__activity" aria-labelledby="recent-activity-title">
                      <div className="learner-dashboard__panel-heading">
                        <h2 id="recent-activity-title">Recent Activity</h2>
                        <Link to="/learner/courses">View All <ArrowUpRight size={14} /></Link>
                      </div>
                      {data.recentActivity.length > 0 ? (
                        <ul className="learner-dashboard__activity-list">
                          {data.recentActivity.map((item) => (
                            <li key={item.id}>
                              <span className={`learner-dashboard__activity-icon learner-dashboard__activity-icon--${item.kind}`}>
                                {item.kind === "session" && <CheckCircle2 size={20} />}
                                {item.kind === "enrollment" && <BookOpen size={20} />}
                                {item.kind === "certificate" && <Award size={20} />}
                              </span>
                              <span className="learner-dashboard__activity-copy">
                                <strong>{item.title}</strong>
                                <span>{item.detail}</span>
                              </span>
                              <time dateTime={item.occurredAt}>{formatRelativeTime(item.occurredAt)}</time>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="learner-dashboard__empty">Your recent learning activity will appear here.</p>
                      )}
                    </section>
                  </div>

                  <section data-tour="learner-upcoming-sessions" className="learner-dashboard__panel learner-dashboard__sessions" aria-labelledby="upcoming-sessions-title">
                    <div className="learner-dashboard__panel-heading">
                      <h2 id="upcoming-sessions-title">Upcoming Sessions</h2>
                      <Link to="/dashboard/bookings">My Calendar</Link>
                    </div>
                    {data.upcomingSessions.length > 0 ? (
                      <ul className="learner-dashboard__session-list">
                        {data.upcomingSessions.map((booking) => (
                          <li className="learner-dashboard__session-card" key={booking.id}>
                            <div className="learner-dashboard__coach">
                              {booking.coach_avatar ? (
                                <img src={booking.coach_avatar} alt="" />
                              ) : (
                                <span aria-hidden="true">
                                  {booking.coach_name?.trim().charAt(0).toUpperCase() || <Video size={16} />}
                                </span>
                              )}
                              <span>
                                <strong>{booking.coach_name || "Coach details unavailable"}</strong>
                                <small>{booking.coach_services?.title || "Session details unavailable"}</small>
                              </span>
                            </div>
                            <div className="learner-dashboard__session-time">
                              <CalendarDays size={16} />
                              <span><strong>{formatSessionDate(booking.scheduled_at)}</strong> at {formatSessionTime(booking.scheduled_at)} ({booking.duration_minutes} min)</span>
                            </div>
                            {booking.meeting_url && (
                              <a
                                className="learner-dashboard__join-button"
                                href={booking.meeting_url}
                                target="_blank"
                                rel="noreferrer"
                              >
                                Join Video Call
                              </a>
                            )}
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <div className="learner-dashboard__sessions-empty">
                        <CalendarDays size={23} />
                        <p>No upcoming sessions</p>
                        <Link to="/dashboard/bookings">Book a session</Link>
                      </div>
                    )}
                  </section>
                </div>
              ) : null}
            </>
          )}
        </div>
      </div>
    </DashboardLayout>
  );
}

function StatCard({
  icon,
  value,
  label,
  tone,
}: {
  icon: React.ReactNode;
  value: string | number;
  label: string;
  tone: "teal" | "green" | "purple";
}) {
  return (
    <article className={`learner-dashboard__stat learner-dashboard__stat--${tone}`}>
      <span className="learner-dashboard__stat-icon">{icon}</span>
      <span className="learner-dashboard__stat-copy">
        <strong>{value}</strong>
        <span>{label}</span>
      </span>
    </article>
  );
}

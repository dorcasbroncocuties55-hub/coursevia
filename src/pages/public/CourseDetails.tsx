import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import { useNavigate, useParams, Link } from "react-router-dom";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { Button } from "@/components/ui/button";
import { BookOpen, Clock, ChevronDown, ChevronRight, Lock, Star, Users, CheckCircle2, Play, ShieldCheck } from "lucide-react";
import PaymentModal from "@/components/PaymentModal";
import { enrollInFreeCourse } from "@/lib/paymentGateway";
import { toast } from "sonner";

const CourseDetails = () => {
  const navigate = useNavigate();
  const { slug } = useParams();
  const { user } = useAuth();
  const [course, setCourse] = useState<any>(null);
  const [episodes, setEpisodes] = useState<any[]>([]);
  const [creator, setCreator] = useState<any>(null);
  const [categoryName, setCategoryName] = useState("");
  const [hasAccess, setHasAccess] = useState(false);
  const [showPayment, setShowPayment] = useState(false);
  const [freeEnrollmentLoading, setFreeEnrollmentLoading] = useState(false);
  const [courseLoading, setCourseLoading] = useState(true);
  const [courseLoadError, setCourseLoadError] = useState("");
  const [openCurriculum, setOpenCurriculum] = useState(true);

  useEffect(() => {
    let active = true;
    const fetchUnified = async () => {
      if (!slug) return false;
      const { data: contentItem, error: contentError } = await supabase.from("content_items" as any).select("*").eq("slug", slug).eq("content_type", "course").eq("is_published", true).maybeSingle();
      if (contentError) throw contentError;
      if (!contentItem) return false;
      if (!active) return true;
      setCourse(contentItem);
      setCategoryName(contentItem.category || "");
      const [episodesRes, creatorRes] = await Promise.all([
        supabase.from("content_episodes" as any).select("*").eq("content_id", contentItem.id).order("episode_number", { ascending: true }),
        supabase.from("profiles").select("full_name, avatar_url, profile_slug, profession, bio").eq("user_id", contentItem.owner_id).maybeSingle(),
      ]);
      if (episodesRes.error) throw episodesRes.error;
      if (creatorRes.error) throw creatorRes.error;
      if (!active) return true;
      setEpisodes((episodesRes.data as any[]) || []);
      setCreator(creatorRes.data);
      if (user) {
        const { data: purchase, error: purchaseError } = await supabase.from("content_purchases" as any).select("id").eq("user_id", user.id).eq("content_id", contentItem.id).maybeSingle();
        if (purchaseError) throw purchaseError;
        if (!active) return true;
        setHasAccess(!!purchase);
      } else setHasAccess(false);
      return true;
    };

    const fetchFallback = async () => {
      if (!slug) return false;
      const { data: courseData, error: courseError } = await supabase.from("courses").select("*").eq("slug", slug).eq("status", "published").maybeSingle();
      if (courseError) throw courseError;
      if (!courseData) return false;
      if (!active) return true;
      setCourse(courseData);
      const [creatorRes, sectionsRes, categoryRes] = await Promise.all([
        supabase.from("profiles").select("full_name, avatar_url, profile_slug, profession, bio").eq("user_id", courseData.creator_id).maybeSingle(),
        supabase.from("course_sections").select("*, course_lessons(*)").eq("course_id", courseData.id).order("sort_order"),
        courseData.category_id
          ? supabase.from("categories").select("name").eq("id", courseData.category_id).maybeSingle()
          : Promise.resolve({ data: null, error: null }),
      ]);
      if (creatorRes.error) throw creatorRes.error;
      if (sectionsRes.error) throw sectionsRes.error;
      if (categoryRes.error) throw categoryRes.error;
      if (!active) return;
      setCreator(creatorRes.data);
      setCategoryName(categoryRes.data?.name || courseData.category || "");
      const flat = (sectionsRes.data || [])
        .flatMap((section: any) => [...(section.course_lessons || [])]
          .sort((a: any, b: any) => Number(a.sort_order || 0) - Number(b.sort_order || 0)))
        .map((lesson: any, index: number) => ({
          id: lesson.id,
          title: lesson.title,
          description: lesson.description,
          video_url: lesson.video_url,
          episode_number: index + 1,
          duration_seconds: lesson.duration_seconds || 0,
        }));
      setEpisodes(flat);
      if (user) {
        const { data: access, error: accessError } = await supabase.from("content_access").select("id").eq("user_id", user.id).eq("content_id", courseData.id).eq("content_type", "course").maybeSingle();
        if (accessError) throw accessError;
        if (!active) return;
        setHasAccess(!!access);
      } else setHasAccess(false);
      return true;
    };

    setCourse(null);
    setEpisodes([]);
    setCreator(null);
    setHasAccess(false);
    setCourseLoading(true);
    setCourseLoadError("");
    (async () => {
      try {
        const ok = await fetchUnified();
        const found = ok || await fetchFallback();
        if (active && !found) setCourseLoadError("This course could not be found.");
      } catch (error) {
        if (active) setCourseLoadError(error instanceof Error ? error.message : "Could not load this course.");
      } finally {
        if (active) setCourseLoading(false);
      }
    })();
    return () => { active = false; };
  }, [slug, user]);

  const totalDuration = useMemo(() => episodes.reduce((a, e) => a + Number(e.duration_seconds || 0), 0), [episodes]);
  const hours = Math.floor(totalDuration / 3600);
  const mins = Math.floor((totalDuration % 3600) / 60);

  const enrollForFree = async () => {
    if (!user) {
      navigate("/login");
      return;
    }
    setFreeEnrollmentLoading(true);
    try {
      const result = await enrollInFreeCourse(course.id);
      setHasAccess(true);
      toast.success("You are enrolled in this course.");
      navigate(`/learner/courses/${result.courseId}`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not enroll in this course.");
    } finally {
      setFreeEnrollmentLoading(false);
    }
  };

  if (courseLoading) return (
    <div className="min-h-screen bg-background flex items-center justify-center">
      <div className="animate-spin h-8 w-8 border-4 border-primary border-t-transparent rounded-full" />
    </div>
  );
  if (courseLoadError) return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-4 text-center">
      <p role="alert" className="text-muted-foreground">{courseLoadError}</p>
      <Link to="/courses" className="text-primary underline">Browse courses</Link>
    </div>
  );
  if (!course) return (
    <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 px-4 text-center">
      <p role="alert" className="text-muted-foreground">{courseLoadError || "This course could not be found."}</p>
      <Link to="/courses" className="text-primary underline">Browse courses</Link>
    </div>
  );

  const price = Number(course.price || 0);
  const ratingValue = Number(course.rating ?? course.average_rating ?? 0);
  const rating = ratingValue > 0 ? ratingValue.toFixed(1) : null;
  const learningOutcomes = Array.isArray(course.learning_outcomes)
    ? course.learning_outcomes.filter((item: unknown): item is string => typeof item === "string" && item.trim().length > 0)
    : [];

  return (
    <div className="min-h-screen bg-[#f7f9fa]">
      <Navbar />

      {/* Hero - dark Udemy-style */}
      <div className="bg-[#1c1d1f] text-white">
        <div className="container-wide py-10">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 mb-3">
              {(categoryName || course.category) && (
                <span className="text-xs font-medium text-amber-400 bg-amber-400/10 px-2.5 py-1 rounded-full">{categoryName || course.category}</span>
              )}
              <span className="text-xs text-gray-400">Course</span>
            </div>
            <h1 className="text-3xl font-bold text-white mb-3 leading-tight">{course.title}</h1>
            <p className="text-gray-300 text-base mb-4 leading-relaxed">{course.short_description || course.description}</p>

            <div className="flex flex-wrap items-center gap-4 text-sm mb-4">
              {rating && (
                <div className="flex items-center gap-1">
                  <span className="font-bold text-amber-400">{rating}</span>
                  <div className="flex">
                    {[1,2,3,4,5].map(i => (
                      <Star key={i} size={13} className={i <= Math.round(ratingValue) ? "fill-amber-400 text-amber-400" : "text-gray-600"} />
                    ))}
                  </div>
                  <span className="text-gray-400">({course.total_reviews || 0} reviews)</span>
                </div>
              )}
              <span className="flex items-center gap-1 text-gray-400"><Users size={13} /> {course.total_students || 0} enrolled</span>
            </div>

            {creator && (
              <p className="text-sm text-gray-400">
                Created by{" "}
                {creator.profile_slug
                  ? <Link to={`/profile/${creator.profile_slug}`} className="text-purple-400 hover:underline">{creator.full_name}</Link>
                  : <span className="text-gray-300">{creator.full_name}</span>
                }
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="container-wide py-8">
        <div className="grid lg:grid-cols-[1fr_380px] gap-8">

          {/* Left */}
          <div className="space-y-6">

            {/* What you'll learn */}
            {learningOutcomes.length > 0 && <div className="bg-white rounded-xl border border-gray-200 p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-4">What you'll learn</h2>
              <div className="grid sm:grid-cols-2 gap-2">
                {learningOutcomes.slice(0, 8).map((item: string, i: number) => (
                  <div key={i} className="flex items-start gap-2 text-sm text-gray-700">
                    <CheckCircle2 size={15} className="text-gray-900 shrink-0 mt-0.5" />
                    {item}
                  </div>
                ))}
              </div>
            </div>}

            {/* Course content */}
            <div className="bg-white rounded-xl border border-gray-200 overflow-hidden">
              <button onClick={() => setOpenCurriculum(v => !v)}
                className="w-full flex items-center justify-between p-5 hover:bg-gray-50 transition-colors">
                <div>
                  <h2 className="text-xl font-bold text-gray-900 text-left">Course content</h2>
                  <p className="text-sm text-gray-500 mt-0.5">{episodes.length} lessons · {hours > 0 ? `${hours}h ` : ""}{mins}m total</p>
                </div>
                {openCurriculum ? <ChevronDown size={18} className="text-gray-500" /> : <ChevronRight size={18} className="text-gray-500" />}
              </button>

              {openCurriculum && (
                <div className="border-t border-gray-200 divide-y divide-gray-100">
                  {episodes.map((lesson: any) => (
                    <div key={lesson.id} className="flex items-center justify-between px-5 py-3 hover:bg-gray-50">
                      <div className="flex items-center gap-3">
                        {hasAccess
                          ? <Play size={14} className="text-purple-600 shrink-0" />
                          : <Lock size={14} className="text-gray-400 shrink-0" />
                        }
                        <span className="text-sm text-gray-800">
                          {lesson.episode_number}. {lesson.title}
                        </span>
                      </div>
                      {lesson.duration_seconds > 0 && (
                        <span className="text-xs text-gray-400 shrink-0 ml-4">
                          {Math.floor(lesson.duration_seconds / 60)}:{String(lesson.duration_seconds % 60).padStart(2, "0")}
                        </span>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Instructor */}
            {creator && (
              <div className="bg-white rounded-xl border border-gray-200 p-6">
                <h2 className="text-xl font-bold text-gray-900 mb-4">Instructor</h2>
                <div className="flex items-start gap-4">
                  <div className="w-16 h-16 rounded-full overflow-hidden bg-gray-100 shrink-0">
                    {creator.avatar_url
                      ? <img src={creator.avatar_url} alt={creator.full_name} className="w-full h-full object-cover" />
                      : <div className="w-full h-full flex items-center justify-center text-xl font-bold text-gray-400">{creator.full_name?.[0]}</div>
                    }
                  </div>
                  <div>
                    {creator.profile_slug
                      ? <Link to={`/profile/${creator.profile_slug}`} className="font-bold text-purple-700 hover:underline text-lg">{creator.full_name}</Link>
                      : <p className="font-bold text-gray-900 text-lg">{creator.full_name}</p>
                    }
                    <p className="text-sm text-gray-500">{creator.profession || "Instructor"}</p>
                    {creator.bio && <p className="text-sm text-gray-600 mt-2 leading-relaxed">{creator.bio}</p>}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Right - sticky card */}
          <div className="lg:sticky lg:top-24 h-fit">
            <div className="bg-white rounded-xl border border-gray-200 shadow-lg overflow-hidden">
              {course.thumbnail_url && (
                <div className="relative aspect-video overflow-hidden">
                  <img src={course.thumbnail_url} alt={course.title} className="w-full h-full object-cover" />
                  <div className="absolute inset-0 bg-black/30 flex items-center justify-center">
                    <div className="bg-white rounded-full p-3 shadow-lg">
                      <Play size={24} className="text-gray-900 ml-0.5" />
                    </div>
                  </div>
                </div>
              )}
              <div className="p-6 space-y-4">
                <div className="flex items-baseline gap-3">
                  <span className="text-3xl font-bold text-gray-900">
                    {price === 0 ? <span className="text-emerald-600">Free</span> : `$${price.toFixed(2)}`}
                  </span>
                  {course.original_price > price && (
                    <span className="text-lg text-gray-400 line-through">${Number(course.original_price).toFixed(2)}</span>
                  )}
                </div>

                {!hasAccess ? (
                  <Button
                    className="w-full h-12 text-base font-semibold bg-purple-700 hover:bg-purple-800 text-white"
                    disabled={freeEnrollmentLoading}
                    onClick={() => price === 0 ? void enrollForFree() : setShowPayment(true)}
                  >
                    {freeEnrollmentLoading ? "Enrolling…" : price === 0 ? "Enroll for Free" : "Buy Now"}
                  </Button>
                ) : (
                  <Button className="w-full h-12 text-base font-semibold" variant="outline">
                    <CheckCircle2 size={16} className="mr-2 text-emerald-500" /> Enrolled
                  </Button>
                )}

                <div className="border-t border-gray-100 pt-4 space-y-2">
                  <p className="text-sm font-semibold text-gray-900">This course includes:</p>
                  {[
                    { icon: BookOpen, text: `${episodes.length} lessons` },
                    { icon: Clock, text: `${hours > 0 ? `${hours}h ` : ""}${mins}m of content` },
                    ...(price > 0 ? [{ icon: ShieldCheck, text: "Secure payment" }] : []),
                  ].map(({ icon: Icon, text }) => (
                    <div key={text} className="flex items-center gap-2 text-sm text-gray-600">
                      <Icon size={14} className="text-gray-400 shrink-0" />
                      {text}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {showPayment && (
        <PaymentModal contentType="course" contentId={course.id} contentTitle={course.title}
          amount={price} onClose={() => setShowPayment(false)} onSuccess={() => setShowPayment(false)} />
      )}

      <Footer />
    </div>
  );
};

export default CourseDetails;

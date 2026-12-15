import Navbar from "@/components/landing/Navbar";
import Footer from "@/components/landing/Footer";
import ProfileAvatar from "@/components/shared/ProfileAvatar";
import { useEffect, useMemo, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Link } from "react-router-dom";
import { Search, Star, Video, Users, TrendingUp, BadgeCheck, ArrowRight, Sparkles, Play, ChevronLeft, ChevronRight } from "lucide-react";

const creatorChips = ["All", "Business", "Education", "Technology", "Health", "Lifestyle", "Finance", "Creative"];
const CREATORS_PER_PAGE = 12;

const getPageNumbers = (pageCount: number, currentPage: number): Array<number | "ellipsis"> => {
  const pages = Array.from({ length: pageCount }, (_, index) => index + 1)
    .filter((page) => page === 1 || page === pageCount || Math.abs(page - currentPage) <= 1);
  return pages.flatMap((page, index) => {
    const previous = pages[index - 1];
    return previous && page - previous > 1 ? ["ellipsis", page] : [page];
  });
};

const getCreatorSkills = (skills: unknown): string[] => {
  if (Array.isArray(skills)) return skills.map((skill) => String(skill).trim()).filter(Boolean);
  if (typeof skills === "string") return skills.split(",").map((skill) => skill.trim()).filter(Boolean);
  return [];
};

const Creators = () => {
  const [creators, setCreators] = useState<any[]>([]);
  const [query, setQuery] = useState("");
  const [topic, setTopic] = useState("All");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [currentPage, setCurrentPage] = useState(1);

  useEffect(() => {
    setLoading(true);
    setLoadError("");
    supabase
      .from("profiles")
      .select("*")
      .or("role.eq.creator,provider_type.eq.creator,account_type.eq.creator")
      .eq("onboarding_completed", true)
      .order("created_at", { ascending: false })
      .then(({ data, error }) => {
        if (error) setLoadError(error.message);
        setCreators(data || []);
        setLoading(false);
      });
  }, []);

  const filtered = useMemo(() => {
    const normalize = (value: unknown) =>
      String(value || "")
        .toLowerCase()
        .trim()
        .replace(/[_-]+/g, " ")
        .replace(/[^a-z0-9\s&]+/g, " ")
        .replace(/\s+/g, " ");

    const searchTerms = normalize(query).split(" ").filter(Boolean);

    return creators.filter((creator) => {
      const skills = Array.isArray(creator.skills)
        ? creator.skills.join(" ")
        : typeof creator.skills === "string"
          ? creator.skills
          : "";

      const haystack = normalize([
        creator.full_name,
        creator.profile_slug,
        creator.profession,
        creator.specialization,
        creator.headline,
        creator.bio,
        creator.country,
        creator.city,
        skills,
      ].filter(Boolean).join(" "));

      const matchesQuery = searchTerms.every((term) => haystack.includes(term));
      const topicAliases: Record<string, string[]> = {
    Business: ["business", "entrepreneur", "career", "marketing"],
    Education: ["education", "learning", "teaching", "academic"],
    Technology: ["technology", "software", "tech", "coding", "data", "ai", "machine learning"],
    Health: ["health", "wellness", "fitness", "medical", "mindfulness", "nutrition"],
    Lifestyle: ["lifestyle", "motivation", "self development", "spirituality", "productivity", "personal growth"],
    Finance: ["finance", "financial", "investment", "money", "trading", "accounting"],
    Creative: ["creative", "design", "photography", "music", "art", "video", "content"],
  };

  const matchesTopic = topic === "All" || (topicAliases[topic] || [topic]).some((alias) => haystack.includes(normalize(alias)));

      return matchesQuery && matchesTopic;
    });
  }, [creators, query, topic]);
  const pageCount = Math.ceil(filtered.length / CREATORS_PER_PAGE);
  const paginatedCreators = filtered.slice((currentPage - 1) * CREATORS_PER_PAGE, currentPage * CREATORS_PER_PAGE);

  useEffect(() => {
    setCurrentPage(1);
  }, [query, topic]);

  const ratedCreators = creators.filter((creator) =>
    creator.rating != null && Number.isFinite(Number(creator.rating)) && Number(creator.rating) > 0,
  );
  const stats = {
    creators: creators.length,
    verified: creators.filter(c => c.is_verified).length,
    avgRating: ratedCreators.length
      ? (ratedCreators.reduce((sum, creator) => sum + Number(creator.rating), 0) / ratedCreators.length).toFixed(1)
      : null,
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 via-white to-slate-50">
      <Navbar />

      {/* Hero Section */}
      <section className="relative overflow-hidden border-b border-slate-200 bg-gradient-to-br from-primary/10 via-white to-primary/5 px-4 py-16 lg:py-24">
        {/* Decorative elements */}
        <div className="absolute inset-0 bg-grid-slate-100 [mask-image:linear-gradient(0deg,white,rgba(255,255,255,0.6))] -z-10" />
        <div className="absolute right-0 top-0 h-96 w-96 bg-primary/20 rounded-full blur-3xl opacity-20 -z-10" />
        <div className="absolute left-0 bottom-0 h-96 w-96 bg-primary/30 rounded-full blur-3xl opacity-20 -z-10" />

        <div className="container-wide relative">
          <div className="mx-auto max-w-4xl text-center">
            {/* Badge */}
            <div className="mb-6 inline-flex items-center gap-2 rounded-full bg-white border border-primary/20 px-4 py-2 shadow-sm">
              <Sparkles size={16} className="text-primary" />
              <span className="text-sm font-semibold text-slate-700">Premium Creator Marketplace</span>
            </div>

            {/* Heading */}
            <h1 className="text-5xl font-bold tracking-tight text-slate-950 sm:text-6xl lg:text-7xl">
              Learn from the{" "}
              <span className="bg-gradient-to-r from-primary to-primary/70 bg-clip-text text-transparent">
                best creators
              </span>
            </h1>
            <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-slate-600">
              Discover talented creators sharing their expertise through courses, videos, and premium content. 
              Find your next mentor and level up your skills.
            </p>

            {/* Stats */}
            <div className="mt-10 flex flex-wrap items-center justify-center gap-8 text-sm">
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-primary/10">
                  <Users size={18} className="text-primary" />
                </div>
                <div className="text-left">
                  <div className="font-bold text-slate-900">{stats.creators}+</div>
                  <div className="text-slate-500">Creators</div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <div className="flex h-10 w-10 items-center justify-center rounded-full bg-emerald-100">
                  <BadgeCheck size={18} className="text-emerald-600" />
                </div>
                <div className="text-left">
                  <div className="font-bold text-slate-900">{stats.verified}</div>
                  <div className="text-slate-500">Verified</div>
                </div>
              </div>
              {stats.avgRating && (
                <div className="flex items-center gap-2">
                  <div className="flex h-10 w-10 items-center justify-center rounded-full bg-amber-100">
                    <Star size={18} className="text-amber-600 fill-amber-600" />
                  </div>
                  <div className="text-left">
                    <div className="font-bold text-slate-900">{stats.avgRating}</div>
                    <div className="text-slate-500">Avg Rating</div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Search & Filter Section */}
      <section className="sticky top-16 z-20 border-b border-slate-200 bg-white/80 backdrop-blur-lg px-4 py-6 shadow-sm">
        <div className="container-wide">
          <div className="mx-auto max-w-4xl">
            {/* Search Bar */}
            <div className="relative">
              <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search creators by name, niche, or expertise..."
                className="w-full rounded-2xl border border-slate-200 bg-white pl-12 pr-4 py-4 text-sm shadow-sm outline-none transition focus:border-primary focus:ring-4 focus:ring-primary/10"
              />
            </div>

            {/* Filter Chips */}
            <div className="mt-4 flex flex-wrap gap-2">
              {creatorChips.map((chip) => (
                <button
                  key={chip}
                  onClick={() => setTopic(chip)}
                  className={`rounded-full px-5 py-2 text-sm font-medium transition-all ${
                    topic === chip
                      ? "bg-gradient-to-r from-primary to-primary/80 text-white shadow-md shadow-primary/20"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {chip}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Creators Grid */}
      <section className="container-wide py-12 lg:py-16">
        <div className="mb-8 flex items-center justify-between">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">
              {topic === "All" ? "All Creators" : `${topic} Creators`}
            </h2>
            <p className="mt-1 text-sm text-slate-500">{filtered.length} creator{filtered.length !== 1 ? 's' : ''} found</p>
          </div>
        </div>

        {loadError ? (
          <div className="rounded-3xl border-2 border-dashed border-red-200 bg-red-50 py-12 text-center">
            <h3 className="text-lg font-semibold text-red-900">Unable to load creators</h3>
            <p className="mt-2 text-sm text-red-700">{loadError}</p>
          </div>
        ) : loading ? (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {[...Array(8)].map((_, i) => (
              <div key={i} className="animate-pulse rounded-3xl border border-slate-200 bg-white p-6">
                <div className="flex items-center gap-3">
                  <div className="h-16 w-16 rounded-full bg-slate-200" />
                  <div className="flex-1 space-y-2">
                    <div className="h-4 bg-slate-200 rounded w-3/4" />
                    <div className="h-3 bg-slate-200 rounded w-1/2" />
                  </div>
                </div>
                <div className="mt-4 space-y-2">
                  <div className="h-3 bg-slate-200 rounded" />
                  <div className="h-3 bg-slate-200 rounded w-5/6" />
                </div>
              </div>
            ))}
          </div>
        ) : filtered.length === 0 ? (
          <div className="rounded-3xl border-2 border-dashed border-slate-200 bg-slate-50 py-20 text-center">
            <Video size={48} className="mx-auto mb-4 text-slate-300" />
            <h3 className="text-lg font-semibold text-slate-900">No creators found</h3>
            <p className="mt-2 text-sm text-slate-500">Try adjusting your search or filters</p>
          </div>
        ) : (
          <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {paginatedCreators.map((creator, index) => (
              <Link
                key={creator.user_id}
                to={`/profile/${creator.profile_slug || creator.user_id}`}
                className="group relative flex min-h-[300px] flex-col overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-sm transition duration-300 hover:-translate-y-1 hover:border-primary/30 hover:shadow-xl hover:shadow-slate-900/10 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20"
                style={{ animationDelay: `${index * 50}ms` }}
              >
                <div className="relative h-24 bg-gradient-to-br from-slate-950 via-slate-800 to-primary/80">
                  <div className="absolute inset-0 opacity-30" style={{ backgroundImage: "radial-gradient(circle at 85% 20%, white 0, transparent 35%)" }} />
                  {creator.is_verified && (
                    <span className="absolute right-4 top-4 inline-flex items-center gap-1.5 rounded-full border border-white/20 bg-black/20 px-2.5 py-1 text-[11px] font-semibold text-white backdrop-blur">
                      <BadgeCheck size={13} /> Verified
                    </span>
                  )}
                  <div className="absolute -bottom-9 left-5 rounded-2xl bg-white p-1 shadow-md">
                    <ProfileAvatar
                      src={creator.avatar_url}
                      name={creator.full_name}
                      className="h-[68px] w-[68px] rounded-xl"
                    />
                  </div>
                </div>
                <div className="flex flex-1 flex-col px-5 pb-5 pt-12">
                  <div className="min-w-0">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="truncate text-lg font-bold tracking-tight text-slate-950 transition group-hover:text-primary">
                          {creator.full_name || "Creator"}
                        </h3>
                        {(creator.profession || creator.headline) && (
                          <p className="mt-1 truncate text-sm font-medium text-slate-500">
                            {creator.profession || creator.headline}
                          </p>
                        )}
                      </div>
                      {creator.rating != null && Number.isFinite(Number(creator.rating)) && Number(creator.rating) > 0 && (
                        <span className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-amber-50 px-2 py-1 text-xs font-bold text-amber-700">
                          <Star size={13} className="fill-amber-400 text-amber-400" />
                          {Number(creator.rating).toFixed(1)}
                        </span>
                      )}
                    </div>
                  </div>
                  {creator.bio && (
                    <p className="mt-3 line-clamp-3 flex-1 text-sm leading-6 text-slate-600">
                      {creator.bio}
                    </p>
                  )}
                  <div className="mt-4 flex flex-wrap gap-2">
                    {(creator.specialization ? [creator.specialization] : getCreatorSkills(creator.skills).slice(0, 2)).map((item) => (
                      <span key={item} className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                        {item}
                      </span>
                    ))}
                    {(creator.city || creator.country) && (
                      <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-600">
                        {[creator.city, creator.country].filter(Boolean).join(", ")}
                      </span>
                    )}
                  </div>
                  <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                    {creator.review_count != null && Number.isFinite(Number(creator.review_count)) && (
                      <span className="text-xs font-medium text-slate-500">
                        {Number(creator.review_count)} review{Number(creator.review_count) === 1 ? "" : "s"}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-primary transition group-hover:gap-2">
                      View profile <ArrowRight size={15} />
                    </span>
                  </div>
                </div>
              </Link>
            ))}
          </div>
        )}
        {!loading && !loadError && pageCount > 1 && (
          <nav aria-label="Creator pages" className="mt-10 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.max(1, page - 1))}
              disabled={currentPage === 1}
              aria-label="Previous page"
              className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ChevronLeft size={16} /> <span className="hidden sm:inline">Previous</span>
            </button>
            {getPageNumbers(pageCount, currentPage).map((page, index) => page === "ellipsis" ? (
              <span key={`ellipsis-${index}`} aria-hidden="true" className="px-1 text-slate-400">…</span>
            ) : (
              <button
                type="button"
                key={page}
                onClick={() => setCurrentPage(page)}
                aria-label={`Page ${page}`}
                aria-current={currentPage === page ? "page" : undefined}
                className={`h-10 min-w-10 rounded-lg border px-3 text-sm font-semibold transition ${
                  currentPage === page
                    ? "border-primary bg-primary text-white"
                    : "border-slate-200 bg-white text-slate-700 hover:border-primary hover:text-primary"
                }`}
              >
                {page}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCurrentPage((page) => Math.min(pageCount, page + 1))}
              disabled={currentPage === pageCount}
              aria-label="Next page"
              className="inline-flex h-10 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 transition hover:border-primary hover:text-primary disabled:cursor-not-allowed disabled:opacity-40"
            >
              <span className="hidden sm:inline">Next</span> <ChevronRight size={16} />
            </button>
          </nav>
        )}
      </section>

      {/* CTA Section */}
      <section className="border-t border-slate-200 bg-gradient-to-br from-primary to-primary/80 px-4 py-16 lg:py-20">
        <div className="container-wide text-center">
          <TrendingUp size={48} className="mx-auto mb-6 text-white/80" />
          <h2 className="text-3xl font-bold text-white sm:text-4xl">
            Ready to share your expertise?
          </h2>
          <p className="mx-auto mt-4 max-w-2xl text-lg text-white/90">
            Join our community of creators and start earning by teaching what you love. 
            Build your audience and make an impact.
          </p>
          <Link
            to="/signup"
            className="mt-8 inline-flex items-center gap-2 rounded-full bg-white px-8 py-4 font-semibold text-primary shadow-xl transition hover:scale-105 hover:shadow-2xl"
          >
            Become a Creator <ArrowRight size={18} />
          </Link>
        </div>
      </section>

      <Footer />
    </div>
  );
};

export default Creators;

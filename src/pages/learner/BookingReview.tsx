import { useEffect, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { ArrowLeft, CalendarDays, CheckCircle2, Loader2, Star } from "lucide-react";
import { format } from "date-fns";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

type ReviewPageState = "loading" | "ready" | "denied" | "error";

export default function BookingReview() {
  const { bookingId = "" } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [pageState, setPageState] = useState<ReviewPageState>("loading");
  const [coachId, setCoachId] = useState("");
  const [coachName, setCoachName] = useState("");
  const [sessionTitle, setSessionTitle] = useState("Coaching session");
  const [scheduledAt, setScheduledAt] = useState("");
  const [rating, setRating] = useState(0);
  const [comment, setComment] = useState("");
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    const loadBooking = async () => {
      if (!user?.id || !bookingId) {
        setErrorMessage("Sign in to review this session.");
        setPageState("error");
        return;
      }

      setPageState("loading");
      try {
        const { data: booking, error: bookingError } = await supabase
          .from("bookings" as any)
          .select("id, learner_id, coach_id, service_id, scheduled_at, status")
          .eq("id", bookingId)
          .eq("learner_id", user.id)
          .maybeSingle();
        if (bookingError) throw bookingError;
        if (!booking) throw new Error("This booking could not be found.");
        if (booking.status !== "completed") {
          if (active) setPageState("denied");
          return;
        }

        const [{ data: coach, error: coachError }, { data: review, error: reviewError }] = await Promise.all([
          supabase
            .from("coach_profiles")
            .select("id, user_id")
            .eq("id", booking.coach_id)
            .maybeSingle(),
          supabase
            .from("reviews")
            .select("rating, comment")
            .eq("booking_id", booking.id)
            .eq("reviewer_id", user.id)
            .maybeSingle(),
        ]);
        if (coachError) throw coachError;
        if (reviewError) throw reviewError;
        if (!coach) throw new Error("The coach for this booking could not be found.");

        const [{ data: profile, error: profileError }, { data: service, error: serviceError }] = await Promise.all([
          supabase.from("profiles").select("full_name").eq("user_id", coach.user_id).maybeSingle(),
          booking.service_id
            ? supabase.from("coach_services").select("title").eq("id", booking.service_id).maybeSingle()
            : Promise.resolve({ data: null, error: null }),
        ]);
        if (profileError) throw profileError;
        if (serviceError) throw serviceError;
        if (!active) return;

        setCoachName(profile?.full_name || "your coach");
        setCoachId(booking.coach_id);
        setSessionTitle(service?.title || "Coaching session");
        setScheduledAt(booking.scheduled_at);
        setRating(Number(review?.rating || 0));
        setComment(review?.comment || "");
        setPageState("ready");
      } catch (error) {
        if (!active) return;
        setErrorMessage(error instanceof Error ? error.message : "Could not load this booking review.");
        setPageState("error");
      }
    };

    void loadBooking();
    return () => { active = false; };
  }, [bookingId, user?.id]);

  const snoozeReminder = async () => {
    if (!user?.id || !bookingId || saving) return;
    try {
      const { error } = await supabase
        .from("booking_review_reminders" as any)
        .upsert(
          {
            user_id: user.id,
            booking_id: bookingId,
            snoozed_until: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,booking_id" },
        );
      if (error) throw error;
      navigate("/dashboard/bookings", { replace: true });
    } catch (error) {
      console.error("Could not snooze booking review reminder:", error);
      toast.error(error instanceof Error ? error.message : "Could not snooze this reminder.");
    }
  };

  const submitReview = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user?.id || !bookingId || !coachId || rating < 1 || rating > 5) {
      toast.error("Choose a star rating before submitting.");
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase
        .from("reviews")
        .upsert(
          {
            booking_id: bookingId,
            reviewable_id: coachId,
            reviewable_type: "coach",
            reviewer_id: user.id,
            rating,
            comment: comment.trim() || null,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "booking_id,reviewer_id" },
        );
      if (error) throw error;

      const { error: reminderError } = await supabase
        .from("booking_review_reminders" as any)
        .delete()
        .eq("booking_id", bookingId)
        .eq("user_id", user.id);
      if (reminderError) throw reminderError;

      toast.success("Your session review has been saved.");
      navigate("/dashboard/bookings", { replace: true });
    } catch (error) {
      console.error("Could not save booking review:", error);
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
              <Star className="mx-auto text-slate-400" size={32} />
              <h1 className="mt-4 text-xl font-bold text-slate-900">
                {pageState === "denied" ? "Completed session required" : "Review unavailable"}
              </h1>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {pageState === "denied"
                  ? "You can review a booking after it has been marked completed."
                  : errorMessage}
              </p>
              <Link className="mt-6 inline-flex items-center gap-2 font-semibold text-primary" to="/dashboard/bookings">
                <ArrowLeft size={16} /> Return to bookings
              </Link>
            </section>
          ) : (
            <section className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-xl shadow-slate-900/5">
              <div className="bg-gradient-to-br from-slate-950 via-slate-900 to-teal-900 px-7 py-8 text-white sm:px-10">
                <button
                  type="button"
                  onClick={() => void snoozeReminder()}
                  className="inline-flex items-center gap-2 text-sm font-medium text-white/70 hover:text-white"
                >
                  <ArrowLeft size={15} /> Back to bookings
                </button>
                <div className="mt-8 inline-flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10 text-amber-300">
                  <Star size={23} fill="currentColor" />
                </div>
                <p className="mt-5 text-xs font-bold uppercase tracking-[0.16em] text-teal-200">Session completed</p>
                <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">Rate your session</h1>
                <p className="mt-2 text-sm text-white/70">{sessionTitle} with {coachName}</p>
                {scheduledAt && (
                  <p className="mt-2 inline-flex items-center gap-2 text-xs text-white/60">
                    <CalendarDays size={14} /> {format(new Date(scheduledAt), "MMMM d, yyyy")}
                  </p>
                )}
              </div>

              <form className="space-y-7 p-7 sm:p-10" onSubmit={(event) => void submitReview(event)}>
                <fieldset>
                  <legend className="text-sm font-semibold text-slate-900">How would you rate this session?</legend>
                  <div className="mt-4 flex flex-wrap gap-2" role="radiogroup" aria-label="Session rating">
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
                  <label htmlFor="booking-review-comment" className="text-sm font-semibold text-slate-900">
                    Share more about your experience <span className="font-normal text-slate-500">(optional)</span>
                  </label>
                  <textarea
                    id="booking-review-comment"
                    value={comment}
                    onChange={(event) => setComment(event.target.value)}
                    maxLength={2000}
                    rows={5}
                    placeholder="What went well? What could help future clients?"
                    className="mt-3 w-full resize-y rounded-xl border border-slate-200 px-4 py-3 text-sm leading-6 text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-primary focus:ring-4 focus:ring-primary/10"
                  />
                  <p className="mt-1 text-right text-xs text-slate-400">{comment.length}/2000</p>
                </div>

                <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-6 sm:flex-row sm:justify-end">
                  <button
                    type="button"
                    onClick={() => void snoozeReminder()}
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

import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { addDays, format, isBefore, isSameDay, startOfDay } from "date-fns";
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Clock3,
  LoaderCircle,
  MapPin,
  RefreshCcw,
  Star,
  Video,
  X,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useAuth } from "@/contexts/AuthContext";
import { useAsync } from "@/lib/portalEngine";
import { buildBackendUrl } from "@/lib/backendApi";
import { supabase } from "@/integrations/supabase/client";
import { Textarea } from "@/components/ui/textarea";
import PortalTour from "@/components/onboarding/PortalTour";
import { newBookingActivitySteps } from "@/components/onboarding/portalTourSteps";
import "./LearnerBookings.css";

type BookingTab = "upcoming" | "past" | "cancelled";

interface Booking {
  id: string;
  scheduled_at: string;
  duration_minutes: number;
  status: string;
  notes: string | null;
  meeting_url: string | null;
  coach_id: string;
  coach_name: string;
  coach_avatar: string | null;
  coach_headline: string | null;
  service_title: string;
  created_at: string;
}

interface CoachProfile {
  id: string;
  user_id: string;
  headline: string | null;
}

interface PersonProfile {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
}

interface AvailabilitySlot {
  day_of_week: number;
  start_time: string;
  end_time: string;
}

interface BusyBooking {
  id: string;
  scheduled_at: string;
  duration_minutes: number;
}

function useLearnerBookings(userId: string | undefined) {
  return useAsync<Booking[]>(async () => {
    if (!userId) return [];

    const { data: bookings, error: bookingsError } = await supabase
      .from("bookings")
      .select(`
        id,
        scheduled_at,
        duration_minutes,
        status,
        notes,
        meeting_url,
        coach_id,
        service_id,
        created_at,
        coach_services (title)
      `)
      .eq("learner_id", userId)
      .order("scheduled_at", { ascending: false });

    if (bookingsError) throw bookingsError;
    if (!bookings?.length) return [];

    const coachIds = [...new Set(bookings.map((booking) => booking.coach_id))];
    const { data: coachProfiles, error: coachesError } = await supabase
      .from("coach_profiles")
      .select("id,user_id,headline")
      .in("id", coachIds);
    if (coachesError) throw coachesError;

    const userIds = [...new Set((coachProfiles || []).map((coach) => coach.user_id))];
    const { data: people, error: peopleError } = userIds.length
      ? await supabase
          .from("profiles")
          .select("user_id,full_name,avatar_url")
          .in("user_id", userIds)
      : { data: [], error: null };
    if (peopleError) throw peopleError;

    const coachesById = new Map((coachProfiles || []).map((coach) => [coach.id, coach]));
    const peopleByUserId = new Map((people || []).map((person) => [person.user_id, person]));

    return bookings.map((booking) => {
      const coach = coachesById.get(booking.coach_id);
      const person = coach ? peopleByUserId.get(coach.user_id) : undefined;

      return {
        id: booking.id,
        scheduled_at: booking.scheduled_at,
        duration_minutes: booking.duration_minutes,
        status: booking.status || "confirmed",
        notes: booking.notes,
        meeting_url: booking.meeting_url,
        coach_id: booking.coach_id,
        coach_name: person?.full_name || "Coach",
        coach_avatar: person?.avatar_url || null,
        coach_headline: coach?.headline || null,
        service_title: booking.coach_services?.title || "Coaching session",
        created_at: booking.created_at,
      };
    });
  }, [userId]);
}

function timeToMinutes(value: string) {
  const [hours, minutes] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function toLocalDateTime(day: Date, time: string) {
  const [hours, minutes] = time.split(":").map(Number);
  return new Date(
    day.getFullYear(),
    day.getMonth(),
    day.getDate(),
    hours,
    minutes,
  );
}

function getOpenTimes(
  day: Date,
  durationMinutes: number,
  availability: AvailabilitySlot[],
  busyBookings: BusyBooking[],
  bookingId: string,
) {
  const now = new Date();
  const times = availability
    .filter((slot) => slot.day_of_week === day.getDay())
    .flatMap((slot) => {
      const start = timeToMinutes(slot.start_time);
      const end = timeToMinutes(slot.end_time);
      const times: string[] = [];

      for (let minute = start; minute + durationMinutes <= end; minute += 30) {
        const label = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
        const candidateStart = toLocalDateTime(day, label);
        const candidateEnd = candidateStart.getTime() + durationMinutes * 60_000;
        const isBusy = busyBookings.some((booking) => {
          if (booking.id === bookingId) return false;
          const busyStart = new Date(booking.scheduled_at).getTime();
          const busyEnd = busyStart + booking.duration_minutes * 60_000;
          return candidateStart.getTime() < busyEnd && busyStart < candidateEnd;
        });

        if (candidateStart > now && !isBusy) times.push(label);
      }

      return times;
    });
  return [...new Set(times)].sort((a, b) => timeToMinutes(a) - timeToMinutes(b));
}

function formatClock(value: string) {
  return format(new Date(value), "h:mm a");
}

function BookingCard({
  booking,
  tab,
  busy,
  isNewlyBooked,
  onReschedule,
  onCancel,
}: {
  booking: Booking;
  tab: BookingTab;
  busy: boolean;
  isNewlyBooked: boolean;
  onReschedule: (booking: Booking) => void;
  onCancel: (booking: Booking) => void;
}) {
  const startsAt = new Date(booking.scheduled_at);
  const canManage = tab === "upcoming" && booking.status === "confirmed";
  const canJoin = canManage && booking.meeting_url &&
    startsAt.getTime() - Date.now() <= 15 * 60_000;

  return (
    <article
      className="learner-booking-card"
      data-tour={isNewlyBooked ? "learner-new-booking-card" : undefined}
    >
      <div className="learner-booking-card__identity">
        {booking.coach_avatar ? (
          <img className="learner-booking-card__avatar" src={booking.coach_avatar} alt="" />
        ) : (
          <span className="learner-booking-card__avatar learner-booking-card__avatar--fallback" aria-hidden="true">
            {booking.coach_name.charAt(0).toUpperCase()}
          </span>
        )}
        <div className="learner-booking-card__copy">
          <div className="learner-booking-card__name-row">
            <h2>{booking.coach_name}</h2>
            <span className={`learner-booking-card__type${booking.meeting_url ? "" : " learner-booking-card__type--onsite"}`}>
              {booking.meeting_url ? <Video size={12} /> : <MapPin size={12} />}
              {booking.meeting_url ? "Video Session" : "Coaching Session"}
            </span>
          </div>
          <p>{booking.coach_headline || booking.service_title}</p>
          <div className="learner-booking-card__datetime">
            <span><CalendarDays size={14} /><strong>{format(startsAt, "EEEE, MMM d")}</strong></span>
            <span><Clock3 size={14} />at {formatClock(booking.scheduled_at)} ({booking.duration_minutes} min)</span>
          </div>
        </div>
      </div>

      <div
        className="learner-booking-card__actions"
        data-tour={isNewlyBooked ? "learner-new-booking-actions" : undefined}
      >
        {canManage && (
          <>
            <button type="button" className="learner-booking-button learner-booking-button--outline" disabled={busy} onClick={() => onReschedule(booking)}>
              <RefreshCcw size={14} /> Reschedule
            </button>
            <button type="button" className="learner-booking-button learner-booking-button--cancel" disabled={busy} onClick={() => onCancel(booking)}>
              {busy ? <LoaderCircle size={14} className="animate-spin" /> : <X size={14} />} Cancel
            </button>
            {booking.meeting_url && (
              <Link
                className={`learner-booking-button learner-booking-button--join${canJoin ? "" : " learner-booking-button--disabled"}`}
                to={`/session/${booking.id}`}
                aria-disabled={!canJoin}
                title={canJoin ? "Join this session" : "The call opens 15 minutes before your session"}
                onClick={(event) => {
                  if (!canJoin) event.preventDefault();
                }}
              >
                <Video size={14} /> {canJoin ? "Join Call" : "Join 15 min before"}
              </Link>
            )}
          </>
        )}
        {tab === "past" && <span className="learner-booking-status learner-booking-status--past">Past session</span>}
        {tab === "cancelled" && <span className="learner-booking-status learner-booking-status--cancelled">Cancelled</span>}
      </div>
    </article>
  );
}

export default function LearnerBookings() {
  const location = useLocation();
  const { user, profile, session } = useAuth();
  const { data: bookings, loading, error, refetch } = useLearnerBookings(user?.id);
  const [activeTab, setActiveTab] = useState<BookingTab>("upcoming");
  const [calendarMonth, setCalendarMonth] = useState(new Date());
  const [selectedDate, setSelectedDate] = useState<Date>();
  const [reschedulingBooking, setReschedulingBooking] = useState<Booking | null>(null);
  const [cancelTarget, setCancelTarget] = useState<Booking | null>(null);
  const [availability, setAvailability] = useState<AvailabilitySlot[]>([]);
  const [busyBookings, setBusyBookings] = useState<BusyBooking[]>([]);
  const [availabilityLoading, setAvailabilityLoading] = useState(false);
  const [availabilityError, setAvailabilityError] = useState("");
  const [rescheduleDate, setRescheduleDate] = useState<Date>();
  const [rescheduleTime, setRescheduleTime] = useState("");
  const [actingId, setActingId] = useState<string | null>(null);
  const [refundReviewReason, setRefundReviewReason] = useState("");
  const [reviewPromptBooking, setReviewPromptBooking] = useState<Booking | null>(null);
  const [reviewReminderSaving, setReviewReminderSaving] = useState(false);
  const activityTourState = location.state as {
    portalActivityTour?: { type?: string; bookingId?: string };
  } | null;
  const newBookingId = activityTourState?.portalActivityTour?.type === "new-booking"
    ? activityTourState.portalActivityTour.bookingId
    : undefined;
  const isNewBookingActivity = activityTourState?.portalActivityTour?.type === "new-booking";

  useEffect(() => {
    if (!user?.id) return;
    const channel = supabase
      .channel(`learner-booking-updates-${user.id}`)
      .on("postgres_changes", {
        event: "UPDATE",
        schema: "public",
        table: "bookings",
        filter: `learner_id=eq.${user.id}`,
      }, () => { void refetch(); })
      .subscribe();
    return () => { void supabase.removeChannel(channel); };
  }, [refetch, user?.id]);

  useEffect(() => {
    let active = true;
    const loadReviewPrompt = async () => {
      const completed = (bookings || [])
        .filter((booking) => booking.status === "completed")
        .sort((a, b) => new Date(b.scheduled_at).getTime() - new Date(a.scheduled_at).getTime());
      if (!user?.id || !completed.length) {
        setReviewPromptBooking(null);
        return;
      }

      try {
        const ids = completed.map((booking) => booking.id);
        const [{ data: reviews, error: reviewError }, { data: reminders, error: reminderError }] = await Promise.all([
          supabase
            .from("reviews")
            .select("booking_id")
            .eq("reviewer_id", user.id)
            .in("booking_id", ids),
          supabase
            .from("booking_review_reminders" as any)
            .select("booking_id, snoozed_until")
            .eq("user_id", user.id)
            .in("booking_id", ids),
        ]);
        if (reviewError) throw reviewError;
        if (reminderError) throw reminderError;
        if (!active) return;

        const reviewedIds = new Set((reviews || []).map((review: any) => review.booking_id));
        const snoozedUntilByBooking = new Map(
          (reminders || []).map((reminder: any) => [reminder.booking_id, new Date(reminder.snoozed_until).getTime()]),
        );
        const dueBooking = completed.find((booking) =>
          !reviewedIds.has(booking.id) && (snoozedUntilByBooking.get(booking.id) || 0) <= Date.now(),
        );
        setReviewPromptBooking(dueBooking || null);
      } catch (loadError) {
        console.error("Could not check booking review reminders:", loadError);
        if (active) {
          setReviewPromptBooking(null);
          toast.error(loadError instanceof Error ? loadError.message : "Could not load booking review reminders.");
        }
      }
    };

    void loadReviewPrompt();
    return () => { active = false; };
  }, [bookings, user?.id]);

  const snoozeBookingReview = async () => {
    if (!user?.id || !reviewPromptBooking || reviewReminderSaving) return;
    setReviewReminderSaving(true);
    try {
      const { error: reminderError } = await supabase
        .from("booking_review_reminders" as any)
        .upsert(
          {
            user_id: user.id,
            booking_id: reviewPromptBooking.id,
            snoozed_until: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,booking_id" },
        );
      if (reminderError) throw reminderError;
      setReviewPromptBooking(null);
    } catch (snoozeError) {
      console.error("Could not snooze booking review reminder:", snoozeError);
      toast.error(snoozeError instanceof Error ? snoozeError.message : "Could not snooze this reminder.");
    } finally {
      setReviewReminderSaving(false);
    }
  };

  const upcomingBookings = useMemo(() => {
    const now = Date.now();
    return (bookings || []).filter((booking) =>
      new Date(booking.scheduled_at).getTime() >= now &&
      booking.status !== "cancelled" &&
      booking.status !== "completed"
    );
  }, [bookings]);
  const pastBookings = useMemo(() => {
    const now = Date.now();
    return (bookings || []).filter((booking) =>
      (new Date(booking.scheduled_at).getTime() < now || booking.status === "completed") &&
      booking.status !== "cancelled"
    );
  }, [bookings]);
  const cancelledBookings = useMemo(
    () => (bookings || []).filter((booking) => booking.status === "cancelled"),
    [bookings],
  );

  const displayedBookings = useMemo(() => {
    const rows = activeTab === "upcoming"
      ? upcomingBookings
      : activeTab === "past"
        ? pastBookings
        : cancelledBookings;
    return selectedDate
      ? rows.filter((booking) => isSameDay(new Date(booking.scheduled_at), selectedDate))
      : rows;
  }, [activeTab, upcomingBookings, pastBookings, cancelledBookings, selectedDate]);

  const bookingDates = useMemo(
    () => (bookings || []).map((booking) => new Date(booking.scheduled_at)),
    [bookings],
  );

  const availableTimes = useMemo(
    () => rescheduleDate && reschedulingBooking
      ? getOpenTimes(rescheduleDate, reschedulingBooking.duration_minutes, availability, busyBookings, reschedulingBooking.id)
      : [],
    [rescheduleDate, reschedulingBooking, availability, busyBookings],
  );
  const cancelWithin24Hours = cancelTarget
    ? new Date(cancelTarget.scheduled_at).getTime() - Date.now() < 24 * 60 * 60 * 1000
    : false;

  const openReschedule = async (booking: Booking) => {
    setReschedulingBooking(booking);
    setRescheduleDate(undefined);
    setRescheduleTime("");
    setAvailability([]);
    setBusyBookings([]);
    setAvailabilityError("");
    setAvailabilityLoading(true);

    try {
      const [availabilityResult, bookingsResult] = await Promise.all([
        supabase
          .from("coach_availability")
          .select("day_of_week,start_time,end_time")
          .eq("coach_id", booking.coach_id)
          .eq("is_available", true),
        supabase
          .from("bookings")
          .select("id,scheduled_at,duration_minutes")
          .eq("coach_id", booking.coach_id)
          .gte("scheduled_at", new Date().toISOString())
          .in("status", ["pending", "confirmed", "in_progress"]),
      ]);

      if (availabilityResult.error) throw availabilityResult.error;
      if (bookingsResult.error) throw bookingsResult.error;
      setAvailability(availabilityResult.data || []);
      setBusyBookings(bookingsResult.data || []);
      if (!availabilityResult.data?.length) {
        setAvailabilityError("This coach has not added any available hours yet. Please message them to arrange a new time.");
      }
    } catch (loadError) {
      const message = loadError instanceof Error ? loadError.message : "Could not load available times.";
      setAvailabilityError(message);
      toast.error("Could not load the coach’s calendar.");
    } finally {
      setAvailabilityLoading(false);
    }
  };

  const closeDialog = () => {
    if (actingId) return;
    setReschedulingBooking(null);
    setCancelTarget(null);
    setRefundReviewReason("");
    setAvailabilityError("");
  };

  const cancelBooking = async (action: "cancel" | "cancel_and_refund" | "request_review") => {
    if (!cancelTarget || !user?.id) return;
    if (action === "request_review" && !refundReviewReason.trim()) {
      toast.error("Add a reason so the refund team can review your request.");
      return;
    }
    setActingId(cancelTarget.id);
    try {
      const response = await fetch(buildBackendUrl(`/api/bookings/${cancelTarget.id}/cancel`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
        },
        body: JSON.stringify({
          action,
          ...(action === "request_review" ? { reason: refundReviewReason.trim() } : {}),
        }),
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.message || "Could not cancel this booking.");

      toast.success(result.message || "Booking cancelled.");
      setCancelTarget(null);
      setRefundReviewReason("");
      setActiveTab("cancelled");
      setSelectedDate(undefined);
      refetch();
    } catch (cancelError) {
      const message = cancelError instanceof Error ? cancelError.message : "Could not cancel this booking.";
      toast.error(message);
    } finally {
      setActingId(null);
    }
  };

  const saveReschedule = async () => {
    if (!reschedulingBooking || !rescheduleDate || !rescheduleTime || !user?.id) return;

    const newStart = toLocalDateTime(rescheduleDate, rescheduleTime);
    if (newStart <= new Date()) {
      toast.error("Choose a future time.");
      return;
    }

    const [freshAvailability, freshBookings] = await Promise.all([
      supabase
        .from("coach_availability")
        .select("day_of_week,start_time,end_time")
        .eq("coach_id", reschedulingBooking.coach_id)
        .eq("is_available", true),
      supabase
        .from("bookings")
        .select("id,scheduled_at,duration_minutes")
        .eq("coach_id", reschedulingBooking.coach_id)
        .gte("scheduled_at", new Date().toISOString())
        .in("status", ["pending", "confirmed", "in_progress"]),
    ]);
    if (freshAvailability.error || freshBookings.error) {
      toast.error("Could not verify the coach’s current calendar. Please try again.");
      return;
    }
    const validTimes = getOpenTimes(
      rescheduleDate,
      reschedulingBooking.duration_minutes,
      freshAvailability.data || [],
      freshBookings.data || [],
      reschedulingBooking.id,
    );
    if (!validTimes.includes(rescheduleTime)) {
      toast.error("That time is no longer available. Choose another slot.");
      setAvailability(freshAvailability.data || []);
    setBusyBookings(freshBookings.data || []);
    setRescheduleTime("");
    return;
    }

    setActingId(reschedulingBooking.id);
    try {
      const { data, error: updateError } = await supabase
        .from("bookings")
        .update({ scheduled_at: newStart.toISOString() })
        .eq("id", reschedulingBooking.id)
        .eq("learner_id", user.id)
        .eq("status", "confirmed")
        .select("id")
        .maybeSingle();

      if (updateError) throw updateError;
      if (!data) throw new Error("This booking has changed and can no longer be rescheduled.");

      toast.success("Session rescheduled. You and the coach have been notified.");
      setReschedulingBooking(null);
      setRescheduleDate(undefined);
      setRescheduleTime("");
      setSelectedDate(undefined);
      refetch();
    } catch (rescheduleError) {
      const message = rescheduleError instanceof Error ? rescheduleError.message : "Could not reschedule this booking.";
      toast.error(message);
    } finally {
      setActingId(null);
    }
  };

  const openDates = useMemo(() => {
    if (!reschedulingBooking) return [];
    return Array.from({ length: 91 }, (_, index) => addDays(startOfDay(new Date()), index))
      .filter((day) => getOpenTimes(
        day,
        reschedulingBooking.duration_minutes,
        availability,
        busyBookings,
        reschedulingBooking.id,
      ).length > 0);
  }, [reschedulingBooking, availability, busyBookings]);

  const fullName = profile?.full_name?.trim() || "";

  return (
    <DashboardLayout role="learner">
      <div className="learner-bookings">
        <header className="learner-bookings__header">
          <div>
            <h1>My Bookings</h1>
            <p>Manage your coaching sessions, reschedule meetings, and book new expert classes.</p>
            {fullName && <span className="learner-bookings__greeting">Your sessions, {fullName.split(/\s+/)[0]}</span>}
          </div>
          <Link className="learner-bookings__new-button" to="/coaches">
            <CalendarPlus size={16} /> Book New Session
          </Link>
        </header>

        <div className="learner-bookings__layout">
          <section
            className="learner-bookings__list-column"
            aria-label="Your bookings"
            data-tour={isNewBookingActivity ? "learner-bookings-list" : undefined}
          >
            <div
              className="learner-bookings__tabs"
              role="tablist"
              aria-label="Booking status"
              data-tour={isNewBookingActivity ? "learner-bookings-tabs" : undefined}
            >
              {([
                ["upcoming", "Upcoming", upcomingBookings.length],
                ["past", "Past", pastBookings.length],
                ["cancelled", "Cancelled", cancelledBookings.length],
              ] as const).map(([tab, label, count]) => (
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeTab === tab}
                  className={activeTab === tab ? "learner-bookings__tab learner-bookings__tab--active" : "learner-bookings__tab"}
                  key={tab}
                  onClick={() => {
                    setActiveTab(tab);
                    setSelectedDate(undefined);
                  }}
                >
                  {label}<span>{count}</span>
                </button>
              ))}
            </div>

            {selectedDate && (
              <div className="learner-bookings__filter">
                <span>Showing bookings for {format(selectedDate, "MMMM d, yyyy")}</span>
                <button type="button" onClick={() => setSelectedDate(undefined)}>Clear date</button>
              </div>
            )}

            {error && (
              <div className="learner-bookings__error" role="alert">
                <span>We couldn’t load your bookings: {error}</span>
                <button type="button" onClick={refetch}>Retry</button>
              </div>
            )}

            {loading ? (
              <div className="learner-bookings__loading" role="status">
                <LoaderCircle size={30} className="animate-spin" />
                <span>Loading your bookings…</span>
              </div>
            ) : !error && displayedBookings.length === 0 ? (
              <div className="learner-bookings__empty">
                <CalendarDays size={34} />
                <h2>
                  {selectedDate
                    ? "No bookings on this date"
                    : activeTab === "upcoming"
                      ? "No upcoming sessions"
                      : activeTab === "past"
                        ? "No past sessions"
                        : "No cancelled sessions"}
                </h2>
                <p>
                  {activeTab === "upcoming"
                    ? "Book a session with a coach and it will appear here."
                    : "Bookings in this category will appear here."}
                </p>
                {activeTab === "upcoming" && (
                  <Link to="/coaches">Browse coaches</Link>
                )}
              </div>
            ) : !error ? (
              <div className="learner-bookings__cards">
                {displayedBookings.map((booking) => (
                  <BookingCard
                    key={booking.id}
                    booking={booking}
                    tab={activeTab}
                    busy={actingId === booking.id}
                    isNewlyBooked={Boolean(newBookingId && booking.id === newBookingId)}
                    onReschedule={openReschedule}
                    onCancel={setCancelTarget}
                  />
                ))}
              </div>
            ) : null}
          </section>

          <aside
            className="learner-bookings__calendar-panel"
            aria-label="Bookings calendar"
            data-tour={isNewBookingActivity ? "learner-bookings-calendar" : undefined}
          >
            <div className="learner-bookings__calendar-heading">
              <h2>{format(calendarMonth, "MMMM yyyy")}</h2>
              <div>
                <button type="button" aria-label="Previous month" onClick={() => setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() - 1, 1))}>
                  <ChevronLeft size={18} />
                </button>
                <button type="button" aria-label="Next month" onClick={() => setCalendarMonth((month) => new Date(month.getFullYear(), month.getMonth() + 1, 1))}>
                  <ChevronRight size={18} />
                </button>
              </div>
            </div>
            <Calendar
              mode="single"
              month={calendarMonth}
              onMonthChange={setCalendarMonth}
              selected={selectedDate}
              onSelect={setSelectedDate}
              modifiers={{ hasBooking: bookingDates }}
              modifiersClassNames={{ hasBooking: "learner-bookings__calendar-day--booked" }}
              showOutsideDays
              className="learner-bookings__calendar"
              classNames={{
                caption: "sr-only",
                nav: "hidden",
                head_cell: "learner-bookings__calendar-weekday",
                day: "learner-bookings__calendar-day",
                day_selected: "learner-bookings__calendar-day--selected",
                day_today: "learner-bookings__calendar-day--today",
                day_outside: "learner-bookings__calendar-day--outside",
                cell: "learner-bookings__calendar-cell",
                row: "learner-bookings__calendar-row",
                head_row: "learner-bookings__calendar-head",
              }}
            />
            <div className="learner-bookings__calendar-key">
              <span><i /> Booking date</span>
              {selectedDate && (
                <button type="button" onClick={() => setSelectedDate(undefined)}>Clear selection</button>
              )}
            </div>
          </aside>
        </div>
      </div>

      {isNewBookingActivity && (
        <PortalTour
          tourId={`new-booking-${newBookingId || location.key}`}
          steps={newBookingActivitySteps}
          enabled={!loading}
        />
      )}

      {reviewPromptBooking && (
        <div className="learner-booking-review-backdrop" role="presentation">
          <section
            className="learner-booking-review-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="booking-review-title"
          >
            <button
              type="button"
              className="learner-booking-review-close"
              onClick={() => void snoozeBookingReview()}
              disabled={reviewReminderSaving}
              aria-label="Remind me in seven days"
            >
              <X size={18} />
            </button>
            <div className="learner-booking-review-icon"><Star size={23} fill="currentColor" /></div>
            <p className="learner-booking-review-eyebrow">Session completed</p>
            <h2 id="booking-review-title">How was your session with {reviewPromptBooking.coach_name}?</h2>
            <p className="learner-booking-review-copy">
              Share your experience to help others find the right coach.
            </p>
            <Link
              className="learner-booking-review-primary"
              to={`/learner/bookings/${reviewPromptBooking.id}/review`}
            >
              Rate this session
            </Link>
            <button
              type="button"
              className="learner-booking-review-secondary"
              onClick={() => void snoozeBookingReview()}
              disabled={reviewReminderSaving}
            >
              {reviewReminderSaving ? "Saving…" : "No thanks"}
            </button>
            <span className="learner-booking-review-footnote">We’ll remind you in 7 days while this session remains unrated.</span>
          </section>
        </div>
      )}

      <Dialog
        open={Boolean(reschedulingBooking || cancelTarget)}
        onOpenChange={(open) => {
          if (!open) closeDialog();
        }}
      >
        <DialogContent className="learner-bookings__dialog">
          {reschedulingBooking ? (
            <>
              <DialogHeader>
                <DialogTitle>Reschedule your session</DialogTitle>
                <DialogDescription>
                  Choose a date and time from {reschedulingBooking.coach_name}’s available calendar.
                </DialogDescription>
              </DialogHeader>

              {availabilityLoading ? (
                <div className="learner-bookings__dialog-loading">
                  <LoaderCircle size={24} className="animate-spin" />
                  <span>Checking available times…</span>
                </div>
              ) : availabilityError ? (
                <div className="learner-bookings__availability-error" role="alert">{availabilityError}</div>
              ) : (
                <div className="learner-bookings__reschedule-grid">
                  <div className="learner-bookings__reschedule-calendar-wrap">
                    <p className="learner-bookings__field-label">Choose a date</p>
                    <Calendar
                      mode="single"
                      selected={rescheduleDate}
                      onSelect={(day) => {
                        setRescheduleDate(day);
                        setRescheduleTime("");
                      }}
                      disabled={(day) =>
                        isBefore(startOfDay(day), startOfDay(new Date())) ||
                        isBefore(addDays(startOfDay(new Date()), 90), startOfDay(day)) ||
                        !openDates.some((availableDay) => isSameDay(availableDay, day))
                      }
                      modifiers={{ available: openDates }}
                      modifiersClassNames={{ available: "learner-bookings__available-day" }}
                      className="learner-bookings__reschedule-calendar"
                    />
                    <p className="learner-bookings__availability-note">
                      Available days are highlighted. Times use your local timezone.
                    </p>
                  </div>
                  <div className="learner-bookings__times">
                    <p className="learner-bookings__field-label">
                      {rescheduleDate ? format(rescheduleDate, "EEEE, MMMM d") : "Available times"}
                    </p>
                    {rescheduleDate ? (
                      availableTimes.length ? (
                        <div className="learner-bookings__time-grid">
                          {availableTimes.map((time) => (
                            <button
                              type="button"
                              key={time}
                              aria-pressed={rescheduleTime === time}
                              className={rescheduleTime === time
                                ? "learner-bookings__time-option learner-bookings__time-option--selected"
                                : "learner-bookings__time-option"}
                              onClick={() => setRescheduleTime(time)}
                            >
                              {format(toLocalDateTime(rescheduleDate, time), "h:mm a")}
                            </button>
                          ))}
                        </div>
                      ) : (
                        <p className="learner-bookings__no-times">No available times on this date.</p>
                      )
                    ) : (
                      <p className="learner-bookings__no-times">Select a highlighted date to see open times.</p>
                    )}
                  </div>
                </div>
              )}

              <DialogFooter>
                <button type="button" className="learner-bookings__dialog-secondary" onClick={closeDialog} disabled={Boolean(actingId)}>
                  Keep current time
                </button>
                <button
                  type="button"
                  className="learner-bookings__dialog-primary"
                  onClick={saveReschedule}
                  disabled={!rescheduleDate || !rescheduleTime || availabilityLoading || Boolean(availabilityError) || Boolean(actingId)}
                >
                  {actingId === reschedulingBooking.id && <LoaderCircle size={15} className="animate-spin" />}
                  Confirm new time
                </button>
              </DialogFooter>
            </>
          ) : cancelTarget ? (
            <>
              <DialogHeader>
                <DialogTitle>
                  {cancelWithin24Hours ? "Cancel within 24 hours?" : "Cancel this session?"}
                </DialogTitle>
                <DialogDescription>
                  {cancelWithin24Hours
                    ? `Your session with ${cancelTarget.coach_name} on ${format(new Date(cancelTarget.scheduled_at), "EEEE, MMMM d 'at' h:mm a")} will be cancelled. A refund is not automatic this close to the session. You can cancel without a refund or ask the admin team to review a refund request.`
                    : `Your session with ${cancelTarget.coach_name} on ${format(new Date(cancelTarget.scheduled_at), "EEEE, MMMM d 'at' h:mm a")} will be cancelled. If you paid for it, a refund will be sent to your original payment method. Both you and the coach will be notified.`}
                </DialogDescription>
              </DialogHeader>
              {cancelWithin24Hours && (
                <div className="space-y-2">
                  <label htmlFor="refund-review-reason" className="text-sm font-medium">
                    Reason for refund review
                  </label>
                  <Textarea
                    id="refund-review-reason"
                    value={refundReviewReason}
                    onChange={(event) => setRefundReviewReason(event.target.value)}
                    placeholder="Explain why you believe this booking should be refunded."
                    rows={3}
                    maxLength={1000}
                  />
                </div>
              )}
              <DialogFooter>
                <button type="button" className="learner-bookings__dialog-secondary" onClick={closeDialog} disabled={Boolean(actingId)}>
                  Keep booking
                </button>
                {cancelWithin24Hours ? (
                  <>
                    <button
                      type="button"
                      className="learner-bookings__dialog-secondary"
                      onClick={() => cancelBooking("cancel")}
                      disabled={Boolean(actingId)}
                    >
                      {actingId === cancelTarget.id && <LoaderCircle size={15} className="animate-spin" />}
                      Cancel without refund
                    </button>
                    <button
                      type="button"
                      className="learner-bookings__dialog-danger"
                      onClick={() => cancelBooking("request_review")}
                      disabled={Boolean(actingId) || !refundReviewReason.trim()}
                    >
                      {actingId === cancelTarget.id && <LoaderCircle size={15} className="animate-spin" />}
                      Cancel and request review
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="learner-bookings__dialog-danger"
                    onClick={() => cancelBooking("cancel_and_refund")}
                    disabled={Boolean(actingId)}
                  >
                    {actingId === cancelTarget.id && <LoaderCircle size={15} className="animate-spin" />}
                    Cancel and refund
                  </button>
                )}
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </DashboardLayout>
  );
}

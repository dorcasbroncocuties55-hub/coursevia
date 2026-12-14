import { useState } from "react";
import { CalendarDays, Check, Clock3, FileText, LoaderCircle, Sparkles, Video } from "lucide-react";
import { toast } from "sonner";
import { respondToMessageOffer } from "@/lib/api/messageOffers";
import "./CustomOfferCard.css";

export type CustomOffer = {
  id: string;
  sender_id: string;
  receiver_id: string;
  created_at?: string | null;
  title?: string | null;
  description?: string | null;
  price?: number | string | null;
  duration_minutes?: number | null;
  sessions?: number | null;
  scheduled_at?: string | null;
  session_mode?: string | null;
  status?: string | null;
  offerTable?: "custom_offers" | "message_offers";
};

type Props = {
  offer: CustomOffer | undefined;
  currentUserId: string;
  offerTable?: "custom_offers" | "message_offers";
  loading?: boolean;
  error?: string;
  onAction?: () => void;
};

const formatPrice = (value: CustomOffer["price"]) => {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount)
    ? new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(amount)
    : null;
};

const formatSchedule = (value?: string | null) => {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
};

export default function CustomOfferCard({
  offer,
  currentUserId,
  offerTable,
  loading: offerLoading,
  error,
  onAction,
}: Props) {
  const [loading, setLoading] = useState(false);

  if (!offer) {
    return (
      <div className="learner-custom-offer learner-custom-offer--unavailable" role="status">
        {offerLoading ? <LoaderCircle size={18} className="animate-spin" /> : <FileText size={18} />}
        <span>{offerLoading ? "Loading offer details…" : error || "Offer details are unavailable."}</span>
        {!offerLoading && onAction && (
          <button type="button" className="learner-custom-offer__retry" onClick={onAction}>
            Retry
          </button>
        )}
      </div>
    );
  }

  const isRecipient = offer.receiver_id === currentUserId;
  const isPending = (offer.status || "pending").toLowerCase() === "pending";
  const status = (offer.status || "pending").toLowerCase();
  const table = offerTable || offer.offerTable || "custom_offers";
  const price = formatPrice(offer.price);
  const scheduledAt = formatSchedule(offer.scheduled_at);
  const statusLabel = status.charAt(0).toUpperCase() + status.slice(1);

  const updateStatus = async (nextStatus: "accepted" | "declined") => {
    if (loading) return;
    setLoading(true);
    try {
      const result = await respondToMessageOffer(offer.id, table, nextStatus);

      toast.success(nextStatus === "accepted" ? "Offer accepted." : "Offer declined.");
      if (nextStatus === "accepted" && !result.emailSent) {
        toast.warning(result.notificationMessage || "The offer was accepted, but the provider could not be emailed.");
      }
      onAction?.();
    } catch (error) {
      console.error(`Could not ${nextStatus} custom offer:`, error);
      toast.error(error instanceof Error ? error.message : "Could not update this offer.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <section className="learner-custom-offer" aria-label="Custom offer">
      <div className="learner-custom-offer__topline">
        <span className="learner-custom-offer__eyebrow">
          <Sparkles size={14} />
          Custom offer
        </span>
        <span className={`learner-custom-offer__status learner-custom-offer__status--${status}`}>
          {statusLabel}
        </span>
      </div>

      <h3 className="learner-custom-offer__title">{offer.title?.trim() || "Coaching offer"}</h3>
      {offer.description?.trim() && (
        <p className="learner-custom-offer__description">{offer.description}</p>
      )}

      <div className="learner-custom-offer__details">
        {price && (
          <div className="learner-custom-offer__price">
            <span>Total investment</span>
            <strong>{price}</strong>
          </div>
        )}
        <div className="learner-custom-offer__meta">
          {offer.sessions != null && (
            <span>
              <FileText size={15} />
              {offer.sessions} {Number(offer.sessions) === 1 ? "session" : "sessions"}
            </span>
          )}
          {offer.duration_minutes != null && (
            <span>
              <Clock3 size={15} />
              {offer.duration_minutes} min each
            </span>
          )}
          {offer.session_mode && (
            <span>
              <Video size={15} />
              {offer.session_mode.replace(/[-_]/g, " ")}
            </span>
          )}
          {scheduledAt && (
            <span>
              <CalendarDays size={15} />
              {scheduledAt}
            </span>
          )}
        </div>
      </div>

      {isRecipient && isPending && (
        <div className="learner-custom-offer__actions">
          <button
            type="button"
            onClick={() => void updateStatus("accepted")}
            disabled={loading}
            className="learner-custom-offer__accept"
          >
            {loading ? <LoaderCircle size={16} className="animate-spin" /> : <Check size={16} />}
            Accept offer
          </button>
          <button
            type="button"
            onClick={() => void updateStatus("declined")}
            disabled={loading}
            className="learner-custom-offer__decline"
          >
            Decline
          </button>
        </div>
      )}
    </section>
  );
}

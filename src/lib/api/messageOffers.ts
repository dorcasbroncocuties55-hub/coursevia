import { supabase } from "@/integrations/supabase/client";
import { backendRequest } from "@/lib/backendApi";

type MessageOfferResponse = {
  success: boolean;
  offer: {
    id: string;
    sender_id: string;
    receiver_id: string;
    status: string;
  };
  emailSent: boolean;
  notificationMessage?: string;
};

const authenticatedRequest = async <T>(path: string, body: unknown): Promise<T> => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session?.access_token) throw new Error("Please sign in again to continue.");

  return backendRequest<T>(path, {
    method: "POST",
    headers: { Authorization: `Bearer ${data.session.access_token}` },
    body: JSON.stringify(body),
  });
};

export const createMessageOffer = (offer: {
  receiver_id: string;
  title: string;
  description: string;
  price: number;
  duration_minutes: number;
  scheduled_at: string | null;
  session_mode: string;
}) => authenticatedRequest<MessageOfferResponse>("/api/message-offers", offer);

export const respondToMessageOffer = (
  offerId: string,
  table: "custom_offers" | "message_offers",
  status: "accepted" | "declined",
) => authenticatedRequest<MessageOfferResponse>(`/api/message-offers/${encodeURIComponent(offerId)}/respond`, {
  table,
  status,
});

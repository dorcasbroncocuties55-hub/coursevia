import { buildBackendUrl } from "@/lib/backendApi";
import { supabase } from "@/integrations/supabase/client";

export type CheckoutType = "booking" | "course" | "video" | "subscription";

export type CheckoutInitializePayload = {
  email: string;
  user_id: string;
  type: CheckoutType | string;
  amount?: number;
  content_id?: string | null;
  content_title?: string;
  plan?: string;
  reference?: string;
  card_brand?: string;
  card_last4?: string;
};

export type CheckoutInitializeResponse = {
  success?: boolean;
  reference: string;
  status?: string;
  message?: string;
  amount?: number;
  redirect_url?: string;
  authorization_url?: string;
};

export type CheckoutVerifyResponse = {
  success?: boolean;
  reference: string;
  status: string;
  message?: string;
  redirectTo?: string;
  bookingId?: string | null;
  payment?: Record<string, any>;
};

const readJson = async <T>(response: Response): Promise<T> => {
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error((json as any)?.message || "Payment request failed");
  return json as T;
};

const authenticatedPaymentRequest = async <T>(path: string, body: unknown): Promise<T> => {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!data.session?.access_token) throw new Error("Please sign in again to continue.");

  const response = await fetch(buildBackendUrl(path), {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${data.session.access_token}`,
    },
    body: JSON.stringify(body),
  });
  return readJson<T>(response);
};

export const initializeBookingCheckout = (bookingId: string) =>
  authenticatedPaymentRequest<CheckoutInitializeResponse>(
    `/api/bookings/${encodeURIComponent(bookingId)}/checkout`,
    {},
  );

export const enrollInFreeCourse = (courseId: string) =>
  authenticatedPaymentRequest<{ success: boolean; courseId: string }>(
    `/api/courses/${encodeURIComponent(courseId)}/enroll-free`,
    {},
  );

export const cancelPendingBookingCheckout = (bookingId: string, reference?: string) =>
  authenticatedPaymentRequest<{ success: boolean }>(
    `/api/bookings/${encodeURIComponent(bookingId)}/cancel-pending`,
    { reference },
  );

export const initializeCheckout = async (
  payload: CheckoutInitializePayload,
): Promise<CheckoutInitializeResponse> =>
  authenticatedPaymentRequest<CheckoutInitializeResponse>("/api/checkout/initialize", payload);

export const verifyCheckout = async (
  reference: string,
  sessionId?: string,
): Promise<CheckoutVerifyResponse> => {
  const response = await fetch(
    `${buildBackendUrl("/api/checkout/verify")}?reference=${encodeURIComponent(reference)}${sessionId ? `&session_id=${encodeURIComponent(sessionId)}` : ""}`,
  );
  return readJson<CheckoutVerifyResponse>(response);
};

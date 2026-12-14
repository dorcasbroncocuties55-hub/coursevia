import { buildBackendUrl } from "@/lib/backendApi";
import { supabase } from "@/integrations/supabase/client";

export type LearnerSubscriptionPlan = "monthly" | "yearly";

export type SubscriptionPlanSummary = {
  code: LearnerSubscriptionPlan;
  name: string;
  price: number;
  priceLabel: string;
  currency: string;
  intervalLabel: string;
  benefits: string[];
  featured?: boolean;
};

export type CurrentSubscription = {
  id?: string;
  user_id?: string;
  plan?: string | null;
  plan_code?: string | null;
  status?: string | null;
  starts_at?: string | null;
  ends_at?: string | null;
  cancel_at_period_end?: boolean;
  cancelled_at?: string | null;
  provider_name?: string | null;
  payment_provider?: string | null;
};

export type SubscriptionCheckoutResponse = {
  success?: boolean;
  reference: string;
  status?: string;
  message?: string;
  /** kept for any consumers that still check this field */
  authorization_url?: string;
  redirect_url?: string;
};

const readJson = async <T>(response: Response): Promise<T> => {
  const json = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(json?.message || "Subscription request failed");
  return json as T;
};

export const getLearnerSubscriptionPlans = async (): Promise<SubscriptionPlanSummary[]> => {
  const res = await fetch(buildBackendUrl("/api/subscription/plans"), {
    headers: { "Content-Type": "application/json" },
  });
  const json = await readJson<{ data?: SubscriptionPlanSummary[] }>(res);
  if (!Array.isArray(json?.data)) throw new Error("Subscription plans were not returned by the billing service.");
  return json.data;
};

export const getCurrentLearnerSubscription = async (
  userId: string,
): Promise<CurrentSubscription | null> => {
  const { data, error } = await supabase
    .from("subscriptions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw error;
  return data as CurrentSubscription | null;
};

export const initializeLearnerSubscription = async (
  email: string,
  userId: string,
  planId: LearnerSubscriptionPlan,
): Promise<SubscriptionCheckoutResponse> => {
  const res = await fetch(buildBackendUrl("/api/subscriptions/initialize"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, userId, planId }),
  });

  const data = await readJson<SubscriptionCheckoutResponse>(res);
  if (!data.authorization_url && !data.redirect_url) {
    throw new Error("The billing service did not return a checkout link.");
  }
  return data;
};

export const cancelLearnerSubscription = async (
  userId: string,
): Promise<void> => {
  const { error } = await supabase.rpc("cancel_subscription_at_period_end", {
    p_user_id: userId,
  });
  if (error) throw error;
};

export const initializeSubscription = initializeLearnerSubscription;

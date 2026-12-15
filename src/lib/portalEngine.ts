/**
 * portalEngine.ts
 * Shared data hooks used by ALL portals — therapist, coach, creator.
 * Every hook reads from Supabase directly (or the backend API where noted).
 * No hardcoded data anywhere.
 */

import { useEffect, useState, useCallback } from "react";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getContactDetailTypes, getContactDetailWarning } from "@/lib/api/messageSafety";
import { buildBackendUrl } from "@/lib/backendApi";

const BACKEND = import.meta.env.VITE_BACKEND_URL || "";

// ── Generic async state ───────────────────────────────────────────────────────
interface AsyncState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refetch: () => void;
}

export function useAsync<T>(fn: () => Promise<T | null>, deps: any[]): AsyncState<T> {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    Promise.resolve()
      .then(fn)
      .then(d => { if (!cancelled) { setData(d); setError(null); } })
      .catch(e => { if (!cancelled) { setError(e?.message || "Unknown error"); } })
      .finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick]);

  const refetch = useCallback(() => setTick(t => t + 1), []);
  return { data, loading, error, refetch };
}

// ── Types ─────────────────────────────────────────────────────────────────────

export interface Wallet {
  id: string;
  user_id: string;
  balance: number;
  available_balance: number;
  pending_balance: number;
  currency: string;
}

export interface Booking {
  id: string;
  coach_id: string;           // provider id (therapist or coach)
  learner_id: string;
  scheduled_at: string;
  status: string | null;
  duration_minutes: number;
  notes: string | null;
  meeting_url: string | null;
  service_id: string | null;
  message_offer_id?: string | null;
  custom_offer_id?: string | null;
  offer_title?: string | null;
  offer_description?: string | null;
  offer_price?: number | null;
  created_at: string;
  updated_at: string;
  // joined
  learner?: { full_name: string | null; avatar_url: string | null; email: string | null };
  service?: { title: string; description?: string | null; price: number } | null;
}

export interface Message {
  id: string;
  conversation_id: string | null;
  sender_id: string;
  receiver_id: string;
  content: string;
  created_at: string;
  is_read?: boolean | null;
  read_at?: string | null;
}

export interface Conversation {
  id: string;
  participant_ids: string[];
  created_at: string;
  updated_at: string;
  last_message?: string | null;
  // joined
  other_user?: {
    user_id: string;
    full_name: string | null;
    avatar_url: string | null;
    email: string | null;
    role?: string | null;
  } | null;
  unread_count?: number;
}

export interface Transaction {
  id: string;
  user_id: string;
  amount: number;
  type: string;
  status?: string | null;
  description?: string | null;
  created_at: string;
  reference_id?: string | null;
  commission_amount?: number | null;
}

export interface WalletLedgerEntry {
  id: string;
  amount: number;
  type: string;
  description: string | null;
  created_at: string;
  reference_type: string | null;
}

export interface BankAccount {
  id: string;
  user_id: string;
  bank_name: string;
  account_number: string;
  account_name?: string | null;
  routing_number?: string | null;
  is_default: boolean;
  currency: string;
  created_at: string;
}

// ── useWallet ─────────────────────────────────────────────────────────────────
export function useWallet(userId: string | undefined): AsyncState<Wallet> {
  return useAsync<Wallet>(async () => {
    if (!userId) return null;
    const { data, error } = await supabase
      .from("wallets")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return data as Wallet | null;
  }, [userId]);
}

// ── useBookings (provider side) ───────────────────────────────────────────────
// For therapist/coach: coach_id = their user_id
type ProviderRole = "coach" | "therapist";

async function loadProviderBookings(
  providerId: string | undefined,
  providerRole: ProviderRole,
  start?: string,
  end?: string
): Promise<Booking[]> {
  if (!providerId) return [];

  let providerRecordId = providerId;
  if (providerRole === "therapist") {
    const { data: therapistProfile, error: therapistProfileError } = await supabase
      .from("therapist_profiles")
      .select("id")
      .eq("user_id", providerId)
      .maybeSingle();
    if (therapistProfileError) throw therapistProfileError;
    if (!therapistProfile) return [];
    providerRecordId = therapistProfile.id;
  }

  const serviceJoin = providerRole === "therapist"
    ? "service:therapist_services(service_name, price)"
    : "service:coach_services(title, price)";
  let query: any = supabase
    .from("bookings")
    .select(`*, ${serviceJoin}`)
    .eq(providerRole === "therapist" ? "therapist_id" as never : "coach_id", providerRecordId);

  if (start) query = query.gte("scheduled_at", start);
  if (end) query = query.lte("scheduled_at", end);

  const { data, error } = await query.order("scheduled_at", { ascending: true });
  if (error) throw error;

  const bookings = (data || []) as any[];
  const messageOfferIds = [...new Set(bookings.map((booking) => booking.message_offer_id).filter(Boolean))];
  const customOfferIds = [...new Set(bookings.map((booking) => booking.custom_offer_id).filter(Boolean))];
  const [messageOfferResult, customOfferResult] = await Promise.all([
    messageOfferIds.length
      ? supabase.from("message_offers").select("id,title,description,price").in("id", messageOfferIds)
      : Promise.resolve({ data: [], error: null }),
    customOfferIds.length
      ? supabase.from("custom_offers").select("id,title,description,price").in("id", customOfferIds)
      : Promise.resolve({ data: [], error: null }),
  ]);
  if (messageOfferResult.error) throw messageOfferResult.error;
  if (customOfferResult.error) throw customOfferResult.error;
  const offerById = new Map(
    [...(messageOfferResult.data || []), ...(customOfferResult.data || [])]
      .map((offer: any) => [offer.id, offer]),
  );
  const visibleBookings = bookings.filter((booking) => {
    const offerId = booking.message_offer_id || booking.custom_offer_id;
    return !offerId || ["confirmed", "completed"].includes((booking.status || "").toLowerCase());
  });
  const learnerIds = [...new Set(visibleBookings.map((booking) => booking.learner_id).filter(Boolean))];
  const { data: learners, error: learnersError } = learnerIds.length
    ? await supabase
        .from("profiles")
        .select("user_id, full_name, avatar_url")
        .in("user_id", learnerIds)
    : { data: [], error: null };
  if (learnersError) throw learnersError;

  const learnersByUserId = new Map(
    (learners || []).map((learner) => [learner.user_id, learner]),
  );

  return visibleBookings.map((booking) => {
    const linkedOffer = offerById.get(booking.message_offer_id || booking.custom_offer_id);
    return {
    ...booking,
    learner: learnersByUserId.get(booking.learner_id) ?? null,
    duration_minutes: booking.duration_minutes ?? booking.duration,
    meeting_url: booking.meeting_url ?? booking.meeting_link ?? null,
    service: booking.service
      ? {
          ...booking.service,
          title: booking.service.title ?? booking.service.service_name ?? "Session",
        }
      : booking.offer_title || linkedOffer
        ? {
            title: booking.offer_title || linkedOffer?.title || "Custom offer",
            description: booking.offer_description || linkedOffer?.description || null,
            price: Number(booking.offer_price ?? linkedOffer?.price) || 0,
          }
        : null,
    };
  }) as Booking[];
}

export function useProviderBookings(
  providerId: string | undefined,
  providerRole: ProviderRole = "coach"
): AsyncState<Booking[]> {
  return useAsync<Booking[]>(async () => {
    return loadProviderBookings(providerId, providerRole);
  }, [providerId, providerRole]);
}

// ── useTodayBookings ──────────────────────────────────────────────────────────
export function useTodayBookings(
  providerId: string | undefined,
  providerRole: ProviderRole = "coach"
): AsyncState<Booking[]> {
  return useAsync<Booking[]>(async () => {
    if (!providerId) return [];
    const today = new Date();
    const start = new Date(today.setHours(0, 0, 0, 0)).toISOString();
    const end = new Date(today.setHours(23, 59, 59, 999)).toISOString();
    return loadProviderBookings(providerId, providerRole, start, end);
  }, [providerId, providerRole]);
}

// ── useConversations ──────────────────────────────────────────────────────────
export function useConversations(userId: string | undefined): AsyncState<Conversation[]> {
  return useAsync<Conversation[]>(async () => {
    if (!userId) return [];
    const { data, error } = await supabase
      .from("messages")
      .select("conversation_id, sender_id, receiver_id, content, created_at, is_read")
      .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
      .order("created_at", { ascending: false });
    if (error) throw error;
    const grouped = new Map<string, {
      otherId: string;
      latestMessage: (typeof data)[number];
      unreadCount: number;
    }>();

    for (const message of data || []) {
      if (!message.conversation_id) continue;
      const existing = grouped.get(message.conversation_id);
      if (existing) {
        if (message.receiver_id === userId && !message.is_read) existing.unreadCount += 1;
        continue;
      }

      grouped.set(message.conversation_id, {
        otherId: message.sender_id === userId ? message.receiver_id : message.sender_id,
        latestMessage: message,
        unreadCount: message.receiver_id === userId && !message.is_read ? 1 : 0,
      });
    }

    const otherIds = [...new Set([...grouped.values()].map(({ otherId }) => otherId))];
    if (!otherIds.length) return [];

    const { data: profiles, error: profilesError } = await supabase
      .from("profiles")
      .select("user_id, full_name, avatar_url, email, role")
      .in("user_id", otherIds);
    if (profilesError) throw profilesError;

    const profileById = new Map((profiles || []).map((profile) => [profile.user_id, profile]));
    return [...grouped.entries()].map(([id, conversation]) => ({
      id,
      participant_ids: [userId, conversation.otherId],
      created_at: conversation.latestMessage.created_at,
      updated_at: conversation.latestMessage.created_at,
      last_message: conversation.latestMessage.content,
      other_user: profileById.get(conversation.otherId) || null,
      unread_count: conversation.unreadCount,
    }));
  }, [userId]);
}

// ── useMessages ───────────────────────────────────────────────────────────────
export function useMessages(conversationId: string | undefined): AsyncState<Message[]> {
  return useAsync<Message[]>(async () => {
    if (!conversationId) return [];
    const { data, error } = await supabase
      .from("messages")
      .select("*")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: true });
    if (error) throw error;
    return (data || []) as Message[];
  }, [conversationId]);
}

// ── useSendMessage ────────────────────────────────────────────────────────────
export async function sendMessage(senderId: string, receiverId: string, content: string, offerId?: string): Promise<void> {
  const trimmedContent = content.trim();
  const warning = getContactDetailWarning(getContactDetailTypes(trimmedContent));
  if (warning) throw new Error(warning);
  if (trimmedContent.length > 4000) {
    throw new Error("Messages must be 4,000 characters or fewer.");
  }
  if (!trimmedContent) throw new Error("Message cannot be empty.");
  if (senderId === receiverId) throw new Error("You can’t message yourself.");

  const conversationId = [senderId, receiverId].sort().join("_");
  const message: Database["public"]["Tables"]["messages"]["Insert"] & { offer_id?: string | null } = {
    conversation_id: conversationId,
    sender_id: senderId,
    receiver_id: receiverId,
    content: trimmedContent,
    is_read: false,
    message_type: offerId ? "custom_offer" : "text",
    created_at: new Date().toISOString(),
    ...(offerId ? { offer_id: offerId } : {}),
  };
  const { error } = await supabase.from("messages").insert(message);
  if (error) throw error;
}

// ── useTransactions ───────────────────────────────────────────────────────────
export function useTransactions(userId: string | undefined): AsyncState<Transaction[]> {
  return useAsync<Transaction[]>(async () => {
    if (!userId) return [];
    const { data, error } = await supabase
      .from("transactions")
      .select("*")
      .eq("user_id", userId)
      .order("created_at", { ascending: false })
      .limit(50);
    if (error) throw error;
    return (data || []) as Transaction[];
  }, [userId]);
}

export function useWalletLedger(
  userId: string | undefined,
  accessToken: string | undefined
): AsyncState<WalletLedgerEntry[]> {
  return useAsync<WalletLedgerEntry[]>(async () => {
    if (!userId) return [];
    if (!accessToken) throw new Error("Please sign in again to view wallet activity.");
    const response = await fetch(buildBackendUrl(`/api/wallet/${encodeURIComponent(userId)}/ledger`), {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const data: unknown = await response.json();
    if (!response.ok) {
      const message = typeof data === "object" && data !== null && "error" in data
        ? String(data.error)
        : "Could not load wallet activity.";
      throw new Error(message);
    }
    if (!Array.isArray(data)) throw new Error("Wallet activity response was invalid.");
    return data as WalletLedgerEntry[];
  }, [userId, accessToken]);
}

// ── useBankAccounts ───────────────────────────────────────────────────────────
export function useBankAccounts(userId: string | undefined): AsyncState<BankAccount[]> {
  return useAsync<BankAccount[]>(async () => {
    if (!userId) return [];
    const { data, error } = await supabase
      .from("bank_accounts")
      .select("*")
      .eq("user_id", userId)
      .order("is_default", { ascending: false });
    if (error) throw error;
    return (data || []) as BankAccount[];
  }, [userId]);
}

// ── useProfile ────────────────────────────────────────────────────────────────
export interface ProviderProfile {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  email: string | null;
  bio: string | null;
  phone: string | null;
  country: string | null;
  role: string | null;
  is_verified: boolean | null;
  onboarding_completed: boolean | null;
}

export function useProfile(userId: string | undefined): AsyncState<ProviderProfile> {
  return useAsync<ProviderProfile>(async () => {
    if (!userId) return null;
    const { data, error } = await supabase
      .from("profiles")
      .select("user_id, full_name, avatar_url, email, bio, phone, country, role, is_verified, onboarding_completed")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw error;
    return data as ProviderProfile | null;
  }, [userId]);
}

// ── updateProfile ─────────────────────────────────────────────────────────────
export async function updateProfile(userId: string, updates: Partial<ProviderProfile>): Promise<void> {
  const { error } = await supabase
    .from("profiles")
    .update({ ...updates, updated_at: new Date().toISOString() } as any)
    .eq("user_id", userId);
  if (error) throw error;
}

// ── Stripe Connect: get status + balances ────────────────────────────────────
export interface StripeConnectStatus {
  connected: boolean;
  accountId?: string;
  payouts_enabled: boolean;
  details_submitted: boolean;
  charges_enabled: boolean;
  onboardingComplete: boolean;
  canWithdraw: boolean;
  availableBalance: number;
  pendingBalance: number;
  balance: number;
  requirements?: { currently_due: string[]; eventually_due: string[] };
}

export async function getStripeConnectStatus(userId: string, accessToken: string): Promise<StripeConnectStatus | null> {
  const res = await fetch(`${BACKEND}/api/stripe-connect/status/${userId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return null;
  return res.json();
}

// ── Stripe Connect: setup account + get onboarding link ──────────────────────
export async function setupStripeConnect(
  userId: string,
  email: string,
  role: string,
  accessToken: string
): Promise<{ onboardingUrl?: string; accountId: string; needsOnboarding: boolean }> {
  const res = await fetch(`${BACKEND}/api/stripe-connect/setup`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ userId, email, role, country: "US" }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || "Setup failed");
  return json;
}

// ── Stripe Connect: withdraw ──────────────────────────────────────────────────
export async function requestStripeWithdrawal(
  userId: string,
  amount: number,
  role: string,
  accessToken: string
): Promise<{ withdrawalId: string; transferId: string; estimatedArrival: string }> {
  const res = await fetch(`${BACKEND}/api/stripe-connect/withdraw`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ userId, amount, role }),
  });
  const json = await res.json();
  if (!res.ok) throw new Error(json.message || "Withdrawal failed");
  return json;
}

// ── Stripe Connect: withdrawal history ───────────────────────────────────────
export interface WithdrawalRecord {
  id: string;
  amount: number;
  status: string;
  stripe_transfer_id?: string;
  requested_at: string;
  processed_at?: string;
  completed_at?: string;
  failure_reason?: string;
  currency: string;
}

export async function getWithdrawalHistory(userId: string, accessToken: string): Promise<WithdrawalRecord[]> {
  const res = await fetch(`${BACKEND}/api/stripe-connect/withdrawals/${userId}`, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) return [];
  return res.json();
}

// ── Stripe Connect: dashboard link ───────────────────────────────────────────
export async function getStripeDashboardLink(userId: string, accessToken: string): Promise<string | null> {
  const res = await fetch(`${BACKEND}/api/stripe-connect/dashboard-link`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ userId }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  return json.dashboardUrl || null;
}

// ── withdraw (via wallet backend — legacy) ────────────────────────────────────
export async function requestWithdrawal(userId: string, amount: number): Promise<void> {
  const res = await fetch(`${BACKEND}/api/wallet/withdraw`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ user_id: userId, amount }),
  });
  if (!res.ok) {
    const json = await res.json().catch(() => ({}));
    throw new Error(json.error || "Withdrawal failed");
  }
}

// ── getWalletFromBackend ──────────────────────────────────────────────────────
export async function getWalletFromBackend(userId: string): Promise<Wallet | null> {
  const res = await fetch(`${BACKEND}/api/wallet/${userId}`);
  if (!res.ok) return null;
  return res.json();
}

// ── useWithdrawalHistory ──────────────────────────────────────────────────────
export function useWithdrawalHistory(userId: string | undefined, accessToken: string | undefined): AsyncState<WithdrawalRecord[]> {
  return useAsync<WithdrawalRecord[]>(async () => {
    if (!userId || !accessToken) return [];
    return getWithdrawalHistory(userId, accessToken);
  }, [userId, accessToken]);
}

// ── useStripeConnectStatus ────────────────────────────────────────────────────
export function useStripeConnectStatus(userId: string | undefined, accessToken: string | undefined): AsyncState<StripeConnectStatus> {
  return useAsync<StripeConnectStatus>(async () => {
    if (!userId || !accessToken) return null;
    return getStripeConnectStatus(userId, accessToken);
  }, [userId, accessToken]);
}

// ── formatCurrency ────────────────────────────────────────────────────────────
export function fmt(amount: number, currency = "USD"): string {
  return new Intl.NumberFormat("en-US", { style: "currency", currency }).format(amount);
}

// ── formatDate ────────────────────────────────────────────────────────────────
export function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}
export function fmtDateTime(iso: string): string {
  return `${fmtDate(iso)}, ${fmtTime(iso)}`;
}

// ── isToday ───────────────────────────────────────────────────────────────────
export function isToday(iso: string): boolean {
  const d = new Date(iso);
  const n = new Date();
  return d.getDate() === n.getDate() && d.getMonth() === n.getMonth() && d.getFullYear() === n.getFullYear();
}

// ── getInitials ───────────────────────────────────────────────────────────────
export function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  return name.split(" ").map(n => n[0]).join("").toUpperCase().slice(0, 2);
}

// ── booking status badge ──────────────────────────────────────────────────────
export function bookingStatusBadge(status: string | null): { bg: string; text: string; label: string } {
  switch ((status || "pending").toLowerCase()) {
    case "confirmed": return { bg: "#EFF6FF", text: "#1E40AF", label: "Confirmed" };
    case "completed": return { bg: "#F0FDF4", text: "#166534", label: "Completed" };
    case "cancelled": return { bg: "#FEF2F2", text: "#991B1B", label: "Cancelled" };
    case "pending": return { bg: "#FEF3C7", text: "#92400E", label: "Pending" };
    default: return { bg: "#F3F4F6", text: "#374151", label: status || "Unknown" };
  }
}

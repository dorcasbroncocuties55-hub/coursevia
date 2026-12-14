import { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  CreditCard,
  LoaderCircle,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import {
  cancelLearnerSubscription,
  getCurrentLearnerSubscription,
  getLearnerSubscriptionPlans,
  initializeLearnerSubscription,
  type CurrentSubscription,
  type LearnerSubscriptionPlan,
  type SubscriptionPlanSummary,
} from "@/lib/subscriptionBilling";
import { pricingPlans } from "@/lib/pricingRules";
import { supabase } from "@/integrations/supabase/client";
import "./LearnerSubscription.css";

type PreferenceKey = "email_notifications" | "sms_alerts" | "marketing_emails" | "session_reminders";
type NotificationPreferences = Record<PreferenceKey, boolean>;

const defaultPreferences: NotificationPreferences = {
  email_notifications: true,
  sms_alerts: false,
  marketing_emails: false,
  session_reminders: true,
};

const preferenceOptions: Array<{
  key: PreferenceKey;
  title: string;
  description: string;
}> = [
  {
    key: "email_notifications",
    title: "Email notifications",
    description: "Product announcements and important account updates.",
  },
  {
    key: "sms_alerts",
    title: "SMS alerts",
    description: "Text alerts for changes to your booked sessions.",
  },
  {
    key: "marketing_emails",
    title: "Marketing emails",
    description: "Offers and product news from Coursevia.",
  },
  {
    key: "session_reminders",
    title: "Session reminders",
    description: "Email reminders before your booked sessions.",
  },
];

function formatDate(value: string | null | undefined) {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function getPlanCode(subscription: CurrentSubscription | null): string {
  const status = String(subscription?.status || "").toLowerCase();
  if (status !== "active" || (subscription?.ends_at && new Date(subscription.ends_at) <= new Date())) {
    return "free";
  }
  return String(subscription.plan_code || subscription.plan || "free").toLowerCase();
}

function getPlanPriceLabel(plan: SubscriptionPlanSummary) {
  if (plan.priceLabel) return plan.priceLabel;
  if (!Number.isFinite(plan.price) || !plan.currency) return null;
  return new Intl.NumberFormat("en", {
    style: "currency",
    currency: plan.currency.toUpperCase(),
    maximumFractionDigits: 2,
  }).format(plan.price);
}

function getPlanIntervalLabel(plan: SubscriptionPlanSummary) {
  return plan.intervalLabel || (plan.code === "yearly" ? "/year" : "/month");
}

export default function LearnerSubscription() {
  const { user } = useAuth();
  const [plans, setPlans] = useState<SubscriptionPlanSummary[]>([]);
  const [subscription, setSubscription] = useState<CurrentSubscription | null>(null);
  const [loadingPlans, setLoadingPlans] = useState(true);
  const [loadingSubscription, setLoadingSubscription] = useState(true);
  const [plansError, setPlansError] = useState("");
  const [subscriptionError, setSubscriptionError] = useState("");
  const [preferences, setPreferences] = useState<NotificationPreferences | null>(null);
  const [loadingPreferences, setLoadingPreferences] = useState(true);
  const [preferencesError, setPreferencesError] = useState("");
  const [savingPreference, setSavingPreference] = useState<PreferenceKey | null>(null);
  const [showCancelConfirmation, setShowCancelConfirmation] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [checkoutPlan, setCheckoutPlan] = useState<LearnerSubscriptionPlan | null>(null);

  useEffect(() => {
    let active = true;
    getLearnerSubscriptionPlans()
      .then((result) => {
        if (active) setPlans(result);
      })
      .catch((error) => {
        if (active) setPlansError(error instanceof Error ? error.message : "Could not load subscription plans.");
      })
      .finally(() => {
        if (active) setLoadingPlans(false);
      });

    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!user?.id) {
      setLoadingSubscription(false);
      return;
    }

    let active = true;
    getCurrentLearnerSubscription(user.id)
      .then((result) => {
        if (active) setSubscription(result);
      })
      .catch((error) => {
        if (active) setSubscriptionError(error instanceof Error ? error.message : "Could not load your subscription.");
      })
      .finally(() => {
        if (active) setLoadingSubscription(false);
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) {
      setLoadingPreferences(false);
      return;
    }

    let active = true;
    const loadPreferences = async () => {
      const { data, error } = await supabase
        .from("learner_notification_preferences")
        .select("email_notifications, sms_alerts, marketing_emails, session_reminders")
        .eq("user_id", user.id)
        .maybeSingle();

      if (error) throw error;
      if (data) {
        if (active) setPreferences(data);
        return;
      }

      const { data: created, error: insertError } = await supabase
        .from("learner_notification_preferences")
        .insert({ user_id: user.id, ...defaultPreferences })
        .select("email_notifications, sms_alerts, marketing_emails, session_reminders")
        .single();
      if (insertError) throw insertError;
      if (active) setPreferences(created);
    };

    loadPreferences()
      .catch((error) => {
        if (active) setPreferencesError(error instanceof Error ? error.message : "Could not load notification settings.");
      })
      .finally(() => {
        if (active) setLoadingPreferences(false);
      });

    return () => {
      active = false;
    };
  }, [user?.id]);

  const activePlanCode = getPlanCode(subscription);
  const activePaidPlan = plans.find((plan) => plan.code === activePlanCode) || null;
  const freePlan = pricingPlans.find((plan) => plan.id === "free");
  const displayedPlans = useMemo(() => plans, [plans]);
  const endsAt = formatDate(subscription?.ends_at);
  const scheduledForCancellation = Boolean(subscription?.cancel_at_period_end);
  const billingStatus = String(subscription?.status || "").toLowerCase();
  const hasActiveSubscription = activePlanCode !== "free" && billingStatus === "active";
  const currentPlanName = activePlanCode === "free"
    ? freePlan?.name || "Starter"
    : activePaidPlan?.name || "Learner membership";
  const currentPlanPrice = activePlanCode === "free"
    ? "$0"
    : activePaidPlan
      ? getPlanPriceLabel(activePaidPlan)
      : null;
  const currentPlanInterval = activePlanCode === "free"
    ? "/forever"
    : activePaidPlan
      ? getPlanIntervalLabel(activePaidPlan)
      : "";
  const currentBenefits: string[] = activePlanCode === "free"
    ? freePlan?.benefits || []
    : activePaidPlan?.benefits || [];

  const handlePreferenceChange = async (key: PreferenceKey) => {
    if (!user?.id || !preferences || savingPreference) return;
    const nextValue = !preferences[key];
    setSavingPreference(key);
    setPreferencesError("");
    try {
      const { data, error } = await supabase
        .from("learner_notification_preferences")
        .update({ [key]: nextValue, updated_at: new Date().toISOString() })
        .eq("user_id", user.id)
        .select("email_notifications, sms_alerts, marketing_emails, session_reminders")
        .single();
      if (error) throw error;
      setPreferences(data);
    } catch (error) {
      const message = error instanceof Error ? error.message : "Could not save your notification setting.";
      setPreferencesError(message);
      toast.error(message);
    } finally {
      setSavingPreference(null);
    }
  };

  const handleCancel = async () => {
    if (!user?.id) return;
    setCancelling(true);
    try {
      await cancelLearnerSubscription(user.id);
      setSubscription((current) => current
        ? { ...current, cancel_at_period_end: true, cancelled_at: new Date().toISOString() }
        : current);
      setShowCancelConfirmation(false);
      toast.success("Your subscription is set to end at the close of this billing period.");
    } catch (error) {
      const message = error instanceof Error ? error.message : "Your subscription could not be cancelled.";
      toast.error(message);
    } finally {
      setCancelling(false);
    }
  };

  const handleChoosePlan = async (planCode: LearnerSubscriptionPlan) => {
    if (!user?.id || !user.email || checkoutPlan) return;
    setCheckoutPlan(planCode);
    try {
      const checkout = await initializeLearnerSubscription(user.email, user.id, planCode);
      const redirectUrl = checkout.authorization_url || checkout.redirect_url;
      if (!redirectUrl) throw new Error("The billing service did not return a checkout link.");
      window.location.assign(redirectUrl);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not start subscription checkout.");
      setCheckoutPlan(null);
    }
  };

  return (
    <DashboardLayout role="learner">
      <main className="learner-subscription">
        <div className="learner-subscription__content">
          <header className="learner-subscription__heading">
            <h1>Subscription &amp; Plan</h1>
            <p>Review your membership, compare available plans, and manage notification preferences.</p>
          </header>

          <section className="learner-subscription__current" aria-labelledby="current-plan-heading">
            {loadingSubscription || loadingPlans ? (
              <div className="learner-subscription__loading" role="status">
                <LoaderCircle className="animate-spin" size={24} />
                <span>Loading your plan…</span>
              </div>
            ) : subscriptionError ? (
              <div className="learner-subscription__state learner-subscription__state--error" role="alert">
                <AlertTriangle size={20} />
                <span>Couldn’t load your subscription: {subscriptionError}</span>
              </div>
            ) : (
              <>
                <div className="learner-subscription__current-info">
                  <div className="learner-subscription__current-title">
                    <h2 id="current-plan-heading">{currentPlanName}</h2>
                    <span className={`learner-subscription__status${scheduledForCancellation ? " learner-subscription__status--ending" : ""}`}>
                      {hasActiveSubscription ? (scheduledForCancellation ? "ENDING" : "ACTIVE") : "STARTER"}
                    </span>
                  </div>
                  <p>
                    {hasActiveSubscription
                      ? scheduledForCancellation
                        ? `Your membership remains active until ${endsAt || "the end of your billing period"}.`
                        : endsAt
                          ? `Your next billing date is ${endsAt}.`
                          : "Your paid membership is active."
                      : "You’re currently on the free Starter plan."}
                  </p>
                  {subscription?.provider_name && hasActiveSubscription && (
                    <span className="learner-subscription__provider">Billed through {subscription.provider_name}</span>
                  )}
                </div>

                <div className="learner-subscription__current-price">
                  <strong>{currentPlanPrice || "—"}</strong>
                  <span>{currentPlanInterval}</span>
                </div>

                <div className="learner-subscription__included">
                  <h3>Included with {activePlanCode === "free" ? "Starter" : "your plan"}</h3>
                  {currentBenefits.length ? (
                    <ul>
                      {currentBenefits.map((benefit) => (
                        <li key={benefit}><CheckCircle2 size={18} />{benefit}</li>
                      ))}
                    </ul>
                  ) : (
                    <p className="learner-subscription__muted">Plan benefits are not available right now.</p>
                  )}
                </div>
              </>
            )}
          </section>

          <section className="learner-subscription__comparison" aria-labelledby="plan-comparison-title">
            <h2 id="plan-comparison-title">Compare available plans</h2>
            {plansError ? (
              <div className="learner-subscription__state learner-subscription__state--error" role="alert">
                <AlertTriangle size={20} />
                <span>Couldn’t load available plans: {plansError}</span>
              </div>
            ) : loadingPlans ? (
              <div className="learner-subscription__loading learner-subscription__loading--compact" role="status">
                <LoaderCircle className="animate-spin" size={21} />
                <span>Loading plans…</span>
              </div>
            ) : (
              <div className="learner-subscription__plan-grid">
                <article className={`learner-subscription__plan-card${activePlanCode === "free" ? " learner-subscription__plan-card--current" : ""}`}>
                  <h3>{freePlan?.name || "Starter"}</h3>
                  <div className="learner-subscription__plan-price">
                    <strong>$0</strong><span>/forever</span>
                  </div>
                  <ul>
                    {freePlan?.benefits.map((benefit) => (
                      <li key={benefit}><Check size={15} />{benefit}</li>
                    ))}
                  </ul>
                  <button type="button" disabled className="learner-subscription__plan-button">
                    {activePlanCode === "free" ? "Current plan" : "Free plan"}
                  </button>
                </article>

                {displayedPlans.map((plan) => {
                  const isCurrent = activePlanCode === plan.code && hasActiveSubscription;
                  const isEnding = isCurrent && scheduledForCancellation;
                  return (
                    <article
                      key={plan.code}
                      className={`learner-subscription__plan-card${plan.featured ? " learner-subscription__plan-card--featured" : ""}${isCurrent ? " learner-subscription__plan-card--current" : ""}`}
                    >
                      {plan.featured && <span className="learner-subscription__popular">Popular</span>}
                      <h3>{plan.name}</h3>
                      <div className="learner-subscription__plan-price">
                        <strong>{getPlanPriceLabel(plan) || "—"}</strong><span>{getPlanIntervalLabel(plan)}</span>
                      </div>
                      <ul>
                        {plan.benefits.map((benefit) => (
                          <li key={benefit}><Check size={15} />{benefit}</li>
                        ))}
                      </ul>
                      <button
                        type="button"
                        disabled={isCurrent || Boolean(checkoutPlan) || !getPlanPriceLabel(plan)}
                        onClick={() => void handleChoosePlan(plan.code)}
                        className={`learner-subscription__plan-button${isCurrent ? " learner-subscription__plan-button--current" : ""}`}
                      >
                        {checkoutPlan === plan.code
                          ? <><LoaderCircle size={16} className="animate-spin" /> Opening checkout…</>
                          : isEnding
                            ? `Ends ${endsAt || "this period"}`
                            : isCurrent
                              ? "Current plan"
                              : `Choose ${plan.code === "yearly" ? "yearly" : "monthly"}`}
                      </button>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <div className="learner-subscription__settings-grid">
            <section className="learner-subscription__settings-card" aria-labelledby="notification-settings-title">
              <div className="learner-subscription__card-heading">
                <div>
                  <h2 id="notification-settings-title">Notification settings</h2>
                  <p>Choose which account updates you want to receive.</p>
                </div>
                <ShieldCheck size={19} />
              </div>

              {preferencesError && (
                <div className="learner-subscription__inline-error" role="alert">
                  Couldn’t load or save preferences: {preferencesError}
                </div>
              )}
              {loadingPreferences ? (
                <div className="learner-subscription__loading learner-subscription__loading--compact" role="status">
                  <LoaderCircle className="animate-spin" size={20} />
                  <span>Loading notification settings…</span>
                </div>
              ) : preferences ? (
                <div className="learner-subscription__preference-list">
                  {preferenceOptions.map((option) => (
                    <label className="learner-subscription__preference" key={option.key}>
                      <span>
                        <strong>{option.title}</strong>
                        <small>{option.description}</small>
                      </span>
                      <input
                        type="checkbox"
                        checked={preferences[option.key]}
                        disabled={Boolean(savingPreference)}
                        onChange={() => void handlePreferenceChange(option.key)}
                        aria-label={option.title}
                      />
                    </label>
                  ))}
                </div>
              ) : (
                <div className="learner-subscription__state learner-subscription__state--error" role="alert">
                  <AlertTriangle size={19} />
                  <span>Notification preferences are unavailable until the database migration is applied.</span>
                </div>
              )}
            </section>

            <section className="learner-subscription__danger-card" aria-labelledby="cancel-subscription-title">
              <div className="learner-subscription__card-heading">
                <div>
                  <h2 id="cancel-subscription-title">Subscription cancellation</h2>
                  <p>Manage your recurring membership.</p>
                </div>
                <AlertTriangle size={19} />
              </div>
              {hasActiveSubscription ? (
                scheduledForCancellation ? (
                  <div className="learner-subscription__ending-note">
                    Your membership is scheduled to end{endsAt ? ` on ${endsAt}` : " at the end of this billing period"}.
                    You’ll keep access until then.
                  </div>
                ) : (
                  <>
                    <p className="learner-subscription__danger-copy">
                      Cancellation takes effect at the end of your current billing period. Your membership benefits remain available until then.
                    </p>
                    <button
                      type="button"
                      className="learner-subscription__cancel-button"
                      onClick={() => setShowCancelConfirmation(true)}
                    >
                      Cancel subscription
                    </button>
                  </>
                )
              ) : (
                <p className="learner-subscription__danger-copy">
                  You don’t have an active recurring subscription to cancel.
                </p>
              )}
            </section>
          </div>
        </div>
      </main>

      {showCancelConfirmation && (
        <div className="learner-subscription__dialog-backdrop" role="presentation">
          <section className="learner-subscription__dialog" role="dialog" aria-modal="true" aria-labelledby="cancel-confirm-title">
            <button
              type="button"
              className="learner-subscription__dialog-close"
              aria-label="Close cancellation dialog"
              onClick={() => setShowCancelConfirmation(false)}
              disabled={cancelling}
            >
              <X size={19} />
            </button>
            <span className="learner-subscription__dialog-icon"><CreditCard size={22} /></span>
            <h2 id="cancel-confirm-title">Cancel your subscription?</h2>
            <p>
              Your plan stays active until {endsAt || "the end of your current billing period"}. After that, your account returns to the free Starter plan.
            </p>
            <div className="learner-subscription__dialog-actions">
              <button type="button" onClick={() => setShowCancelConfirmation(false)} disabled={cancelling}>
                Keep my plan
              </button>
              <button type="button" className="learner-subscription__dialog-confirm" onClick={() => void handleCancel()} disabled={cancelling}>
                {cancelling ? <><LoaderCircle size={16} className="animate-spin" /> Cancelling…</> : "Confirm cancellation"}
              </button>
            </div>
          </section>
        </div>
      )}
    </DashboardLayout>
  );
}

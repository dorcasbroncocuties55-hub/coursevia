import { useEffect, useState, type FormEvent } from "react";
import { useNavigate } from "react-router-dom";
import {
  CardCvcElement,
  CardExpiryElement,
  CardNumberElement,
  useElements,
  useStripe,
} from "@stripe/react-stripe-js";
import { ArrowLeft, Check, CreditCard, Loader2, Plus, ShieldCheck, Star, Trash2 } from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import {
  deletePaymentMethod,
  listPaymentMethods,
  savePaymentMethod,
  setDefaultPaymentMethod,
  type PaymentMethod,
} from "@/lib/stripeLearnerApi";
import "./LearnerPaymentMethods.css";

type PaymentPage = "list" | "add" | "edit" | "success";
type StripeElementProps = { options: { style: { base: Record<string, string> } } };

const stripeElementOptions: StripeElementProps["options"] = {
  style: {
    base: {
      color: "#152033",
      fontFamily: "Inter, sans-serif",
      fontSize: "14px",
      "::placeholder": "#8793a7",
    },
  },
};

function displayBrand(brand: string) {
  return brand ? brand.charAt(0).toUpperCase() + brand.slice(1) : "Card";
}

function PaymentMethodRow({
  method,
  loading,
  onSetDefault,
  onEdit,
  onRemove,
}: {
  method: PaymentMethod;
  loading: boolean;
  onSetDefault: () => void;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <article className="payment-method-row">
      <div className="payment-method-info">
        <div className="payment-brand-mark" aria-hidden="true">
          {displayBrand(method.brand)}
        </div>
        <div className="payment-method-copy">
          <div className="payment-method-title">
            <strong>{displayBrand(method.brand)} ending in {method.last4}</strong>
            {method.is_default && <span className="payment-default-badge">Default</span>}
          </div>
          <span className="payment-method-expiry">
            Expires {String(method.exp_month).padStart(2, "0")}/{method.exp_year}
          </span>
          {method.cardholder_name && <span className="payment-method-holder">{method.cardholder_name}</span>}
        </div>
      </div>

      <div className="payment-method-actions">
        {!method.is_default && (
          <button className="payment-button payment-button-secondary" onClick={onSetDefault} disabled={loading}>
            {loading ? <Loader2 className="payment-spinner" size={15} /> : <Star size={15} />}
            <span>Set as default</span>
          </button>
        )}
        <button className="payment-button payment-button-secondary" onClick={onEdit} disabled={loading}>
          Edit
        </button>
        <button className="payment-button payment-button-remove" onClick={onRemove} disabled={loading}>
          {loading ? <Loader2 className="payment-spinner" size={15} /> : <Trash2 size={15} />}
          <span>Remove</span>
        </button>
      </div>
    </article>
  );
}

function PaymentMethodForm({
  mode,
  method,
  initialName,
  onCancel,
  onSaved,
}: {
  mode: "add" | "edit";
  method?: PaymentMethod;
  initialName: string;
  onCancel: () => void;
  onSaved: (message: string) => void;
}) {
  const { user } = useAuth();
  const stripe = useStripe();
  const elements = useElements();
  const [name, setName] = useState(method?.cardholder_name || initialName);
  const [postalCode, setPostalCode] = useState("");
  const [isDefault, setIsDefault] = useState(method?.is_default ?? false);
  const [saving, setSaving] = useState(false);

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!stripe || !elements || !user?.id) {
      toast.error("Payment form is still loading. Please try again.");
      return;
    }
    if (!name.trim() || !postalCode.trim()) {
      toast.error("Enter the name on the card and billing ZIP or postal code.");
      return;
    }

    const cardNumber = elements.getElement(CardNumberElement);
    if (!cardNumber) {
      toast.error("Card input is unavailable. Please reload and try again.");
      return;
    }

    setSaving(true);
    try {
      const { error, paymentMethod: createdMethod } = await stripe.createPaymentMethod({
        type: "card",
        card: cardNumber,
        billing_details: {
          name: name.trim(),
          address: { postal_code: postalCode.trim() },
        },
      });
      if (error) throw new Error(error.message);
      if (!createdMethod) throw new Error("Stripe did not return a payment method.");

      await savePaymentMethod(user.id, createdMethod.id, isDefault);
      if (mode === "edit" && method) {
        try {
          await deletePaymentMethod(user.id, method.id);
        } catch (error) {
          console.error("New card saved, but the previous card could not be removed:", error);
          onSaved("Your new card was saved, but the previous card could not be removed. You can remove it from the list.");
          return;
        }
      }

      onSaved(mode === "edit" ? "Payment method updated" : "Payment method added");
    } catch (error) {
      console.error(`Error ${mode === "edit" ? "updating" : "adding"} payment method:`, error);
      toast.error(error instanceof Error ? error.message : "Could not save your payment method.");
    } finally {
      setSaving(false);
    }
  };

  const elementClass = "payment-stripe-element";

  return (
    <section className="payment-form-card">
      <div className="payment-form-heading">
        <h2>Card details</h2>
        <p>Enter the details exactly as they appear on your card.</p>
      </div>
      {mode === "edit" && method && (
        <div className="payment-current-card">
          <CreditCard size={18} />
          <span>Current card: {displayBrand(method.brand)} ending in {method.last4}</span>
        </div>
      )}

      <form className="payment-form" onSubmit={handleSubmit}>
        <label className="payment-field">
          <span>Name on card</span>
          <input
            autoComplete="cc-name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>

        <label className="payment-field">
          <span>{mode === "edit" ? "New card number" : "Card number"}</span>
          <div className={elementClass}>
            <CardNumberElement options={stripeElementOptions} />
          </div>
        </label>

        <div className="payment-form-split">
          <label className="payment-field">
            <span>Expiry date</span>
            <div className={elementClass}>
              <CardExpiryElement options={stripeElementOptions} />
            </div>
          </label>
          <label className="payment-field">
            <span>Security code</span>
            <div className={elementClass}>
              <CardCvcElement options={stripeElementOptions} />
            </div>
          </label>
        </div>

        <label className="payment-field">
          <span>Billing ZIP or postal code</span>
          <input
            autoComplete="postal-code"
            value={postalCode}
            onChange={(event) => setPostalCode(event.target.value)}
            required
          />
        </label>

        <label className="payment-default-option">
          {method?.is_default ? (
            <>
              <Check size={18} aria-hidden="true" />
              <span>This is your default payment method</span>
            </>
          ) : (
            <>
              <input
                type="checkbox"
                checked={isDefault}
                onChange={(event) => setIsDefault(event.target.checked)}
              />
              <span>Set as my default payment method</span>
            </>
          )}
        </label>

        <div className="payment-form-actions">
          <button className="payment-button payment-button-primary" type="submit" disabled={saving || !stripe}>
            {saving ? <Loader2 className="payment-spinner" size={16} /> : <Check size={16} />}
            {saving ? "Saving..." : mode === "edit" ? "Save changes" : "Save payment method"}
          </button>
          <button className="payment-button payment-button-secondary" type="button" onClick={onCancel} disabled={saving}>
            Cancel
          </button>
        </div>
        <p className="payment-secure-note"><ShieldCheck size={14} /> Your card details are encrypted and securely stored.</p>
      </form>
    </section>
  );
}

export default function LearnerPaymentMethods() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [methods, setMethods] = useState<PaymentMethod[]>([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState<string | null>(null);
  const [page, setPage] = useState<PaymentPage>("list");
  const [editingMethod, setEditingMethod] = useState<PaymentMethod | undefined>();
  const [successMessage, setSuccessMessage] = useState("");

  const fetchMethods = async () => {
    if (!user?.id) {
      setMethods([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      setMethods(await listPaymentMethods(user.id));
    } catch (error) {
      console.error("Error fetching payment methods:", error);
      toast.error("Failed to load payment methods.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchMethods();
  }, [user?.id]);

  const handleSetDefault = async (methodId: string) => {
    if (!user?.id) return;
    setActionLoading(methodId);
    try {
      await setDefaultPaymentMethod(user.id, methodId);
      await fetchMethods();
      toast.success("Default payment method updated.");
    } catch (error) {
      console.error("Error setting default payment method:", error);
      toast.error(error instanceof Error ? error.message : "Failed to set default.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleRemove = async (method: PaymentMethod) => {
    if (!user?.id || !window.confirm(`Remove the ${displayBrand(method.brand)} card ending in ${method.last4}?`)) return;
    setActionLoading(method.id);
    try {
      await deletePaymentMethod(user.id, method.id);
      await fetchMethods();
      toast.success("Payment method removed.");
    } catch (error) {
      console.error("Error removing payment method:", error);
      toast.error(error instanceof Error ? error.message : "Failed to remove payment method.");
    } finally {
      setActionLoading(null);
    }
  };

  const handleSaved = async (message: string) => {
    await fetchMethods();
    setSuccessMessage(message);
    setEditingMethod(undefined);
    setPage("success");
  };

  const fullName = user?.user_metadata?.full_name || user?.user_metadata?.name || "";
  const formMode = page === "edit" ? "edit" : "add";

  return (
    <DashboardLayout role="learner">
      <main className="payment-page">
        <div className="payment-page-inner">
          {page === "list" || page === "success" ? (
            <>
              <header className="payment-page-header">
                <div>
                  <h1>Payment Methods</h1>
                  <p>Manage your saved payment methods and billing preferences.</p>
                </div>
                <button className="payment-button payment-button-primary payment-add-button" onClick={() => setPage("add")}>
                  <Plus size={16} />
                  Add payment method
                </button>
              </header>

              {page === "success" && (
                <div className="payment-success-banner" role="status">
                  <Check size={22} />
                  <div>
                    <strong>{successMessage}</strong>
                    <span>Your card has been saved securely and is ready to use.</span>
                  </div>
                </div>
              )}

              {page === "list" && (
                <nav className="payment-tabs" aria-label="Payment sections">
                  <button className="payment-tab payment-tab-active" type="button">Payment methods</button>
                  <button className="payment-tab" type="button" onClick={() => navigate("/dashboard/payments")}>
                    Payment history
                  </button>
                </nav>
              )}

              <section className="payment-methods-section">
                <div className="payment-section-heading">
                  <h2>Saved payment methods</h2>
                  {page === "list" && <p>Choose how you pay for your subscription and purchases.</p>}
                </div>

                {loading ? (
                  <div className="payment-loading"><Loader2 className="payment-spinner" size={28} /> Loading payment methods…</div>
                ) : methods.length > 0 ? (
                  <div className="payment-method-list">
                    {methods.map((method) => (
                      <PaymentMethodRow
                        key={method.id}
                        method={method}
                        loading={actionLoading === method.id}
                        onSetDefault={() => void handleSetDefault(method.id)}
                        onEdit={() => { setEditingMethod(method); setPage("edit"); }}
                        onRemove={() => void handleRemove(method)}
                      />
                    ))}
                  </div>
                ) : (
                  <div className="payment-empty-state">
                    <CreditCard size={30} />
                    <strong>No saved payment methods</strong>
                    <span>Add a card to use for subscriptions and purchases.</span>
                    <button className="payment-button payment-button-primary" onClick={() => setPage("add")}>
                      <Plus size={16} /> Add payment method
                    </button>
                  </div>
                )}
              </section>

              {page === "success" ? (
                <button className="payment-button payment-button-primary payment-back-button" onClick={() => setPage("list")}>
                  Back to payment methods
                </button>
              ) : (
                <div className="payment-security-panel">
                  <ShieldCheck size={20} />
                  <div>
                    <strong>Your payments are secure</strong>
                    <span>Your payment details are encrypted and securely stored. Your default method is used for subscription renewals.</span>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <header className="payment-form-page-header">
                <h1>{formMode === "edit" ? "Edit payment method" : "Add payment method"}</h1>
                <p>
                  {formMode === "edit" && editingMethod
                    ? `Update the billing details for ${displayBrand(editingMethod.brand)} ending in ${editingMethod.last4}.`
                    : "Add a card to use for subscriptions and purchases."}
                </p>
                <button
                  className="payment-back-link"
                  type="button"
                  onClick={() => { setEditingMethod(undefined); setPage("list"); }}
                >
                  <ArrowLeft size={16} /> Back to payment methods
                </button>
              </header>
              <PaymentMethodForm
                mode={formMode}
                method={editingMethod}
                initialName={fullName}
                onCancel={() => { setEditingMethod(undefined); setPage("list"); }}
                onSaved={(message) => void handleSaved(message)}
              />
            </>
          )}
        </div>
      </main>
    </DashboardLayout>
  );
}

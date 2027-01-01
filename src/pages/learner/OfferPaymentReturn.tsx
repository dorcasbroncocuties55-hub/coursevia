import { useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, LoaderCircle, TriangleAlert } from "lucide-react";
import { cancelMessageOfferPayment, completeMessageOfferPayment } from "@/lib/api/messageOffers";

type PaymentState = "loading" | "success" | "cancelled" | "error";

export default function OfferPaymentReturn() {
  const [searchParams] = useSearchParams();
  const [state, setState] = useState<PaymentState>("loading");
  const [message, setMessage] = useState("");
  const [bookingId, setBookingId] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    const checkoutSessionId = searchParams.get("session_id");
    const paymentIntentId = searchParams.get("payment_intent");
    const offerId = searchParams.get("offerId");
    const table = searchParams.get("table") === "custom_offers" ? "custom_offers" : "message_offers";

    if (searchParams.get("cancelled") === "1") {
      if (offerId) {
        void cancelMessageOfferPayment({
          offerId,
          table,
          checkoutSessionId: checkoutSessionId || undefined,
        }).catch((error: unknown) => {
          console.error("Could not close the cancelled offer checkout:", error);
        });
      }
      setState("cancelled");
      setMessage("Payment was cancelled. The offer is still waiting for your response.");
      return () => { active = false; };
    }

    if (!checkoutSessionId && !paymentIntentId) {
      setState("error");
      setMessage("Payment details are missing. Check your bookings before trying again.");
      return () => { active = false; };
    }

    void completeMessageOfferPayment({
      checkoutSessionId: checkoutSessionId || undefined,
      paymentIntentId: paymentIntentId || undefined,
    }).then((result) => {
      if (!active) return;
      setState("success");
      setBookingId(result.bookingId || null);
      setMessage(
        result.emailSent
          ? "Your payment is complete, the offer is accepted, and the booking is confirmed."
          : result.notificationMessage || "Your payment is complete and the booking is confirmed, but the provider email could not be sent.",
      );
    }).catch((error: unknown) => {
      if (!active) return;
      if (offerId && paymentIntentId) {
        void cancelMessageOfferPayment({ offerId, table, paymentIntentId }).catch((cancelError: unknown) => {
          console.error("Could not close the unfinished offer payment:", cancelError);
        });
      }
      setState("error");
      setMessage(error instanceof Error ? error.message : "Could not confirm your payment.");
    });

    return () => { active = false; };
  }, [searchParams]);

  const Icon = state === "loading" ? LoaderCircle : state === "success" ? CheckCircle2 : TriangleAlert;

  return (
    <main className="min-h-screen bg-[#f7faf8] px-5 py-16">
      <section className="mx-auto max-w-lg rounded-2xl border border-[#dce8e4] bg-white p-8 text-center shadow-sm">
        <Icon
          size={42}
          className={`mx-auto mb-4 ${state === "loading" ? "animate-spin text-[#16845f]" : state === "success" ? "text-[#16845f]" : "text-amber-600"}`}
        />
        <h1 className="text-xl font-semibold text-[#18312b]">
          {state === "loading" ? "Confirming your payment…" : state === "success" ? "Booking confirmed" : "Payment not completed"}
        </h1>
        <p className="mt-3 text-sm leading-6 text-[#5d6e68]">{message}</p>
        {state !== "loading" && (
          <div className="mt-6 flex justify-center gap-3">
            <Link
              to="/dashboard/bookings"
              state={state === "success" ? {
                portalActivityTour: { type: "new-booking", bookingId },
              } : undefined}
              className="rounded-lg bg-[#16845f] px-4 py-2.5 text-sm font-semibold text-white"
            >
              View bookings
            </Link>
            {state !== "success" && (
              <Link to="/dashboard/messages" className="rounded-lg border border-[#dce5e1] px-4 py-2.5 text-sm font-semibold text-[#52645d]">
                Back to messages
              </Link>
            )}
          </div>
        )}
      </section>
    </main>
  );
}

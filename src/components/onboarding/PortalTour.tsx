import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ArrowLeft, ArrowRight, X } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

export interface PortalTourStep {
  title: string;
  description: string;
  target?: string;
  fallbackTarget?: string;
}

interface PortalTourProps {
  tourId: string;
  steps: PortalTourStep[];
  enabled?: boolean;
}

const storageKey = (userId: string | undefined, tourId: string) =>
  `coursevia:tour:v3:${userId || "guest"}:${tourId}`;

export default function PortalTour({ tourId, steps, enabled = true }: PortalTourProps) {
  const { user } = useAuth();
  const [isOpen, setIsOpen] = useState(false);
  const [isCompleted, setIsCompleted] = useState(false);
  const [stepIndex, setStepIndex] = useState(0);
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null);

  useEffect(() => {
    if (!enabled || steps.length === 0) {
      setIsOpen(false);
      return;
    }

    setStepIndex(0);
    const status = localStorage.getItem(storageKey(user?.id, tourId));
    setIsCompleted(status === "complete");
    setIsOpen(status !== "complete" && status !== "skipped");
  }, [enabled, steps.length, tourId, user?.id]);

  useEffect(() => {
    if (!isOpen) {
      setTargetRect(null);
      return;
    }

    const findTarget = () => {
      const step = steps[stepIndex];
      const target = step?.target;
      if (!target) return null;

      const findVisible = (name: string) =>
        Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`)).find((candidate) => {
          const rect = candidate.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        }) ?? null;

      return findVisible(target) ?? (step.fallbackTarget ? findVisible(step.fallbackTarget) : null);
    };

    const updateTarget = () => {
      const element = findTarget();
      if (!element) {
        setTargetRect(null);
        return;
      }

      const rect = element.getBoundingClientRect();
      setTargetRect(new DOMRect(rect.x, rect.y, rect.width, rect.height));
    };

    const frame = window.requestAnimationFrame(() => {
      findTarget()?.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
      updateTarget();
    });
    window.dispatchEvent(new CustomEvent("coursevia:tour-step", {
      detail: { target: steps[stepIndex]?.target },
    }));
    window.addEventListener("resize", updateTarget);
    window.addEventListener("scroll", updateTarget, true);
    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateTarget);
      window.removeEventListener("scroll", updateTarget, true);
    };
  }, [isOpen, stepIndex, steps]);

  if (!enabled || steps.length === 0) {
    return null;
  }

  if (!isOpen && isCompleted) {
    return null;
  }

  if (!isOpen) {
    return createPortal(
      <button
        type="button"
        onClick={() => { setStepIndex(0); setIsOpen(true); }}
        className="fixed bottom-4 right-4 z-[80] rounded-full border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 shadow-lg transition hover:border-teal-300 hover:text-teal-800 sm:bottom-6 sm:right-6"
        aria-label="Show page tour"
      >
        Show tour
      </button>,
      document.body,
    );
  }

  const finish = () => {
    localStorage.setItem(storageKey(user?.id, tourId), "complete");
    setIsCompleted(true);
    setIsOpen(false);
  };
  const skip = () => {
    localStorage.setItem(storageKey(user?.id, tourId), "skipped");
    setIsOpen(false);
  };
  const step = steps[stepIndex];

  return createPortal(
    <div className="fixed inset-0 z-[110]" role="presentation">
      {targetRect ? (
        <div
          aria-hidden="true"
          className="pointer-events-none fixed rounded-xl border-2 border-teal-300 transition-all duration-200"
          style={{
            left: targetRect.left - 4,
            top: targetRect.top - 4,
            width: targetRect.width + 8,
            height: targetRect.height + 8,
            boxShadow: "0 0 0 9999px rgba(15, 23, 42, .62)",
          }}
        />
      ) : (
        <div aria-hidden="true" className="absolute inset-0 bg-slate-950/60" />
      )}

      <section
        role="dialog"
        aria-modal="true"
        aria-labelledby="portal-tour-title"
        className="absolute bottom-3 left-3 right-3 max-h-[min(70vh,420px)] overflow-y-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl sm:bottom-6 sm:left-auto sm:right-6 sm:w-[min(420px,calc(100vw-3rem))] sm:p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-teal-800">
              Quick tour · {stepIndex + 1} of {steps.length}
            </p>
            <h2 id="portal-tour-title" className="mt-2 text-lg font-semibold text-slate-950">
              {step.title}
            </h2>
          </div>
          <button
            type="button"
            onClick={skip}
            className="rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
            aria-label="Skip tour"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <p className="mt-2 text-sm leading-6 text-slate-600">{step.description}</p>
        <div className="mt-5 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={skip}
            className="text-sm font-medium text-slate-500 hover:text-slate-800"
          >
            Skip tour
          </button>
          <div className="flex gap-2">
            {stepIndex > 0 && (
              <button
                type="button"
                onClick={() => setStepIndex((index) => index - 1)}
                className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm font-medium text-slate-700 hover:bg-slate-50"
              >
                <ArrowLeft className="h-4 w-4" /> Back
              </button>
            )}
            <button
              type="button"
              onClick={() => stepIndex === steps.length - 1 ? finish() : setStepIndex((index) => index + 1)}
              className="inline-flex min-h-10 items-center gap-1 rounded-lg bg-teal-800 px-3 text-sm font-semibold text-white hover:bg-teal-900"
            >
              {stepIndex === steps.length - 1 ? "Finish" : "Next"}
              {stepIndex < steps.length - 1 && <ArrowRight className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </section>
    </div>,
    document.body,
  );
}

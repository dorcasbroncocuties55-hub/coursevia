import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  CheckCircle2,
  Gavel,
  MapPin,
  Scale,
  ShieldCheck,
  UserRound,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { buildBackendUrl } from "@/lib/backendApi";
import { toast } from "sonner";

type ApplicationForm = {
  fullName: string;
  email: string;
  phone: string;
  country: string;
  state: string;
  timezone: string;
  specialization: string;
  yearsExperience: string;
  background: string;
  confidentiality: boolean;
  impartiality: boolean;
};

const initialForm: ApplicationForm = {
  fullName: "",
  email: "",
  phone: "",
  country: "",
  state: "",
  timezone: "",
  specialization: "",
  yearsExperience: "",
  background: "",
  confidentiality: false,
  impartiality: false,
};

const specialties = [
  { value: "booking_conflicts", label: "Booking and service disputes" },
  { value: "payment_disputes", label: "Payments and refunds" },
  { value: "content_issues", label: "Digital content quality" },
  { value: "technical_issues", label: "Technical issues" },
  { value: "general", label: "General dispute resolution" },
];

const steps = [
  { title: "Your details", description: "How Coursevia can reach you" },
  { title: "Experience", description: "What you bring to the panel" },
  { title: "Review & confirm", description: "Check your details and commitments" },
];

export default function JudgeSignup() {
  const [form, setForm] = useState(initialForm);
  const [step, setStep] = useState(0);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState("");

  const update = <K extends keyof ApplicationForm>(key: K, value: ApplicationForm[K]) => {
    setForm((current) => ({ ...current, [key]: value }));
  };

  const continueApplication = () => {
    setError("");
    if (step === 0 && (!form.fullName.trim() || !form.email.trim() || !form.country.trim())) {
      setError("Enter your full name, email address, and country to continue.");
      return;
    }
    if (step === 1 && (!form.specialization || !form.yearsExperience || !form.background.trim())) {
      setError("Complete each experience field before continuing.");
      return;
    }
    setStep((current) => Math.min(current + 1, steps.length - 1));
  };

  const submitApplication = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (!form.confidentiality || !form.impartiality) {
      setError("Please confirm both confidentiality and impartiality commitments.");
      return;
    }

    setIsSubmitting(true);
    try {
      const response = await fetch(buildBackendUrl("/api/judges/apply"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: form.email.trim().toLowerCase(),
          fullName: form.fullName.trim(),
          phone: form.phone.trim() || null,
          country: form.country.trim(),
          state: form.state.trim() || null,
          timezone: form.timezone.trim() || null,
          specialization: form.specialization,
          yearsExperience: Number(form.yearsExperience),
          background: form.background.trim(),
          confidentiality: form.confidentiality,
          impartiality: form.impartiality,
        }),
      });
      const responseText = await response.text();
      let parsedResult: unknown;
      try {
        parsedResult = JSON.parse(responseText);
      } catch {
        throw new Error("The judge service returned an unexpected response. Check that VITE_BACKEND_URL points to the deployed Coursevia backend.");
      }
      if (!parsedResult || typeof parsedResult !== "object" || Array.isArray(parsedResult)) {
        throw new Error("The judge service returned an unexpected response. Check that VITE_BACKEND_URL points to the deployed Coursevia backend.");
      }
      const result = parsedResult as { success?: boolean; message?: string };
      if (!response.ok) {
        throw new Error(result.message || `Could not submit application (${response.status}).`);
      }
      if (result.success !== true) {
        throw new Error(result.message || "The judge service could not confirm your application. Please try again.");
      }

      setSubmitted(true);
      toast.success("Your account is approved. Check your email for the activation link.");
    } catch (requestError) {
      console.error("Could not submit judge application:", requestError);
      setError(requestError instanceof Error
        ? requestError.message
        : "Could not submit your application. Please try again or contact Coursevia support.");
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <main className="min-h-screen bg-[#f4f7f8] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6 lg:px-8">
          <Link to="/judge-portal/login" className="inline-flex items-center gap-2.5">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-[#0b7e84] text-white">
              <Scale className="h-5 w-5" />
            </span>
            <span className="text-base font-bold tracking-tight text-[#102e3b]">Coursevia</span>
            <span className="hidden border-l border-slate-200 pl-2 text-sm text-slate-500 sm:block">Court Room</span>
          </Link>
          <Link to="/judge-portal/login" className="text-sm font-medium text-slate-600 hover:text-teal-800">
            <span className="inline-flex items-center gap-1.5"><ArrowLeft className="h-4 w-4" /> Sign in</span>
          </Link>
        </div>
      </header>

      <div className="mx-auto grid max-w-7xl gap-6 px-4 py-6 sm:gap-8 sm:px-6 sm:py-10 xl:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] xl:items-start xl:px-8">
        <aside className="order-2 min-w-0 rounded-3xl bg-[#102e3b] p-5 text-white shadow-sm sm:p-8 xl:sticky xl:top-8 xl:order-1 xl:p-10">
          <div className="mb-10 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-teal-100">
            <ShieldCheck className="h-4 w-4" /> A confidential, impartial process
          </div>
          <div className="grid h-14 w-14 place-items-center rounded-2xl bg-white/10 text-teal-200">
            <Gavel className="h-7 w-7" />
          </div>
          <p className="mt-8 text-sm font-semibold uppercase tracking-[0.16em] text-teal-200">Judge applications</p>
          <h1 className="mt-3 max-w-lg text-3xl font-semibold leading-tight sm:text-4xl">
            Help make every resolution fair.
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-slate-300 sm:text-base">
            You don’t need to be a lawyer or legal professional. We welcome thoughtful people who can listen carefully, weigh information fairly, and communicate clearly.
          </p>

          <div className="mt-9 space-y-4 border-t border-white/10 pt-6">
            {[
              ["01", "Tell us about yourself and your experience"],
              ["02", "Your account is approved automatically"],
              ["03", "Receive a secure link to activate your account"],
            ].map(([number, text]) => (
              <div key={number} className="flex items-start gap-3">
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-white/10 text-xs font-semibold text-teal-100">{number}</span>
                <p className="pt-1 text-sm leading-5 text-slate-200">{text}</p>
              </div>
            ))}
          </div>
          <p className="mt-8 rounded-xl border border-white/10 bg-white/5 p-4 text-xs leading-5 text-slate-300">
            When you submit, Coursevia creates your judge account and emails an activation link to verify your email and set your password. Authenticator verification is required before accessing the judge portal.
          </p>
        </aside>

        <section className="order-1 min-w-0 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm sm:p-8 xl:order-2 xl:p-10">
          {submitted ? (
            <div className="mx-auto max-w-lg py-10 text-center sm:py-16">
              <span className="mx-auto grid h-16 w-16 place-items-center rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 className="h-8 w-8" />
              </span>
              <p className="mt-6 text-sm font-semibold uppercase tracking-wider text-teal-800">Application received</p>
              <h2 className="mt-2 text-2xl font-semibold text-slate-950">Thank you, {form.fullName.split(" ")[0]}.</h2>
              <p className="mt-3 text-sm leading-6 text-slate-600">
                Your judge account is approved. We sent an activation link to <strong className="break-all text-slate-800">{form.email}</strong>. Check your inbox and spam folder, then use the link to set your password. You’ll set up authenticator verification before signing in.
              </p>
              <Button asChild className="mt-7 bg-teal-800 hover:bg-teal-900">
                <Link to="/judge-portal/login">Return to judge sign in</Link>
              </Button>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
                <div>
                  <p className="text-sm font-semibold text-teal-800">Judge portal access</p>
                  <h2 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Apply to join Coursevia</h2>
                  <p className="mt-2 text-sm leading-5 text-slate-600">This takes about 3 minutes. Legal credentials are not required; we’re interested in your judgment, experience, and approach.</p>
                </div>
                <span className="inline-flex w-fit items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600">
                  <ShieldCheck className="h-3.5 w-3.5" /> Private application
                </span>
              </div>

              <nav aria-label="Application progress" className="mt-8">
                <ol className="grid grid-cols-3 gap-2">
                  {steps.map((item, index) => {
                    const complete = index < step;
                    const active = index === step;
                    return (
                      <li key={item.title} aria-current={active ? "step" : undefined} className="min-w-0">
                        <div className={`h-1 rounded-full ${complete || active ? "bg-teal-700" : "bg-slate-200"}`} />
                        <div className="mt-2 flex items-center gap-1.5">
                          <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[10px] font-bold ${complete || active ? "bg-teal-50 text-teal-800" : "bg-slate-100 text-slate-400"}`}>
                            {complete ? <Check className="h-3 w-3" /> : index + 1}
                          </span>
                          <span className={`truncate text-xs font-medium sm:text-sm ${active ? "text-slate-900" : "text-slate-500"}`}>{item.title}</span>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              </nav>

              <form className="mt-8" onSubmit={step === 2 ? submitApplication : (event) => { event.preventDefault(); continueApplication(); }}>
                {error && (
                  <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-5 text-rose-800">
                    {error}
                  </div>
                )}

                {step === 0 && (
                  <div className="space-y-5">
                    <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-800"><UserRound className="h-5 w-5" /></span>
                      <div><h3 className="font-semibold text-slate-900">{steps[0].title}</h3><p className="text-xs text-slate-500">{steps[0].description}</p></div>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="fullName">Full name</Label>
                        <Input id="fullName" autoComplete="name" value={form.fullName} onChange={(event) => update("fullName", event.target.value)} placeholder="Your full name" maxLength={120} required />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="judgeEmail">Email address</Label>
                        <Input id="judgeEmail" type="email" autoComplete="email" value={form.email} onChange={(event) => update("email", event.target.value)} placeholder="you@example.com" maxLength={254} required />
                        <p className="text-xs leading-5 text-slate-500">Your activation link will be sent here after you submit your application.</p>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="phone">Phone <span className="font-normal text-slate-400">Optional</span></Label>
                        <Input id="phone" type="tel" autoComplete="tel" value={form.phone} onChange={(event) => update("phone", event.target.value)} placeholder="+1 555 000 0000" maxLength={32} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="country">Country</Label>
                        <div className="relative">
                          <MapPin className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                          <Input id="country" autoComplete="country-name" value={form.country} onChange={(event) => update("country", event.target.value)} className="pl-9" placeholder="Country" maxLength={100} required />
                        </div>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="state">State or region <span className="font-normal text-slate-400">Optional</span></Label>
                        <Input id="state" autoComplete="address-level1" value={form.state} onChange={(event) => update("state", event.target.value)} placeholder="State or region" maxLength={100} />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="timezone">Time zone <span className="font-normal text-slate-400">Optional</span></Label>
                        <Input id="timezone" value={form.timezone} onChange={(event) => update("timezone", event.target.value)} placeholder="e.g. Africa/Lagos" maxLength={80} />
                      </div>
                    </div>
                  </div>
                )}

                {step === 1 && (
                  <div className="space-y-5">
                    <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-800"><Scale className="h-5 w-5" /></span>
                      <div><h3 className="font-semibold text-slate-900">{steps[1].title}</h3><p className="text-xs text-slate-500">{steps[1].description}</p></div>
                    </div>
                    <div className="grid gap-5 sm:grid-cols-2">
                      <div className="space-y-2">
                        <Label htmlFor="specialization">Which kinds of cases could you help review?</Label>
                        <select id="specialization" value={form.specialization} onChange={(event) => update("specialization", event.target.value)} className="h-10 w-full rounded-md border border-input bg-white px-3 text-sm text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700" required>
                          <option value="">Select an area</option>
                          {specialties.map((specialty) => <option key={specialty.value} value={specialty.value}>{specialty.label}</option>)}
                        </select>
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="yearsExperience">Years of relevant experience</Label>
                        <Input id="yearsExperience" type="number" min="0" max="80" step="1" value={form.yearsExperience} onChange={(event) => update("yearsExperience", event.target.value)} placeholder="e.g. 3" required />
                      </div>
                      <div className="space-y-2 sm:col-span-2">
                        <Label htmlFor="background">Relevant experience and approach</Label>
                        <Textarea id="background" value={form.background} onChange={(event) => update("background", event.target.value)} placeholder="Tell us about experiences that show you can listen carefully, consider different perspectives, and make fair decisions. Formal legal training is not required." rows={6} maxLength={2000} required />
                        <p className="text-right text-xs text-slate-400">{form.background.length}/2000</p>
                      </div>
                    </div>
                  </div>
                )}

                {step === 2 && (
                  <div className="space-y-5">
                    <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                      <span className="grid h-10 w-10 place-items-center rounded-xl bg-teal-50 text-teal-800"><ShieldCheck className="h-5 w-5" /></span>
                      <div><h3 className="font-semibold text-slate-900">{steps[2].title}</h3><p className="text-xs text-slate-500">{steps[2].description}</p></div>
                    </div>
                    <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
                      <p className="font-semibold text-slate-900">{form.fullName}</p>
                      <p className="mt-1 break-all text-sm text-slate-600">{form.email}</p>
                      <p className="mt-2 text-sm text-slate-600">{[
                        specialties.find((specialty) => specialty.value === form.specialization)?.label,
                        form.yearsExperience ? `${form.yearsExperience} years’ experience` : "",
                      ].filter(Boolean).join(" · ")}</p>
                      <p className="mt-3 whitespace-pre-wrap text-sm leading-5 text-slate-600">{form.background}</p>
                    </div>
                    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${form.confidentiality ? "border-teal-300 bg-teal-50/60" : "border-slate-300 bg-white hover:border-teal-300"}`}>
                      <input
                        type="checkbox"
                        checked={form.confidentiality}
                        onChange={(event) => update("confidentiality", event.target.checked)}
                        className="peer sr-only"
                        aria-required="true"
                      />
                      <span aria-hidden="true" className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 border-slate-400 bg-white text-white transition peer-focus-visible:ring-2 peer-focus-visible:ring-teal-700 peer-focus-visible:ring-offset-2 peer-checked:border-teal-800 peer-checked:bg-teal-800">
                        {form.confidentiality && <Check className="h-4 w-4" />}
                      </span>
                      <span className="text-sm leading-5 text-slate-800">
                        <span className="block font-semibold text-slate-900">Confidentiality</span>
                        I understand that case records and participant information are confidential and agree to protect them.
                      </span>
                    </label>
                    <label className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition ${form.impartiality ? "border-teal-300 bg-teal-50/60" : "border-slate-300 bg-white hover:border-teal-300"}`}>
                      <input
                        type="checkbox"
                        checked={form.impartiality}
                        onChange={(event) => update("impartiality", event.target.checked)}
                        className="peer sr-only"
                        aria-required="true"
                      />
                      <span aria-hidden="true" className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border-2 border-slate-400 bg-white text-white transition peer-focus-visible:ring-2 peer-focus-visible:ring-teal-700 peer-focus-visible:ring-offset-2 peer-checked:border-teal-800 peer-checked:bg-teal-800">
                        {form.impartiality && <Check className="h-4 w-4" />}
                      </span>
                      <span className="text-sm leading-5 text-slate-800">
                        <span className="block font-semibold text-slate-900">Impartiality</span>
                        I agree to assess each case impartially, disclose conflicts of interest, and base decisions on the available record.
                      </span>
                    </label>
                    <p className="text-xs leading-5 text-slate-500">Your account is approved automatically. We’ll email an activation link so you can verify your address and set a password.</p>
                  </div>
                )}

                <div className="mt-8 flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
                  <Button type="button" variant="outline" onClick={() => { setError(""); setStep((current) => Math.max(current - 1, 0)); }} disabled={step === 0 || isSubmitting} className="sm:min-w-28">
                    <ArrowLeft className="mr-2 h-4 w-4" /> Back
                  </Button>
                  {step < 2 ? (
                    <Button type="submit" className="bg-teal-800 hover:bg-teal-900 sm:min-w-36">
                      Continue <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  ) : (
                    <Button type="submit" disabled={isSubmitting} className="bg-teal-800 hover:bg-teal-900 sm:min-w-44">
                      {isSubmitting ? "Submitting…" : "Submit application"}
                      {!isSubmitting && <ArrowRight className="ml-2 h-4 w-4" />}
                    </Button>
                  )}
                </div>
              </form>
            </>
          )}
        </section>
      </div>
    </main>
  );
}

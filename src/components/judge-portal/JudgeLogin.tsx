import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Eye,
  EyeOff,
  Gavel,
  LockKeyhole,
  Mail,
  Scale,
  ShieldCheck,
} from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";

type VerificationStep = {
  factorId: string;
  qrCode?: string;
  secret?: string;
};

export default function JudgeLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isSendingReset, setIsSendingReset] = useState(false);
  const [error, setError] = useState("");
  const [verification, setVerification] = useState<VerificationStep | null>(null);
  const [verificationCode, setVerificationCode] = useState("");
  const [isVerifying, setIsVerifying] = useState(false);
  const navigate = useNavigate();

  const finishSignIn = async () => {
    toast.success("Identity verified. Welcome to the Court Room.");
    navigate("/judge-portal/dashboard");
  };

  const handleLogin = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setIsLoading(true);
    setError("");

    const normalizedEmail = email.trim().toLowerCase();
    const { error: authError } = await supabase.auth.signInWithPassword({
      email: normalizedEmail,
      password,
    });

    if (authError) {
      setError("We couldn’t verify those sign-in details. Check them and try again.");
      setIsLoading(false);
      return;
    }

    const { data: judge, error: judgeError } = await supabase
      .from("judges")
      .select("id, full_name")
      .eq("email", normalizedEmail)
      .eq("status", "active")
      .maybeSingle();

    if (judgeError || !judge) {
      console.error("Could not verify active judge access:", judgeError);
      await supabase.auth.signOut();
      setError("We couldn’t verify those sign-in details. Check them and try again.");
      setIsLoading(false);
      return;
    }

    const { data: factors, error: factorError } = await supabase.auth.mfa.listFactors();
    if (factorError) {
      console.error("Could not check judge verification factors:", factorError);
      await supabase.auth.signOut();
      setError("We couldn’t start secure verification. Please try signing in again.");
      setIsLoading(false);
      return;
    }

    const verifiedFactor = factors.totp.find((factor) => factor.status === "verified");
    if (verifiedFactor) {
      setVerification({ factorId: verifiedFactor.id });
      setIsLoading(false);
      return;
    }

    for (const factor of factors.totp) {
      if (factor.status !== "verified") {
        const { error: removeError } = await supabase.auth.mfa.unenroll({ factorId: factor.id });
        if (removeError) {
          console.error("Could not remove incomplete judge authenticator setup:", removeError);
          await supabase.auth.signOut();
          setError("We couldn’t restart secure verification. Please contact Coursevia support.");
          setIsLoading(false);
          return;
        }
      }
    }

    const { data: enrolledFactor, error: enrollError } = await supabase.auth.mfa.enroll({
      factorType: "totp",
      friendlyName: "Coursevia Judge Portal",
    });
    if (enrollError || !enrolledFactor.totp) {
      console.error("Could not enroll judge authenticator:", enrollError);
      await supabase.auth.signOut();
      setError("We couldn’t set up secure verification. Please try again or contact Coursevia support.");
      setIsLoading(false);
      return;
    }

    setVerification({
      factorId: enrolledFactor.id,
      qrCode: enrolledFactor.totp.qr_code,
      secret: enrolledFactor.totp.secret,
    });
    setIsLoading(false);
  };

  const handleVerify = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!verification || verificationCode.trim().length !== 6) {
      setError("Enter the 6-digit code from your authenticator app.");
      return;
    }

    setIsVerifying(true);
    setError("");
    const { error: verifyError } = await supabase.auth.mfa.challengeAndVerify({
      factorId: verification.factorId,
      code: verificationCode.trim(),
    });
    setIsVerifying(false);

    if (verifyError) {
      setError("That verification code wasn’t accepted. Check the code and try again.");
      return;
    }

    await finishSignIn();
  };

  const sendPasswordReset = async () => {
    if (!email.trim()) {
      setError("Enter your email address above, then select forgot password.");
      return;
    }

    setIsSendingReset(true);
    setError("");
    const { error: resetError } = await supabase.auth.resetPasswordForEmail(email.trim().toLowerCase(), {
      redirectTo: `${window.location.origin}/reset-password?next=%2Fjudge-portal%2Flogin`,
    });
    setIsSendingReset(false);

    if (resetError) {
      console.error("Could not send judge password reset email:", resetError);
      setError("We couldn’t send a reset link right now. Please try again shortly.");
      return;
    }

    toast.success("If an account exists for that email, a secure reset link is on its way.");
  };

  return (
    <main className="min-h-screen bg-white text-slate-900 lg:grid lg:grid-cols-2">
      <aside className="relative hidden min-h-screen overflow-hidden bg-[#102e3b] px-10 py-10 text-white lg:flex lg:flex-col lg:justify-between xl:px-16">
        <div className="pointer-events-none absolute -right-36 top-1/4 h-96 w-96 rounded-full border border-white/10" />
        <div className="pointer-events-none absolute -right-20 top-[30%] h-64 w-64 rounded-full border border-white/10" />
        <div className="relative z-10 flex items-center gap-3">
          <span className="grid h-11 w-11 place-items-center rounded-xl bg-teal-500 text-white"><Scale className="h-6 w-6" /></span>
          <span className="text-lg font-bold tracking-tight">Coursevia <span className="font-normal text-teal-100">Court Room</span></span>
        </div>

        <div className="relative z-10 max-w-xl py-12">
          <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-teal-100">
            <ShieldCheck className="h-4 w-4" /> Secure judicial workspace
          </span>
          <h1 className="mt-7 text-4xl font-semibold leading-tight xl:text-5xl">
            A fair process begins with a clear record.
          </h1>
          <p className="mt-5 max-w-lg text-base leading-7 text-slate-300">
            Review evidence, hear each perspective, and guide Coursevia cases toward thoughtful resolutions.
          </p>
          <div className="mt-10 flex items-start gap-4 border-t border-white/10 pt-6">
            <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10 text-teal-200"><Gavel className="h-5 w-5" /></span>
            <div>
              <p className="font-semibold text-white">Respectful. Evidence-led. Impartial.</p>
              <p className="mt-1 text-sm leading-5 text-slate-400">Your case workspace is available only to approved Coursevia judges.</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-slate-400">© {new Date().getFullYear()} Coursevia · Confidential judicial access</p>
      </aside>

      <section className="flex min-h-screen flex-col">
        <header className="flex h-16 items-center justify-between border-b border-slate-100 px-5 sm:px-8 lg:justify-end lg:border-0 lg:px-12">
          <Link to="/judge-portal/login" className="inline-flex items-center gap-2 font-semibold text-[#102e3b] lg:hidden">
            <span className="grid h-8 w-8 place-items-center rounded-lg bg-teal-800 text-white"><Scale className="h-4 w-4" /></span>
            Coursevia <span className="font-normal text-slate-500">Court Room</span>
          </Link>
          <p className="text-sm text-slate-500">
            New to the panel?{" "}
            <Link to="/judge-portal/signup" className="font-semibold text-teal-800 hover:text-teal-900">Apply to join</Link>
          </p>
        </header>

        <div className="flex flex-1 items-center justify-center px-5 py-10 sm:px-8 lg:px-12">
          <div className="w-full max-w-md">
            <div className="mb-8">
              <span className="grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-teal-800">
                {verification ? <ShieldCheck className="h-6 w-6" /> : <LockKeyhole className="h-6 w-6" />}
              </span>
              <p className="mt-6 text-sm font-semibold text-teal-800">{verification ? "Identity verification" : "Judge sign in"}</p>
              <h2 className="mt-1 text-3xl font-semibold tracking-tight text-slate-950">{verification ? "Verify it’s you" : "Welcome back"}</h2>
              <p className="mt-2 text-sm leading-6 text-slate-600">
                {verification?.qrCode
                  ? "Scan this QR code with an authenticator app, then enter the 6-digit code to finish setting up secure access."
                  : verification
                    ? "Enter the 6-digit code from your authenticator app. Sign-in completes only after this check."
                    : "Sign in with the email address associated with your approved judge account."}
              </p>
            </div>

            {error && (
              <div role="alert" className="mb-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm leading-5 text-rose-800">
                {error}
              </div>
            )}

            {verification ? (
              <form onSubmit={handleVerify} className="space-y-5">
                {verification.qrCode && (
                  <div className="flex flex-col items-center rounded-2xl border border-slate-200 bg-slate-50 p-5">
                    <img src={verification.qrCode} alt="Authenticator setup QR code" className="h-44 w-44 rounded-lg bg-white p-2" />
                    <p className="mt-4 text-center text-xs font-medium text-slate-600">Or enter this setup key manually</p>
                    <code className="mt-2 max-w-full break-all rounded-lg border border-slate-200 bg-white px-3 py-2 text-center text-sm font-semibold tracking-wider text-slate-800">{verification.secret}</code>
                  </div>
                )}
                <div className="space-y-2">
                  <Label htmlFor="verification-code">Authenticator code</Label>
                  <Input
                    id="verification-code"
                    type="text"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    pattern="[0-9]{6}"
                    maxLength={6}
                    value={verificationCode}
                    onChange={(event) => setVerificationCode(event.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder="000000"
                    className="h-12 text-center text-lg tracking-[0.35em]"
                    required
                  />
                </div>
                <Button type="submit" disabled={isVerifying || verificationCode.length !== 6} className="h-11 w-full bg-teal-800 font-semibold hover:bg-teal-900">
                  {isVerifying ? "Verifying…" : "Verify and continue"}
                  {!isVerifying && <ArrowRight className="ml-2 h-4 w-4" />}
                </Button>
              </form>
            ) : (
            <form onSubmit={handleLogin} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="judge-email">Email address</Label>
                <div className="relative">
                  <Mail className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    id="judge-email"
                    type="email"
                    autoComplete="username"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="name@organization.com"
                    value={email}
                    onChange={(event) => setEmail(event.target.value)}
                    className="h-11 pl-10"
                    required
                  />
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor="judge-password">Password</Label>
                  <button type="button" onClick={() => void sendPasswordReset()} disabled={isSendingReset} className="text-xs font-semibold text-teal-800 hover:text-teal-900 disabled:opacity-60">
                    {isSendingReset ? "Sending link…" : "Forgot password?"}
                  </button>
                </div>
                <div className="relative">
                  <LockKeyhole className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-slate-400" />
                  <Input
                    id="judge-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    placeholder="Enter your password"
                    value={password}
                    onChange={(event) => setPassword(event.target.value)}
                    className="h-11 pl-10 pr-11"
                    required
                  />
                  <button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Hide password" : "Show password"} className="absolute right-3 top-2.5 rounded p-1 text-slate-400 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-700">
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <Button type="submit" disabled={isLoading} className="h-11 w-full bg-teal-800 font-semibold hover:bg-teal-900">
                {isLoading ? "Verifying access…" : "Sign in securely"}
                {!isLoading && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>
            </form>
            )}

            <div className="mt-6 flex items-start gap-3 rounded-xl border border-slate-200 bg-slate-50 p-4">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-teal-800" />
              <p className="text-xs leading-5 text-slate-600">Judge accounts are approved automatically after signup. Activate your account from the secure link sent to your email.</p>
            </div>
            <p className="mt-6 text-center text-xs leading-5 text-slate-500">Need assistance with access? Contact Coursevia support.</p>
          </div>
        </div>
      </section>
    </main>
  );
}

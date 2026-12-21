import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { ArrowRight, KeyRound, Scale, ShieldCheck } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

type ActivationState = "checking" | "ready" | "invalid";

export default function JudgeAccountActivation() {
  const [state, setState] = useState<ActivationState>("checking");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const navigate = useNavigate();

  useEffect(() => {
    let active = true;
    const verifyInvitation = async () => {
      const { data: { session }, error: sessionError } = await supabase.auth.getSession();
      if (!active) return;
      if (sessionError || !session?.user.email) {
        setState("invalid");
        return;
      }

      const normalizedEmail = session.user.email.toLowerCase();
      const { data: judge, error: judgeError } = await supabase
        .from("judges")
        .select("id")
        .eq("email", normalizedEmail)
        .eq("status", "active")
        .maybeSingle();

      if (!active) return;
      if (judgeError) {
        console.error("Could not verify judge invitation:", judgeError);
        setState("invalid");
        return;
      }
      if (!judge) {
        setState("invalid");
        return;
      }

      setEmail(normalizedEmail);
      setState("ready");
    };

    void verifyInvitation();
    return () => { active = false; };
  }, []);

  const activateAccount = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError("");
    if (password.length < 12) {
      setError("Use at least 12 characters for your password.");
      return;
    }
    if (password !== confirmPassword) {
      setError("The passwords don’t match.");
      return;
    }

    setIsSaving(true);
    const { error: updateError } = await supabase.auth.updateUser({ password });
    if (updateError) {
      console.error("Could not set judge account password:", updateError);
      setError("We couldn’t activate your account. The invitation may have expired; request a new one from Coursevia support.");
      setIsSaving(false);
      return;
    }

    await supabase.auth.signOut();
    navigate("/judge-portal/login", { replace: true });
  };

  return (
    <main className="flex min-h-screen items-center justify-center bg-[#f4f7f8] px-4 py-10">
      <section className="w-full max-w-lg rounded-3xl border border-slate-200 bg-white p-6 shadow-sm sm:p-9">
        <Link to="/judge-portal/login" className="inline-flex items-center gap-2 text-sm font-bold text-[#102e3b]">
          <span className="grid h-9 w-9 place-items-center rounded-xl bg-teal-800 text-white"><Scale className="h-5 w-5" /></span>
          Coursevia <span className="font-normal text-slate-500">Court Room</span>
        </Link>

        {state === "checking" ? (
          <div className="py-16 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-teal-800"><ShieldCheck className="h-6 w-6 animate-pulse" /></span>
            <p className="mt-4 text-sm text-slate-600">Verifying your secure invitation…</p>
          </div>
        ) : state === "invalid" ? (
          <div className="py-12 text-center">
            <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-amber-50 text-amber-800"><KeyRound className="h-6 w-6" /></span>
            <h1 className="mt-5 text-2xl font-semibold text-slate-950">Invitation unavailable</h1>
            <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-600">This activation link may have expired or may not be associated with an approved judge application. Contact Coursevia support for help.</p>
            <Button asChild className="mt-6 bg-teal-800 hover:bg-teal-900"><Link to="/judge-portal/login">Go to sign in</Link></Button>
          </div>
        ) : (
          <>
            <span className="mt-9 grid h-12 w-12 place-items-center rounded-2xl bg-teal-50 text-teal-800"><KeyRound className="h-6 w-6" /></span>
            <p className="mt-6 text-sm font-semibold text-teal-800">Invitation verified</p>
            <h1 className="mt-1 text-2xl font-semibold tracking-tight text-slate-950">Activate your judge account</h1>
            <p className="mt-2 text-sm leading-6 text-slate-600">Set a strong password for <span className="break-all font-medium text-slate-800">{email}</span>. You’ll set up authenticator verification at your first sign in.</p>

            {error && <div role="alert" className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">{error}</div>}
            <form onSubmit={activateAccount} className="mt-6 space-y-5">
              <div className="space-y-2">
                <Label htmlFor="new-password">New password</Label>
                <Input id="new-password" type="password" autoComplete="new-password" minLength={12} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="At least 12 characters" required />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirm-new-password">Confirm password</Label>
                <Input id="confirm-new-password" type="password" autoComplete="new-password" minLength={12} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} placeholder="Enter the password again" required />
              </div>
              <Button type="submit" disabled={isSaving} className="h-11 w-full bg-teal-800 font-semibold hover:bg-teal-900">
                {isSaving ? "Activating account…" : "Set password and continue"}
                {!isSaving && <ArrowRight className="ml-2 h-4 w-4" />}
              </Button>
            </form>
          </>
        )}
      </section>
    </main>
  );
}

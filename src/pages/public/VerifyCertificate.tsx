import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { BadgeCheck, GraduationCap, Loader2, ShieldCheck, XCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type VerificationResult = {
  certificate_number: string;
  completion_date: string;
  course_title: string;
  student_name: string | null;
  is_valid: boolean;
};

export default function VerifyCertificate() {
  const { verificationCode = "" } = useParams();
  const [result, setResult] = useState<VerificationResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    const verify = async () => {
      setLoading(true);
      setErrorMessage("");
      try {
        const { data, error } = await supabase.rpc("verify_course_certificate" as any, {
          p_verification_code: verificationCode,
        });
        if (error) throw error;
        if (active) setResult((data as VerificationResult | null) || null);
      } catch (error) {
        console.error("Could not verify certificate:", error);
        if (active) {
          setResult(null);
          setErrorMessage("Certificate verification is temporarily unavailable. Please try again later.");
        }
      } finally {
        if (active) setLoading(false);
      }
    };
    if (verificationCode) void verify();
    else setLoading(false);
    return () => { active = false; };
  }, [verificationCode]);

  return (
    <main style={{ display: "grid", minHeight: "100vh", placeItems: "center", padding: 20, background: "linear-gradient(145deg,#f8f9ff,#eef2ff)", fontFamily: "Inter, sans-serif" }}>
      <section style={{ width: "min(100%, 560px)", boxSizing: "border-box", padding: "clamp(24px,6vw,44px)", border: "1px solid #e0e5ef", borderRadius: 20, background: "#fff", boxShadow: "0 22px 65px rgba(27,38,67,.1)", textAlign: "center" }}>
        <span style={{ display: "grid", width: 54, height: 54, placeItems: "center", margin: "0 auto 20px", borderRadius: 16, background: "#eeedff", color: "#4f46e5" }}>
          {loading ? <Loader2 className="animate-spin" size={25} /> : result?.is_valid ? <BadgeCheck size={27} /> : <XCircle size={27} />}
        </span>
        <p style={{ margin: "0 0 8px", color: "#4f46e5", fontSize: 11, fontWeight: 800, letterSpacing: ".15em" }}>COURSEVIA CERTIFICATE CHECK</p>
        <h1 style={{ margin: 0, color: "#111827", fontSize: 27, letterSpacing: "-.03em" }}>
          {loading ? "Verifying certificate" : result?.is_valid ? "Certificate verified" : errorMessage ? "Could not verify certificate" : "Certificate not found"}
        </h1>
        {loading ? (
          <p style={{ color: "#64748b", fontSize: 14 }}>Checking this certificate against Coursevia records…</p>
        ) : result?.is_valid ? (
          <>
            <p style={{ margin: "12px 0 24px", color: "#64748b", fontSize: 14, lineHeight: 1.6 }}>This certificate is authentic and was issued by Coursevia.</p>
            <div style={{ display: "grid", gap: 14, padding: 18, borderRadius: 12, background: "#f8f9ff", textAlign: "left" }}>
              {result.student_name && <p style={{ margin: 0, color: "#27344a", fontSize: 14 }}><strong>Learner</strong><br />{result.student_name}</p>}
              <p style={{ margin: 0, color: "#27344a", fontSize: 14 }}><strong>Course</strong><br />{result.course_title}</p>
              <p style={{ margin: 0, color: "#27344a", fontSize: 14 }}><strong>Completed</strong><br />{new Date(`${result.completion_date}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</p>
              <p style={{ margin: 0, color: "#27344a", fontSize: 14 }}><strong>Certificate ID</strong><br />{result.certificate_number}</p>
            </div>
          </>
        ) : (
          <p style={{ margin: "12px 0 24px", color: "#64748b", fontSize: 14, lineHeight: 1.6 }}>
            {errorMessage || "We couldn’t find a valid certificate matching this verification link."}
          </p>
        )}
        <Link to="/" style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, marginTop: 22, color: "#4f46e5", fontSize: 13, fontWeight: 700, textDecoration: "none" }}>
          <GraduationCap size={17} /> Back to Coursevia
        </Link>
        {result?.is_valid && <ShieldCheck size={17} style={{ display: "block", margin: "24px auto 0", color: "#64748b" }} aria-label="Verified by Coursevia" />}
      </section>
    </main>
  );
}

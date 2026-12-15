import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { ArrowLeft, Award, BadgeCheck, Download, Loader2, ShieldCheck } from "lucide-react";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { supabase } from "@/integrations/supabase/client";
import "./CourseCertificate.css";

type CertificateDetails = {
  id: string;
  certificate_number: string;
  verification_code: string;
  completion_date: string;
  course_title: string;
  student_name: string | null;
};

export default function CourseCertificate() {
  const { certificateId = "" } = useParams();
  const [certificate, setCertificate] = useState<CertificateDetails | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let active = true;
    const loadCertificate = async () => {
      setLoading(true);
      setErrorMessage("");
      try {
        const { data, error } = await supabase.rpc("get_my_course_certificate" as any, {
          p_certificate_id: certificateId,
        });
        if (error) throw error;
        if (!data) throw new Error("This certificate is unavailable or does not belong to your account.");
        if (active) setCertificate(data as CertificateDetails);
      } catch (error) {
        console.error("Could not load certificate:", error);
        if (active) setErrorMessage(error instanceof Error ? error.message : "Could not load this certificate.");
      } finally {
        if (active) setLoading(false);
      }
    };
    if (certificateId) void loadCertificate();
    else {
      setErrorMessage("Certificate not found.");
      setLoading(false);
    }
    return () => { active = false; };
  }, [certificateId]);

  return (
    <DashboardLayout role="learner">
      <main className="course-certificate-page">
        <div className="course-certificate-toolbar">
          <Link to="/learner/courses"><ArrowLeft size={16} /> My courses</Link>
          {certificate && (
            <button type="button" onClick={() => window.print()}>
              <Download size={16} /> Download / print
            </button>
          )}
        </div>
        {loading ? (
          <div className="course-certificate-state" role="status"><Loader2 className="course-certificate-spinner" /> Loading your certificate…</div>
        ) : errorMessage ? (
          <div className="course-certificate-state is-error" role="alert">{errorMessage}</div>
        ) : certificate && (
          <>
            <article className="course-certificate-document">
              <div className="course-certificate-border">
                <div className="course-certificate-brand"><span><Award size={23} /></span> COURSEVIA</div>
                <p className="course-certificate-eyebrow">CERTIFICATE OF COMPLETION</p>
                <h1>{certificate.student_name ? `Well done, ${certificate.student_name}.` : "Well done on your achievement."}</h1>
                <p className="course-certificate-copy">This certificate is proudly presented to recognize the successful completion of</p>
                <h2>{certificate.course_title}</h2>
                <p className="course-certificate-copy">Your dedication to learning and commitment to growth are worth celebrating.</p>
                <div className="course-certificate-signoff">
                  <div>
                    <span>{new Date(`${certificate.completion_date}T00:00:00`).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" })}</span>
                    <small>COMPLETION DATE</small>
                  </div>
                  <div className="course-certificate-seal"><BadgeCheck size={29} /><span>VERIFIED</span></div>
                  <div>
                    <span>{certificate.certificate_number}</span>
                    <small>CERTIFICATE ID</small>
                  </div>
                </div>
                <div className="course-certificate-verification">
                  <ShieldCheck size={16} />
                  <span>Verify this achievement</span>
                  <Link to={`/certificates/verify/${certificate.verification_code}`}>
                    {window.location.host}/certificates/verify/{certificate.verification_code}
                  </Link>
                </div>
              </div>
            </article>
            <p className="course-certificate-hint">Use “Download / print” and choose “Save as PDF” to keep a copy.</p>
          </>
        )}
      </main>
    </DashboardLayout>
  );
}

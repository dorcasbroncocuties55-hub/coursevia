import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { AlertCircle, ArrowRight, CalendarDays, Gavel, Scale } from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";

interface LearnerCase {
  id: string;
  case_number: string;
  dispute_type: string;
  status: string;
  priority_level: string;
  disputed_amount: number;
  refund_amount: number | null;
  opened_at: string;
}

const statusClassName: Record<string, string> = {
  open: "border-sky-200 bg-sky-50 text-sky-800",
  investigating: "border-amber-200 bg-amber-50 text-amber-800",
  in_progress: "border-amber-200 bg-amber-50 text-amber-800",
  pending_evidence: "border-violet-200 bg-violet-50 text-violet-800",
  under_review: "border-orange-200 bg-orange-50 text-orange-800",
  resolved: "border-emerald-200 bg-emerald-50 text-emerald-800",
  closed: "border-slate-200 bg-slate-100 text-slate-700",
  escalated: "border-rose-200 bg-rose-50 text-rose-800",
};

export default function LearnerCourtCases() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [cases, setCases] = useState<LearnerCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);

  const loadCases = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setLoadError(false);
    const { data, error } = await supabase
      .from("court_cases")
      .select("id, case_number, dispute_type, status, priority_level, disputed_amount, refund_amount, opened_at")
      .eq("learner_id", user.id)
      .order("opened_at", { ascending: false });

    if (error) {
      console.error("Failed to load learner court cases:", error);
      setLoadError(true);
      toast.error("Could not load your court cases.");
    } else {
      setCases((data || []) as LearnerCase[]);
    }
    setLoading(false);
  }, [user?.id]);

  useEffect(() => {
    void loadCases();
  }, [loadCases]);

  return (
    <DashboardLayout role="learner">
      <main className="mx-auto max-w-6xl space-y-6 p-4 sm:p-6 lg:p-8">
        <section className="overflow-hidden rounded-2xl bg-[#102e3b] p-6 text-white sm:p-8">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <span className="rounded-xl bg-white/10 p-3 text-teal-200">
                <Scale className="h-6 w-6" />
              </span>
              <div>
                <p className="text-sm font-medium text-teal-200">Coursevia resolution center</p>
                <h1 className="mt-1 text-2xl font-semibold sm:text-3xl">Your court cases</h1>
                <p className="mt-2 max-w-xl text-sm leading-6 text-slate-300">
                  Follow case updates, review decisions, and continue to the shared case workspace.
                </p>
              </div>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 px-5 py-4">
              <p className="text-xs uppercase tracking-wide text-slate-300">Cases on your account</p>
              <p className="mt-1 text-2xl font-semibold">{loading ? "—" : cases.length}</p>
            </div>
          </div>
        </section>

        <Card className="rounded-2xl border-slate-200 shadow-sm">
          <CardHeader>
            <CardTitle className="text-lg">Case history</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="py-10 text-center text-sm text-slate-500">Loading your court cases…</p>
            ) : loadError ? (
              <div className="py-8 text-center">
                <AlertCircle className="mx-auto h-8 w-8 text-rose-500" />
                <p className="mt-2 text-sm text-slate-600">Your cases could not be loaded.</p>
                <Button className="mt-4" variant="outline" onClick={() => void loadCases()}>Try again</Button>
              </div>
            ) : cases.length === 0 ? (
              <div className="py-12 text-center">
                <Gavel className="mx-auto h-9 w-9 text-slate-300" />
                <p className="mt-3 font-semibold text-slate-800">No court cases yet</p>
                <p className="mt-1 text-sm text-slate-500">If a refund request is escalated, your case will appear here.</p>
              </div>
            ) : (
              <div className="space-y-3">
                {cases.map((caseItem) => (
                  <article key={caseItem.id} className="flex flex-col gap-4 rounded-xl border border-slate-200 p-4 transition hover:border-teal-200 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="font-semibold text-slate-900">{caseItem.case_number}</h2>
                        <Badge className={`border capitalize ${statusClassName[caseItem.status] || statusClassName.open}`}>
                          {caseItem.status.replace(/_/g, " ")}
                        </Badge>
                        <Badge variant="outline" className="capitalize">{caseItem.priority_level} priority</Badge>
                      </div>
                      <p className="mt-2 text-sm capitalize text-slate-600">{caseItem.dispute_type.replace(/_/g, " ")}</p>
                      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-slate-500">
                        <span className="font-medium text-slate-700">${Number(caseItem.disputed_amount).toLocaleString()} disputed</span>
                        {caseItem.refund_amount !== null && (
                          <span className="font-medium text-emerald-700">${Number(caseItem.refund_amount).toLocaleString()} approved</span>
                        )}
                        <span className="inline-flex items-center gap-1">
                          <CalendarDays className="h-3.5 w-3.5" />
                          Opened {new Date(caseItem.opened_at).toLocaleDateString()}
                        </span>
                      </div>
                    </div>
                    <Button className="shrink-0 bg-teal-800 hover:bg-teal-900" onClick={() => navigate(`/court-room/${caseItem.id}`)}>
                      Open case <ArrowRight className="ml-2 h-4 w-4" />
                    </Button>
                  </article>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </main>
    </DashboardLayout>
  );
}

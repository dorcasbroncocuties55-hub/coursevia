import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, Clock3, FileText, Gavel, RefreshCw } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import JudgePortalLayout from './JudgePortalLayout';
import { toast } from 'sonner';

interface JudgeProfile {
  id: string;
  full_name: string;
}

interface AssignedCase {
  id: string;
  case_number: string;
  dispute_type: string;
  priority_level: string;
  status: string;
  disputed_amount: number;
  opened_at: string;
  updated_at: string;
}

const activeStatuses = ['open', 'investigating', 'pending_evidence', 'under_review', 'escalated'];

const statusLabels: Record<string, string> = {
  open: 'New',
  investigating: 'Evidence gathering',
  pending_evidence: 'Waiting for evidence',
  under_review: 'Ready for review',
  escalated: 'Needs attention',
  resolved: 'Resolved',
  closed: 'Closed',
};

const JudgeDashboard = () => {
  const [judge, setJudge] = useState<JudgeProfile | null>(null);
  const [cases, setCases] = useState<AssignedCase[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const navigate = useNavigate();

  const loadJudgeData = async () => {
    setIsLoading(true);
    setLoadError(false);
    try {
      const { data: { user }, error: userError } = await supabase.auth.getUser();
      if (userError) throw userError;
      if (!user?.email) {
        navigate('/judge-portal/login');
        return;
      }

      const { data: judgeData, error: judgeError } = await supabase
        .from('judges')
        .select('id, full_name')
        .eq('email', user.email)
        .eq('status', 'active')
        .single();
      if (judgeError) throw judgeError;
      if (!judgeData) throw new Error('Your active judge profile could not be found.');

      const { data: assignmentData, error: assignmentError } = await supabase
        .from('judge_case_assignments')
        .select(`
          assigned_at,
          court_cases!inner (
            id,
            case_number,
            dispute_type,
            priority_level,
            status,
            disputed_amount,
            opened_at,
            updated_at
          )
        `)
        .eq('judge_id', judgeData.id)
        .order('assigned_at', { ascending: false });
      if (assignmentError) throw assignmentError;

      const assignedCases = (assignmentData || [])
        .map((assignment) => assignment.court_cases)
        .filter((caseItem): caseItem is AssignedCase => Boolean(caseItem))
        .sort((a, b) => {
          const priorityOrder: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
          const priorityDifference = (priorityOrder[a.priority_level] ?? 4) - (priorityOrder[b.priority_level] ?? 4);
          if (priorityDifference !== 0) return priorityDifference;
          return new Date(a.opened_at).getTime() - new Date(b.opened_at).getTime();
        });

      setJudge(judgeData);
      setCases(assignedCases);
    } catch (error) {
      console.error('Failed to load judge dashboard:', error);
      setLoadError(true);
      toast.error(error instanceof Error ? error.message : 'Failed to load your case queue.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadJudgeData();
  }, []);

  const openCases = cases.filter((caseItem) => activeStatuses.includes(caseItem.status));
  const readyCases = cases.filter((caseItem) => caseItem.status === 'under_review' || caseItem.status === 'escalated');
  const waitingCases = cases.filter((caseItem) => caseItem.status === 'pending_evidence');

  if (isLoading) {
    return (
      <JudgePortalLayout>
        <div className="flex min-h-[50vh] items-center justify-center">
          <div className="text-center">
            <Gavel className="mx-auto mb-4 h-10 w-10 animate-pulse text-teal-800" />
            <p className="text-sm text-slate-600">Loading your case queue…</p>
          </div>
        </div>
      </JudgePortalLayout>
    );
  }

  if (loadError || !judge) {
    return (
      <JudgePortalLayout>
        <Card className="mx-auto mt-10 max-w-xl rounded-2xl border-slate-200">
          <CardContent className="flex flex-col items-center py-10 text-center">
            <AlertCircle className="mb-4 h-10 w-10 text-rose-600" />
            <h1 className="text-lg font-semibold text-slate-900">Your dashboard could not be loaded</h1>
            <p className="mt-2 text-sm text-slate-600">Your assignments may still be available. Try loading the dashboard again.</p>
            <Button className="mt-5 bg-teal-800 hover:bg-teal-900" onClick={() => void loadJudgeData()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Try again
            </Button>
          </CardContent>
        </Card>
      </JudgePortalLayout>
    );
  }

  return (
    <JudgePortalLayout>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <section data-tour="judge-overview-welcome" className="mb-8">
          <p className="text-sm font-semibold text-teal-800">COURSEVIA CASE REVIEW</p>
          <div className="mt-2 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h1 className="text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">
                Welcome, {judge.full_name}
              </h1>
              <p className="mt-2 max-w-2xl text-sm text-slate-600">
                Review each case fairly, using the information shared by both people and the Coursevia record.
              </p>
            </div>
            <Button onClick={() => navigate('/judge-portal/cases')} className="bg-teal-800 hover:bg-teal-900">
              Open case queue <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </div>
        </section>

        <section data-tour="judge-overview-workload" aria-label="Case workload" className="mb-8 grid gap-4 sm:grid-cols-3">
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="rounded-xl bg-teal-50 p-3 text-teal-800"><FileText className="h-5 w-5" /></div>
              <div><p className="text-sm text-slate-600">Assigned and active</p><p className="text-2xl font-semibold text-slate-950">{openCases.length}</p></div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="rounded-xl bg-amber-50 p-3 text-amber-800"><AlertCircle className="h-5 w-5" /></div>
              <div><p className="text-sm text-slate-600">Ready for your review</p><p className="text-2xl font-semibold text-slate-950">{readyCases.length}</p></div>
            </CardContent>
          </Card>
          <Card className="rounded-2xl border-slate-200 shadow-sm">
            <CardContent className="flex items-center gap-4 p-5">
              <div className="rounded-xl bg-sky-50 p-3 text-sky-800"><Clock3 className="h-5 w-5" /></div>
              <div><p className="text-sm text-slate-600">Waiting for evidence</p><p className="text-2xl font-semibold text-slate-950">{waitingCases.length}</p></div>
            </CardContent>
          </Card>
        </section>

        <Card data-tour="judge-overview-queue" className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
          <CardHeader className="flex flex-col gap-3 border-b border-slate-100 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="text-lg text-slate-950">Your case queue</CardTitle>
              <CardDescription className="mt-1">Active assignments appear first. Open a case to review discussion and evidence.</CardDescription>
            </div>
            <Button variant="outline" onClick={() => navigate('/judge-portal/cases')}>View all assignments</Button>
          </CardHeader>
          <CardContent className="p-0">
            {openCases.length ? (
              <ul className="divide-y divide-slate-100">
                {openCases.slice(0, 6).map((caseItem) => (
                  <li key={caseItem.id}>
                    <button
                      type="button"
                      onClick={() => navigate(`/court-room/${caseItem.id}`)}
                      className="flex w-full flex-col gap-3 p-5 text-left transition hover:bg-slate-50 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-slate-950">{caseItem.case_number}</span>
                          <Badge variant="outline" className="border-slate-200 text-slate-700">
                            {statusLabels[caseItem.status] || caseItem.status.replace(/_/g, ' ')}
                          </Badge>
                          {caseItem.priority_level === 'urgent' || caseItem.priority_level === 'high' ? (
                            <Badge className="bg-rose-50 text-rose-800 hover:bg-rose-50">{caseItem.priority_level} priority</Badge>
                          ) : null}
                        </div>
                        <p className="mt-1 text-sm capitalize text-slate-600">{caseItem.dispute_type.replace(/_/g, ' ')}</p>
                      </div>
                      <div className="flex items-center justify-between gap-5 sm:justify-end">
                        <span className="text-sm font-medium text-slate-700">
                          ${Number(caseItem.disputed_amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </span>
                        <span className="text-xs text-slate-500">Opened {new Date(caseItem.opened_at).toLocaleDateString()}</span>
                        <ArrowRight className="h-4 w-4 text-teal-800" />
                      </div>
                    </button>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-6 py-12 text-center">
                <FileText className="mx-auto h-9 w-9 text-slate-400" />
                <p className="mt-3 font-medium text-slate-900">No active cases assigned</p>
                <p className="mt-1 text-sm text-slate-600">New assignments will appear here when they are ready for review.</p>
              </div>
            )}
          </CardContent>
        </Card>

        <Card data-tour="judge-overview-guide" className="mt-6 rounded-2xl border-teal-100 bg-teal-50/60 shadow-none">
          <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="font-semibold text-slate-900">Need a reminder of the review process?</p>
              <p className="mt-1 text-sm text-slate-600">Use the plain-language guide for impartiality, evidence, and decisions.</p>
            </div>
            <Button variant="outline" className="border-teal-200 bg-white" onClick={() => navigate('/judge-portal/guidelines')}>
              Read the review guide <ArrowRight className="ml-2 h-4 w-4" />
            </Button>
          </CardContent>
        </Card>
      </main>
    </JudgePortalLayout>
  );
};

export default JudgeDashboard;

import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, ArrowRight, CalendarDays, FileText, RefreshCw, Search } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import JudgePortalLayout from './JudgePortalLayout';
import { toast } from 'sonner';

interface AssignedCase {
  id: string;
  case_number: string;
  dispute_type: string;
  priority_level: string;
  status: string;
  disputed_amount: number;
  opened_at: string;
  resolved_at: string | null;
}

type CaseFilter = 'active' | 'completed' | 'all';

const activeStatuses = ['open', 'investigating', 'pending_evidence', 'under_review', 'escalated'];
const completedStatuses = ['resolved', 'closed'];

const statusLabels: Record<string, string> = {
  open: 'New',
  investigating: 'Evidence gathering',
  pending_evidence: 'Waiting for evidence',
  under_review: 'Ready for review',
  escalated: 'Needs attention',
  resolved: 'Resolved',
  closed: 'Closed',
};

const statusStyles: Record<string, string> = {
  open: 'border-sky-200 bg-sky-50 text-sky-800',
  investigating: 'border-amber-200 bg-amber-50 text-amber-800',
  pending_evidence: 'border-violet-200 bg-violet-50 text-violet-800',
  under_review: 'border-teal-200 bg-teal-50 text-teal-900',
  escalated: 'border-rose-200 bg-rose-50 text-rose-800',
  resolved: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  closed: 'border-slate-200 bg-slate-100 text-slate-700',
};

const JudgeCases = () => {
  const [cases, setCases] = useState<AssignedCase[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [caseFilter, setCaseFilter] = useState<CaseFilter>('active');
  const [priorityFilter, setPriorityFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const navigate = useNavigate();

  const loadCases = async () => {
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
        .select('id')
        .eq('email', user.email)
        .eq('status', 'active')
        .single();
      if (judgeError) throw judgeError;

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
            resolved_at
          )
        `)
        .eq('judge_id', judgeData.id)
        .order('assigned_at', { ascending: false });
      if (assignmentError) throw assignmentError;

      const assignedCases = (assignmentData || [])
        .map((assignment) => assignment.court_cases)
        .filter((caseItem): caseItem is AssignedCase => Boolean(caseItem));
      setCases(assignedCases);
    } catch (error) {
      console.error('Failed to load judge cases:', error);
      setLoadError(true);
      toast.error(error instanceof Error ? error.message : 'Failed to load assigned cases.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void loadCases();
  }, []);

  const filteredCases = useMemo(() => cases.filter((caseItem) => {
    const matchesText = !searchTerm.trim() ||
      `${caseItem.case_number} ${caseItem.dispute_type} ${caseItem.status}`
        .toLowerCase()
        .includes(searchTerm.trim().toLowerCase());
    const matchesGroup = caseFilter === 'all' ||
      (caseFilter === 'active' && activeStatuses.includes(caseItem.status)) ||
      (caseFilter === 'completed' && completedStatuses.includes(caseItem.status));
    const matchesPriority = priorityFilter === 'all' || caseItem.priority_level === priorityFilter;
    return matchesText && matchesGroup && matchesPriority;
  }), [cases, searchTerm, caseFilter, priorityFilter]);

  return (
    <JudgePortalLayout>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">
        <div className="mb-7 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold text-teal-800">ASSIGNMENTS</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">My cases</h1>
            <p className="mt-2 text-sm text-slate-600">Review active assignments or revisit completed cases.</p>
          </div>
          <p className="text-sm text-slate-600">{filteredCases.length} {filteredCases.length === 1 ? 'case' : 'cases'} shown</p>
        </div>

        <Card className="mb-6 rounded-2xl border-slate-200 shadow-sm">
          <CardContent className="grid gap-3 p-4 md:grid-cols-[minmax(0,1fr)_180px_180px]">
            <div className="relative">
              <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                aria-label="Search cases"
                placeholder="Search by case number, dispute type, or status"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                className="pl-9"
              />
            </div>
            <select
              aria-label="Filter cases by completion"
              value={caseFilter}
              onChange={(event) => setCaseFilter(event.target.value as CaseFilter)}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              <option value="active">Active cases</option>
              <option value="completed">Completed cases</option>
              <option value="all">All cases</option>
            </select>
            <select
              aria-label="Filter cases by priority"
              value={priorityFilter}
              onChange={(event) => setPriorityFilter(event.target.value)}
              className="h-10 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-700"
            >
              <option value="all">All priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
            </select>
          </CardContent>
        </Card>

        {isLoading ? (
          <Card className="rounded-2xl border-slate-200">
            <CardContent className="py-12 text-center text-sm text-slate-600">Loading assigned cases…</CardContent>
          </Card>
        ) : loadError ? (
          <Card className="rounded-2xl border-slate-200">
            <CardContent className="flex flex-col items-center py-12 text-center">
              <AlertCircle className="h-9 w-9 text-rose-600" />
              <p className="mt-3 font-semibold text-slate-900">Cases could not be loaded</p>
              <p className="mt-1 text-sm text-slate-600">Try again to retrieve your current assignments.</p>
              <Button className="mt-4 bg-teal-800 hover:bg-teal-900" onClick={() => void loadCases()}>
                <RefreshCw className="mr-2 h-4 w-4" /> Try again
              </Button>
            </CardContent>
          </Card>
        ) : filteredCases.length ? (
          <div className="space-y-3">
            {filteredCases.map((caseItem) => (
              <Card key={caseItem.id} className="rounded-2xl border-slate-200 shadow-sm transition hover:border-teal-200 hover:shadow-md">
                <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="font-mono text-sm font-semibold text-slate-950">{caseItem.case_number}</h2>
                      <Badge variant="outline" className={statusStyles[caseItem.status] || statusStyles.closed}>
                        {statusLabels[caseItem.status] || caseItem.status.replace(/_/g, ' ')}
                      </Badge>
                      <Badge variant="outline" className="border-slate-200 text-slate-600">
                        {caseItem.priority_level} priority
                      </Badge>
                    </div>
                    <p className="mt-2 text-sm capitalize text-slate-700">{caseItem.dispute_type.replace(/_/g, ' ')}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-500">
                      <span className="inline-flex items-center gap-1.5">
                        <CalendarDays className="h-3.5 w-3.5" />
                        Opened {new Date(caseItem.opened_at).toLocaleDateString()}
                      </span>
                      <span>
                        Disputed amount: <strong className="font-medium text-slate-700">${Number(caseItem.disputed_amount).toLocaleString('en-US', { minimumFractionDigits: 2 })}</strong>
                      </span>
                    </div>
                  </div>
                  <Button
                    variant="outline"
                    className="shrink-0 border-teal-200 text-teal-900 hover:bg-teal-50"
                    onClick={() => navigate(`/court-room/${caseItem.id}`)}
                  >
                    {activeStatuses.includes(caseItem.status) ? 'Review case' : 'View case'}
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Button>
                </CardContent>
              </Card>
            ))}
          </div>
        ) : (
          <Card className="rounded-2xl border-slate-200">
            <CardHeader className="items-center text-center">
              <FileText className="h-9 w-9 text-slate-400" />
              <CardTitle className="text-base text-slate-900">No matching cases</CardTitle>
              <CardDescription>
                {searchTerm || priorityFilter !== 'all' || caseFilter !== 'active'
                  ? 'Try adjusting your search or filters.'
                  : 'New case assignments will appear here.'}
              </CardDescription>
            </CardHeader>
          </Card>
        )}
      </main>
    </JudgePortalLayout>
  );
};

export default JudgeCases;

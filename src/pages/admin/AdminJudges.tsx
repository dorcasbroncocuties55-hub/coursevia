import { useEffect, useMemo, useState } from 'react';
import { AlertCircle, ArrowUpRight, Check, CheckCircle2, Clock3, FileText, Mail, MapPin, Phone, RefreshCw, Search, ShieldCheck, UserRound, Users, X } from 'lucide-react';
import DashboardLayout from '@/components/layouts/DashboardLayout';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

type JudgeStatus = 'pending' | 'active' | 'suspended' | 'rejected' | 'inactive';
type StatusFilter = 'all' | 'pending' | 'active' | 'suspended' | 'rejected';

interface JudgeApplication {
  id: string;
  email: string;
  full_name: string;
  phone?: string | null;
  country?: string | null;
  state?: string | null;
  timezone?: string | null;
  specialization?: string[] | null;
  years_experience?: number | null;
  professional_background?: string | null;
  confidentiality_accepted?: boolean;
  impartiality_accepted?: boolean;
  status: JudgeStatus;
  created_at: string;
}

const statusLabels: Record<JudgeStatus, string> = {
  pending: 'Awaiting review',
  active: 'Active',
  suspended: 'Suspended',
  rejected: 'Not approved',
  inactive: 'Inactive',
};

const statusStyles: Record<JudgeStatus, string> = {
  pending: 'border-amber-200 bg-amber-50 text-amber-800',
  active: 'border-emerald-200 bg-emerald-50 text-emerald-800',
  suspended: 'border-rose-200 bg-rose-50 text-rose-800',
  rejected: 'border-slate-200 bg-slate-100 text-slate-700',
  inactive: 'border-slate-200 bg-slate-100 text-slate-700',
};

const AdminJudges = () => {
  const [judges, setJudges] = useState<JudgeApplication[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('pending');
  const [selectedJudge, setSelectedJudge] = useState<JudgeApplication | null>(null);
  const [updatingJudgeId, setUpdatingJudgeId] = useState<string | null>(null);

  const fetchJudges = async () => {
    setIsLoading(true);
    setLoadError('');
    try {
      const { data, error } = await supabase
        .from('judges')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      setJudges((data || []) as JudgeApplication[]);
    } catch (error) {
      console.error('Failed to fetch judge applications:', error);
      setLoadError(error instanceof Error ? error.message : 'Could not load judge applications.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    void fetchJudges();
  }, []);

  const filteredJudges = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    return judges.filter((judge) => {
      const matchesStatus = statusFilter === 'all' || judge.status === statusFilter;
      const matchesSearch = !query ||
        judge.full_name.toLowerCase().includes(query) ||
        judge.email.toLowerCase().includes(query) ||
        (judge.specialization || []).some((item) => item.replace(/_/g, ' ').toLowerCase().includes(query));
      return matchesStatus && matchesSearch;
    });
  }, [judges, searchTerm, statusFilter]);

  const counts = {
    pending: judges.filter((judge) => judge.status === 'pending').length,
    active: judges.filter((judge) => judge.status === 'active').length,
    suspended: judges.filter((judge) => judge.status === 'suspended').length,
    total: judges.length,
  };

  const updateJudgeStatus = async (judge: JudgeApplication, newStatus: JudgeStatus) => {
    if (updatingJudgeId) return;
    setUpdatingJudgeId(judge.id);
    try {
      if (newStatus === 'active' && judge.status === 'pending') {
        const { data: { session }, error: sessionError } = await supabase.auth.getSession();
        if (sessionError) throw sessionError;
        if (!session?.access_token) throw new Error('Your administrator session has expired. Sign in again.');

        const response = await fetch(`/api/admin/judges/${judge.id}/approve`, {
          method: 'POST',
          headers: { Authorization: `Bearer ${session.access_token}` },
        });
        const result = await response.json();
        if (!response.ok) throw new Error(result.message || 'Could not approve this application.');

        setJudges((current) => current.map((item) => item.id === judge.id
          ? { ...item, id: result.judgeId || item.id, status: 'active' }
          : item));
        setSelectedJudge(null);
        toast.success(result.message || 'Application approved and invitation sent.');
        return;
      }

      const { error } = await supabase
        .from('judges')
        .update({ status: newStatus, updated_at: new Date().toISOString() })
        .eq('id', judge.id);
      if (error) throw error;

      setJudges((current) => current.map((item) =>
        item.id === judge.id ? { ...item, status: newStatus } : item,
      ));
      setSelectedJudge(null);
      toast.success(`Application updated: ${statusLabels[newStatus].toLowerCase()}.`);
    } catch (error) {
      console.error('Failed to update judge application:', error);
      toast.error(error instanceof Error ? error.message : 'Could not update this application.');
    } finally {
      setUpdatingJudgeId(null);
    }
  };

  const tabs: { label: string; value: StatusFilter; count: number }[] = [
    { label: 'Needs review', value: 'pending', count: counts.pending },
    { label: 'Active', value: 'active', count: counts.active },
    { label: 'Suspended', value: 'suspended', count: counts.suspended },
    { label: 'Not approved', value: 'rejected', count: judges.filter((judge) => judge.status === 'rejected').length },
    { label: 'All applications', value: 'all', count: counts.total },
  ];

  return (
    <DashboardLayout role="admin">
      <main className="mx-auto max-w-7xl space-y-7">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-sm font-semibold tracking-wide text-teal-800">PEOPLE & ACCESS</p>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Judge applications</h1>
            <p className="mt-2 max-w-2xl text-sm text-slate-600">
              Review applicants, check their experience, and send an activation invitation when approving.
            </p>
          </div>
          <Button variant="outline" onClick={() => void fetchJudges()} disabled={isLoading}>
            <RefreshCw className={`mr-2 h-4 w-4 ${isLoading ? 'animate-spin' : ''}`} />
            Refresh
          </Button>
        </header>

        <section aria-label="Judge application summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {[
            { label: 'Awaiting review', count: counts.pending, icon: Clock3, color: 'text-amber-800', bg: 'bg-amber-50' },
            { label: 'Active judges', count: counts.active, icon: CheckCircle2, color: 'text-emerald-800', bg: 'bg-emerald-50' },
            { label: 'Suspended access', count: counts.suspended, icon: ShieldCheck, color: 'text-rose-800', bg: 'bg-rose-50' },
            { label: 'Total applications', count: counts.total, icon: Users, color: 'text-teal-900', bg: 'bg-teal-50' },
          ].map(({ label, count, icon: Icon, color, bg }) => (
            <Card key={label} className="rounded-2xl border-slate-200 shadow-sm">
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-sm text-slate-600">{label}</p>
                  <p className="mt-1 text-2xl font-semibold text-slate-950">{count}</p>
                </div>
                <span className={`rounded-xl p-3 ${bg} ${color}`}><Icon className="h-5 w-5" /></span>
              </CardContent>
            </Card>
          ))}
        </section>

        <Card className="overflow-hidden rounded-2xl border-slate-200 shadow-sm">
          <div className="border-b border-slate-100 px-5 pt-5 sm:px-6">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-lg font-semibold text-slate-950">Applications</h2>
                <p className="mt-1 text-sm text-slate-600">Open an application to review details before taking action.</p>
              </div>
              <div className="relative w-full sm:max-w-xs">
                <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <Input
                  aria-label="Search applications"
                  placeholder="Search name, email, or area"
                  value={searchTerm}
                  onChange={(event) => setSearchTerm(event.target.value)}
                  className="pl-9"
                />
              </div>
            </div>
            <nav aria-label="Filter applications" className="mt-5 flex gap-1 overflow-x-auto">
              {tabs.map((tab) => (
                <button
                  key={tab.value}
                  type="button"
                  onClick={() => setStatusFilter(tab.value)}
                  aria-current={statusFilter === tab.value ? 'page' : undefined}
                  className={`inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm font-medium transition ${
                    statusFilter === tab.value
                      ? 'border-teal-800 text-teal-900'
                      : 'border-transparent text-slate-500 hover:text-slate-900'
                  }`}
                >
                  {tab.label}
                  <span className={`rounded-full px-2 py-0.5 text-xs ${statusFilter === tab.value ? 'bg-teal-50 text-teal-900' : 'bg-slate-100 text-slate-600'}`}>
                    {tab.count}
                  </span>
                </button>
              ))}
            </nav>
          </div>

          <CardContent className="p-0">
            {loadError ? (
              <div className="p-5">
                <Alert variant="destructive">
                  <AlertCircle className="h-4 w-4" />
                  <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
                    <span>Could not load applications: {loadError}</span>
                    <Button size="sm" variant="outline" onClick={() => void fetchJudges()}>Try again</Button>
                  </AlertDescription>
                </Alert>
              </div>
            ) : isLoading ? (
              <div className="space-y-3 p-5">
                {[1, 2, 3].map((item) => (
                  <div key={item} className="h-24 animate-pulse rounded-xl bg-slate-100" />
                ))}
              </div>
            ) : filteredJudges.length ? (
              <ul className="divide-y divide-slate-100">
                {filteredJudges.map((judge) => (
                  <li key={judge.id}>
                    <div className="flex flex-col gap-4 p-5 transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between sm:px-6">
                      <button
                        type="button"
                        onClick={() => setSelectedJudge(judge)}
                        className="flex min-w-0 flex-1 items-start gap-3 text-left"
                      >
                        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-teal-50 text-sm font-semibold text-teal-900">
                          {judge.full_name.split(/\s+/).slice(0, 2).map((part) => part[0]).join('').toUpperCase()}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-slate-950">{judge.full_name}</span>
                            <Badge variant="outline" className={statusStyles[judge.status] || statusStyles.inactive}>
                              {statusLabels[judge.status] || judge.status}
                            </Badge>
                          </span>
                          <span className="mt-1 block break-all text-sm text-slate-600">{judge.email}</span>
                          <span className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                            <span>{judge.years_experience ?? 0} years’ experience</span>
                            <span>{(judge.specialization || []).map((area) => area.replace(/_/g, ' ')).join(', ') || 'No area selected'}</span>
                            <span>Applied {new Date(judge.created_at).toLocaleDateString()}</span>
                          </span>
                        </span>
                      </button>
                      <div className="flex shrink-0 flex-wrap items-center gap-2 pl-14 sm:pl-0">
                        <Button variant="outline" size="sm" onClick={() => setSelectedJudge(judge)}>
                          Review details <ArrowUpRight className="ml-1.5 h-4 w-4" />
                        </Button>
                        {judge.status === 'pending' && (
                          <Button
                            size="sm"
                            onClick={() => void updateJudgeStatus(judge, 'active')}
                            disabled={Boolean(updatingJudgeId)}
                            className="bg-teal-800 hover:bg-teal-900"
                          >
                            {updatingJudgeId === judge.id ? 'Sending invite…' : 'Approve & invite'}
                          </Button>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="px-5 py-14 text-center">
                <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-slate-100 text-slate-500"><FileText className="h-5 w-5" /></span>
                <h3 className="mt-4 font-semibold text-slate-950">
                  {statusFilter === 'pending' && !searchTerm ? 'You’re all caught up' : 'No applications found'}
                </h3>
                <p className="mx-auto mt-1 max-w-md text-sm text-slate-600">
                  {statusFilter === 'pending' && !searchTerm
                    ? 'There are no applications waiting for review right now.'
                    : 'Try a different status filter or search term.'}
                </p>
              </div>
            )}
          </CardContent>
        </Card>

        <Dialog open={Boolean(selectedJudge)} onOpenChange={(open) => !open && setSelectedJudge(null)}>
          <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
            {selectedJudge && (
              <>
                <DialogHeader>
                  <div className="flex flex-wrap items-center gap-2">
                    <DialogTitle className="text-xl text-slate-950">{selectedJudge.full_name}</DialogTitle>
                    <Badge variant="outline" className={statusStyles[selectedJudge.status] || statusStyles.inactive}>
                      {statusLabels[selectedJudge.status] || selectedJudge.status}
                    </Badge>
                  </div>
                  <DialogDescription>Application details submitted {new Date(selectedJudge.created_at).toLocaleString()}.</DialogDescription>
                </DialogHeader>

                <div className="grid gap-5 py-2 sm:grid-cols-2">
                  <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-950">Contact details</h3>
                    <p className="flex items-start gap-2 break-all text-sm text-slate-700"><Mail className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />{selectedJudge.email}</p>
                    {selectedJudge.phone && <p className="flex items-start gap-2 text-sm text-slate-700"><Phone className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />{selectedJudge.phone}</p>}
                    {(selectedJudge.country || selectedJudge.state) && (
                      <p className="flex items-start gap-2 text-sm text-slate-700">
                        <MapPin className="mt-0.5 h-4 w-4 shrink-0 text-slate-400" />
                        {[selectedJudge.state, selectedJudge.country].filter(Boolean).join(', ')}
                      </p>
                    )}
                    {selectedJudge.timezone && <p className="text-sm text-slate-600">Time zone: {selectedJudge.timezone}</p>}
                  </section>

                  <section className="space-y-3 rounded-xl border border-slate-200 p-4">
                    <h3 className="text-sm font-semibold text-slate-950">Experience</h3>
                    <p className="flex items-center gap-2 text-sm text-slate-700"><UserRound className="h-4 w-4 text-slate-400" />{selectedJudge.years_experience ?? 0} years of relevant experience</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedJudge.specialization || []).length ? selectedJudge.specialization?.map((area) => (
                        <Badge key={area} variant="secondary" className="capitalize">{area.replace(/_/g, ' ')}</Badge>
                      )) : <span className="text-sm text-slate-500">No experience area selected</span>}
                    </div>
                  </section>

                  <section className="space-y-2 rounded-xl border border-slate-200 p-4 sm:col-span-2">
                    <h3 className="text-sm font-semibold text-slate-950">Applicant’s approach</h3>
                    <p className="whitespace-pre-wrap text-sm leading-6 text-slate-700">
                      {selectedJudge.professional_background || 'No written background was provided.'}
                    </p>
                  </section>

                  <section className="space-y-2 rounded-xl border border-slate-200 p-4 sm:col-span-2">
                    <h3 className="text-sm font-semibold text-slate-950">Application commitments</h3>
                    <p className="flex items-center gap-2 text-sm text-slate-700">
                      {selectedJudge.confidentiality_accepted ? <Check className="h-4 w-4 text-emerald-700" /> : <X className="h-4 w-4 text-rose-700" />}
                      Confidentiality commitment
                    </p>
                    <p className="flex items-center gap-2 text-sm text-slate-700">
                      {selectedJudge.impartiality_accepted ? <Check className="h-4 w-4 text-emerald-700" /> : <X className="h-4 w-4 text-rose-700" />}
                      Impartiality commitment
                    </p>
                  </section>
                </div>

                {selectedJudge.status === 'pending' && (
                  <div className="flex flex-col-reverse gap-2 border-t border-slate-100 pt-4 sm:flex-row sm:justify-end">
                    <Button
                      variant="outline"
                      onClick={() => void updateJudgeStatus(selectedJudge, 'rejected')}
                      disabled={Boolean(updatingJudgeId)}
                      className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                    >
                      Not approved
                    </Button>
                    <Button
                      onClick={() => void updateJudgeStatus(selectedJudge, 'active')}
                      disabled={Boolean(updatingJudgeId)}
                      className="bg-teal-800 hover:bg-teal-900"
                    >
                      {updatingJudgeId === selectedJudge.id ? 'Sending invite…' : 'Approve & send activation invite'}
                    </Button>
                  </div>
                )}
                {selectedJudge.status === 'active' && (
                  <div className="flex justify-end border-t border-slate-100 pt-4">
                    <Button
                      variant="outline"
                      onClick={() => void updateJudgeStatus(selectedJudge, 'suspended')}
                      disabled={Boolean(updatingJudgeId)}
                      className="text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                    >
                      Suspend portal access
                    </Button>
                  </div>
                )}
                {selectedJudge.status === 'suspended' && (
                  <div className="flex justify-end border-t border-slate-100 pt-4">
                    <Button
                      onClick={() => void updateJudgeStatus(selectedJudge, 'active')}
                      disabled={Boolean(updatingJudgeId)}
                      className="bg-teal-800 hover:bg-teal-900"
                    >
                      Restore portal access
                    </Button>
                  </div>
                )}
              </>
            )}
          </DialogContent>
        </Dialog>
      </main>
    </DashboardLayout>
  );
};

export default AdminJudges;

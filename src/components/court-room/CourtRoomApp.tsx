// Main Court Room Application - Integrates all dispute resolution components
import React, { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '../../integrations/supabase/client';
import { useAuth } from '../../hooks/useAuth';
import CourtRoomDiscussion from './CourtRoomDiscussion';
import EvidenceUpload from './EvidenceUpload';
import EvidenceGallery from './EvidenceGallery';
import JudgeDecisionPanel from '../judge-portal/JudgeDecisionPanel';
import { LoadingSpinner } from '../ui/LoadingSpinner';
import ProfileAvatar from '../shared/ProfileAvatar';
import PortalTour from '../onboarding/PortalTour';
import { courtTourSteps } from '../onboarding/portalTourSteps';
import { Alert, AlertDescription } from '../ui/alert';
import { Button } from '../ui/button';
import { Badge } from '../ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '../ui/card';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '../ui/tabs';
import {
  Scale,
  MessageSquare,
  FileText,
  Clock,
  AlertTriangle,
  CheckCircle,
  XCircle,
  User,
  Gavel,
  ShieldCheck,
  CalendarDays,
  ArrowUpRight,
} from 'lucide-react';

interface CourtCase {
  id: string;
  case_number: string;
  dispute_type: string;
  status: string;
  priority_level: 'low' | 'medium' | 'high' | 'urgent';
  disputed_amount: number;
  created_at: string;
  opened_at: string;
  resolved_at: string | null;
  refund_amount: number | null;
  learner_id: string;
  provider_id: string;
  assigned_judge_id: string | null;
  case_participants: Array<{
    participant_id: string;
    participant_type: 'learner' | 'provider' | 'judge';
    full_name?: string;
    avatar_url?: string;
  }>;
  judges?: {
    id: string;
    email: string;
    full_name: string;
    specialization: string[];
  };
}

export const CourtRoomApp: React.FC = () => {
  const { caseId } = useParams<{ caseId: string }>();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [courtCase, setCourtCase] = useState<CourtCase | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('chat');
  const [userRole, setUserRole] = useState<'learner' | 'provider' | 'judge' | null>(null);
  const [accessLevel, setAccessLevel] = useState<'full' | 'restricted' | 'mercy' | 'none'>('none');
  const [judgeId, setJudgeId] = useState<string | null>(null);
  const [evidenceRefreshKey, setEvidenceRefreshKey] = useState(0);

  // Load court case data and determine user access
  useEffect(() => {
    if (!caseId || !user) {
      setLoading(false);
      return;
    }
    loadCourtCase();
  }, [caseId, user]);

  const loadCourtCase = async () => {
    try {
      setLoading(true);
      setError(null);

      // Fetch court case with all related data
      const { data: caseData, error: caseError } = await supabase
        .from('court_cases')
        .select(`
          *,
          case_participants (
            participant_id,
            participant_type
          ),
          judges (
            id,
            email,
            full_name,
            specialization
          )
        `)
        .eq('id', caseId)
        .single();

      if (caseError) throw caseError;
      if (!caseData) throw new Error('Case not found');

      const participantIds = caseData.case_participants
        .filter((participant) => participant.participant_type !== 'judge')
        .map((participant) => participant.participant_id);
      const { data: profiles, error: profilesError } = participantIds.length
        ? await supabase
            .from('profiles')
            .select('user_id, full_name, avatar_url')
            .in('user_id', participantIds)
        : { data: [], error: null };
      if (profilesError) throw profilesError;

      const enrichedCase = {
        ...caseData,
        case_participants: caseData.case_participants.map((participant) => ({
          ...participant,
          ...profiles?.find((profile) => profile.user_id === participant.participant_id),
        })),
      } as CourtCase;
      setCourtCase(enrichedCase);

      // Determine user role and access level
      await determineUserAccess(enrichedCase);

    } catch (err) {
      console.error('Error loading court case:', err);
      setError(err instanceof Error ? err.message : 'Failed to load case');
    } finally {
      setLoading(false);
    }
  };

  const determineUserAccess = async (caseData: CourtCase) => {
    if (caseData.judges?.email?.toLowerCase() === user?.email?.toLowerCase()) {
      setUserRole('judge');
      setJudgeId(caseData.judges.id);
      setAccessLevel('full');
      return;
    }

    // Check if user is a participant
    const participant = caseData.case_participants.find(p => p.participant_id === user?.id);
    if (!participant || participant.participant_type === 'judge') {
      setUserRole(null);
      setJudgeId(null);
      setAccessLevel('none');
      return;
    }

    setJudgeId(null);
    setUserRole(participant.participant_type);

    // For providers, check restriction status
    if (participant.participant_type === 'provider') {
      try {
        const response = await fetch(`/api/court/provider/restrictions/${user?.id}`, {
          headers: { 'x-user-id': user?.id || '' }
        });
        if (!response.ok) throw new Error(`Restriction check failed (${response.status})`);
        const data = await response.json();

        if (data.success) {
          if (!data.isRestricted) {
            setAccessLevel('full');
          } else if (data.mercyWindow?.hasAccess) {
            setAccessLevel('mercy');
          } else {
            setAccessLevel('restricted');
          }
        } else {
          throw new Error(data.message || 'Restriction status unavailable');
        }
      } catch (err) {
        console.error('Error checking provider restrictions:', err);
        setAccessLevel('restricted');
      }
    } else {
      // Learners have full access
      setAccessLevel('full');
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case 'open': return 'bg-sky-50 text-sky-800 ring-sky-200';
      case 'investigating':
      case 'in_progress': return 'bg-amber-50 text-amber-800 ring-amber-200';
      case 'pending_evidence': return 'bg-violet-50 text-violet-800 ring-violet-200';
      case 'under_review': return 'bg-orange-50 text-orange-800 ring-orange-200';
      case 'resolved': return 'bg-emerald-50 text-emerald-800 ring-emerald-200';
      case 'closed': return 'bg-slate-100 text-slate-700 ring-slate-200';
      default: return 'bg-slate-100 text-slate-700 ring-slate-200';
    }
  };

  const getPriorityColor = (priority: string) => {
    switch (priority) {
      case 'urgent': return 'bg-rose-50 text-rose-800 ring-rose-200';
      case 'high': return 'bg-orange-50 text-orange-800 ring-orange-200';
      case 'medium': return 'bg-amber-50 text-amber-800 ring-amber-200';
      case 'low': return 'bg-emerald-50 text-emerald-800 ring-emerald-200';
      default: return 'bg-slate-100 text-slate-700 ring-slate-200';
    }
  };

  const renderAccessDenied = () => (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
      <Card className="max-w-md w-full">
        <CardContent className="pt-6">
          <div className="text-center">
            <XCircle className="mx-auto h-12 w-12 text-rose-500 mb-4" />
            <h3 className="text-lg font-semibold text-gray-900 mb-2">
              Access Denied
            </h3>
            <p className="text-gray-600 mb-4">
              You don't have permission to view this court case.
            </p>
            <Button onClick={() => navigate('/dashboard')} variant="outline">
              Return to Dashboard
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <LoadingSpinner />
      </div>
    );
  }

  if (error) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center px-4">
        <Card className="max-w-lg w-full">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-slate-900">
              <AlertTriangle className="h-5 w-5 text-rose-600" />
              Could not load this case
            </CardTitle>
          </CardHeader>
          <CardContent>
            <Alert className="mb-4">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
            <Button onClick={() => void loadCourtCase()} variant="outline">Try again</Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (!courtCase || accessLevel === 'none') {
    return renderAccessDenied();
  }

  const stages = [
    { key: 'open', label: 'Opened' },
    { key: 'investigating', label: 'Evidence gathering' },
    { key: 'under_review', label: 'Judge review' },
    { key: 'resolved', label: 'Decision' },
  ];
  const stageIndexByStatus: Record<string, number> = {
    open: 0,
    investigating: 1,
    in_progress: 1,
    pending_evidence: 1,
    under_review: 2,
    escalated: 2,
    resolved: 3,
    closed: 3,
  };
  const stageIndex = stageIndexByStatus[courtCase.status] ?? 0;
  const statusLabel = courtCase.status.replace(/_/g, ' ');
  const canSubmitEvidence = Boolean(userRole);

  return (
    <div className="min-h-screen bg-[#f5f7fa] text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex min-h-20 max-w-7xl items-center justify-between gap-2 px-4 py-3 sm:gap-4 sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <div className="rounded-xl bg-teal-50 p-2.5 text-teal-800">
              <Scale className="h-6 w-6" />
            </div>
            <div className="min-w-0">
              <p className="truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-teal-800 sm:text-xs sm:tracking-[0.16em]">Coursevia · Resolution center</p>
              <h1 className="truncate text-lg font-semibold text-slate-950 sm:text-xl">Case {courtCase.case_number}</h1>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2 sm:gap-3">
            {userRole && (
              <span className="hidden items-center gap-1.5 rounded-full border border-slate-200 px-3 py-1.5 text-sm font-medium capitalize text-slate-700 sm:inline-flex">
                {userRole === 'judge' ? <Gavel className="h-4 w-4" /> : <User className="h-4 w-4" />}
                {userRole}
              </span>
            )}
            <Button onClick={() => navigate(userRole === 'judge' ? '/judge-portal/cases' : '/dashboard')} variant="outline" size="sm" className="px-2.5 sm:px-3">
              <span className="sm:hidden">Back</span>
              <span className="hidden sm:inline">{userRole === 'judge' ? 'Back to cases' : 'Back to dashboard'}</span>
            </Button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8 lg:px-8">
        {userRole === 'provider' && accessLevel === 'restricted' && (
          <div className="flex items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-amber-950">
            <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-amber-700" />
            <div>
              <p className="font-semibold">Your provider dashboard is restricted while this case is active.</p>
              <p className="mt-1 text-sm text-amber-900">You can still participate here, respond to the case, and submit evidence.</p>
            </div>
          </div>
        )}

        {accessLevel === 'mercy' && (
          <div className="flex items-center gap-2 rounded-xl border border-sky-200 bg-sky-50 px-4 py-3 text-sm text-sky-900">
            <Clock className="h-4 w-4 shrink-0" />
            Temporary provider portal access is active during the mercy window.
          </div>
        )}

        <section data-tour="court-case-summary" className="overflow-hidden rounded-2xl bg-[#102e3b] text-white shadow-sm">
          <div className="grid gap-6 px-5 py-6 sm:px-7 lg:grid-cols-[minmax(0,1fr)_300px] lg:items-center lg:px-8">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <Badge className={`ring-1 ring-inset ${getStatusColor(courtCase.status)}`}>
                  {statusLabel}
                </Badge>
                <Badge className={`ring-1 ring-inset ${getPriorityColor(courtCase.priority_level)}`}>
                  {courtCase.priority_level} priority
                </Badge>
                <span className="text-sm text-slate-300">{courtCase.dispute_type.replace(/_/g, ' ')}</span>
              </div>
              <h2 className="mt-4 max-w-2xl text-2xl font-semibold leading-tight sm:text-3xl">
                A clear, shared space to resolve this case
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-slate-300">
                Review the case record, share relevant evidence, and follow each update through to the judge’s decision.
              </p>
            </div>
            <div className="rounded-xl border border-white/10 bg-white/5 p-4 sm:p-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-300">Disputed amount</p>
              <p className="mt-1 text-3xl font-semibold">${Number(courtCase.disputed_amount).toLocaleString()}</p>
              {courtCase.refund_amount !== null && (
                <p className="mt-2 text-sm text-emerald-200">
                  Approved refund: ${Number(courtCase.refund_amount).toLocaleString()}
                </p>
              )}
            </div>
          </div>
          <div data-tour="court-case-progress" className="border-t border-white/10 px-5 py-4 sm:px-7 lg:px-8">
            <ol className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-4 sm:gap-4">
              {stages.map((stage, index) => {
                const complete = index < stageIndex || courtCase.status === 'resolved' || courtCase.status === 'closed';
                const active = index === stageIndex && !complete;
                return (
                  <li key={stage.key} className="flex min-w-0 items-center gap-2.5 sm:gap-3">
                    <span className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-xs font-semibold ${
                      complete ? 'bg-teal-400 text-slate-950' : active ? 'bg-white text-slate-900' : 'border border-white/25 text-slate-300'
                    }`}>
                      {complete ? <CheckCircle className="h-4 w-4" /> : index + 1}
                    </span>
                    <span className={`min-w-0 text-xs leading-4 sm:text-sm ${active || complete ? 'font-medium text-white' : 'text-slate-400'}`}>{stage.label}</span>
                  </li>
                );
              })}
            </ol>
          </div>
        </section>

        <div className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Case opened</p>
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold text-slate-900">
              <CalendarDays className="h-4 w-4 text-teal-700" />
              {new Date(courtCase.opened_at || courtCase.created_at).toLocaleDateString()}
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Assigned judge</p>
            <p className="mt-2 flex min-w-0 items-center gap-2 text-sm font-semibold text-slate-900">
              <Gavel className="h-4 w-4 text-teal-700" />
              <span className="truncate">{courtCase.judges?.full_name || 'Awaiting assignment'}</span>
            </p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Your case access</p>
            <p className="mt-2 flex items-center gap-2 text-sm font-semibold capitalize text-slate-900">
              <ShieldCheck className="h-4 w-4 text-teal-700" />
              {accessLevel === 'restricted' ? 'Court room available' : accessLevel}
            </p>
          </div>
        </div>

        <Tabs data-tour="court-tabs" value={activeTab} onValueChange={setActiveTab} className="min-w-0 space-y-5">
          <TabsList className={`grid h-auto w-full ${userRole === 'judge' && !['resolved', 'closed'].includes(courtCase.status) ? 'grid-cols-2 sm:grid-cols-4' : 'grid-cols-2 sm:grid-cols-3'} rounded-xl bg-white p-1.5 shadow-sm ring-1 ring-slate-200`}>
            <TabsTrigger value="chat" className="min-w-0 gap-1 rounded-lg px-1.5 py-2.5 text-xs leading-4 data-[state=active]:bg-teal-50 data-[state=active]:text-teal-900 sm:gap-2 sm:px-3 sm:text-sm">
              <MessageSquare className="h-4 w-4 shrink-0" />
              <span className="sm:hidden">Chat</span>
              <span className="hidden sm:inline">Discussion</span>
            </TabsTrigger>
            <TabsTrigger value="evidence" className="min-w-0 gap-1 rounded-lg px-1.5 py-2.5 text-xs leading-4 data-[state=active]:bg-teal-50 data-[state=active]:text-teal-900 sm:gap-2 sm:px-3 sm:text-sm">
              <FileText className="h-4 w-4 shrink-0" />
              <span>Evidence</span>
            </TabsTrigger>
            <TabsTrigger value="details" className="min-w-0 gap-1 rounded-lg px-1.5 py-2.5 text-xs leading-4 data-[state=active]:bg-teal-50 data-[state=active]:text-teal-900 sm:gap-2 sm:px-3 sm:text-sm">
              <Scale className="h-4 w-4 shrink-0" />
              <span className="sm:hidden">Details</span>
              <span className="hidden sm:inline">Case details</span>
            </TabsTrigger>
            {userRole === 'judge' && !['resolved', 'closed'].includes(courtCase.status) && (
              <TabsTrigger value="decision" className="min-w-0 gap-1 rounded-lg px-1.5 py-2.5 text-xs leading-4 data-[state=active]:bg-teal-50 data-[state=active]:text-teal-900 sm:gap-2 sm:px-3 sm:text-sm">
                <Gavel className="h-4 w-4 shrink-0" />
                <span className="sm:hidden">Decide</span>
                <span className="hidden sm:inline">Review decision</span>
              </TabsTrigger>
            )}
          </TabsList>

          <TabsContent value="chat" className="mt-0">
            {user && userRole && (
              <CourtRoomDiscussion
                caseId={caseId!}
                userId={user.id}
                judgeId={judgeId || undefined}
                userRole={userRole}
              />
            )}
          </TabsContent>

          <TabsContent value="evidence" className="mt-0">
            <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_360px]">
              <EvidenceGallery
                caseId={caseId!}
                userRole={userRole!}
                canUpload={canSubmitEvidence}
                refreshKey={evidenceRefreshKey}
              />
              {canSubmitEvidence && (
                <EvidenceUpload
                  caseId={caseId!}
                  userId={userRole === 'judge' ? undefined : user?.id}
                  judgeId={userRole === 'judge' ? judgeId || undefined : undefined}
                  userRole={userRole!}
                  onEvidenceUploaded={() => setEvidenceRefreshKey((key) => key + 1)}
                />
              )}
            </div>
          </TabsContent>

          <TabsContent value="details" className="mt-0 space-y-5">
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.3fr)_minmax(280px,0.7fr)]">
              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base">Case record</CardTitle>
                </CardHeader>
                <CardContent className="grid gap-x-8 gap-y-5 sm:grid-cols-2">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Case number</p>
                    <p className="mt-1 font-mono text-sm font-semibold text-slate-900">{courtCase.case_number}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Status</p>
                    <Badge className={`mt-1 ring-1 ring-inset ${getStatusColor(courtCase.status)}`}>{statusLabel}</Badge>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Dispute type</p>
                    <p className="mt-1 text-sm font-semibold capitalize text-slate-900">{courtCase.dispute_type.replace(/_/g, ' ')}</p>
                  </div>
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Opened</p>
                    <p className="mt-1 text-sm font-semibold text-slate-900">{new Date(courtCase.opened_at || courtCase.created_at).toLocaleString()}</p>
                  </div>
                  {courtCase.resolved_at && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Decision date</p>
                      <p className="mt-1 text-sm font-semibold text-slate-900">{new Date(courtCase.resolved_at).toLocaleString()}</p>
                    </div>
                  )}
                  {courtCase.refund_amount !== null && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">Approved refund amount</p>
                      <p className="mt-1 text-sm font-semibold text-emerald-700">${Number(courtCase.refund_amount).toLocaleString()}</p>
                    </div>
                  )}
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base">People on this case</CardTitle>
                </CardHeader>
                <CardContent className="space-y-3">
                  {courtCase.case_participants
                    .filter((participant) => participant.participant_type !== 'judge')
                    .map((participant) => (
                      <div key={participant.participant_id} className="flex min-w-0 items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 p-3">
                        <ProfileAvatar
                          src={participant.avatar_url}
                          name={participant.full_name || participant.participant_type}
                          className="h-11 w-11 border-2 border-white shadow-sm"
                          fallbackClassName="bg-teal-100 font-semibold text-teal-900"
                        />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">{participant.full_name || (participant.participant_type === 'learner' ? 'Learner' : 'Provider')}</p>
                          <p className="text-xs capitalize text-slate-500">{participant.participant_type}</p>
                        </div>
                      </div>
                    ))}
                  <div className="flex min-w-0 items-center gap-3 border-t border-slate-100 pt-4">
                    <ProfileAvatar
                      name={courtCase.judges?.full_name || 'Judge'}
                      className="h-11 w-11 border-2 border-white bg-teal-50 shadow-sm"
                      fallbackClassName="bg-teal-100 font-semibold text-teal-900"
                    />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{courtCase.judges?.full_name || 'Judge not assigned'}</p>
                      <p className="truncate text-xs text-slate-500">{courtCase.judges?.specialization?.join(', ') || 'Presiding judge'}</p>
                    </div>
                  </div>
                </CardContent>
              </Card>
            </div>

            <Card className="rounded-2xl border-teal-100 bg-teal-50/60 shadow-none">
              <CardContent className="flex flex-col gap-3 py-5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <p className="font-semibold text-slate-900">Need to add something to the record?</p>
                  <p className="mt-1 text-sm text-slate-600">Share relevant files in Evidence or post an update in Discussion.</p>
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <Button variant="outline" className="w-full border-teal-200 bg-white sm:w-auto" onClick={() => setActiveTab('evidence')}>
                    Add evidence <ArrowUpRight className="ml-1 h-4 w-4" />
                  </Button>
                  <Button className="w-full bg-teal-800 hover:bg-teal-900 sm:w-auto" onClick={() => setActiveTab('chat')}>
                    Discussion <MessageSquare className="ml-1 h-4 w-4" />
                  </Button>
                </div>
              </CardContent>
            </Card>
          </TabsContent>

          {userRole === 'judge' && judgeId && !['resolved', 'closed'].includes(courtCase.status) && (
            <TabsContent value="decision" className="mt-0">
              <JudgeDecisionPanel
                caseId={caseId!}
                judgeId={judgeId}
                onDecisionMade={() => {
                  setActiveTab('details');
                  void loadCourtCase();
                }}
              />
            </TabsContent>
          )}
        </Tabs>
      </main>
      {userRole && (
        <PortalTour
          tourId={`court-${userRole}`}
          steps={courtTourSteps(userRole === 'judge' ? 'judge' : userRole)}
        />
      )}
    </div>
  );
};
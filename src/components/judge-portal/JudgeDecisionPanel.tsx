import { useState, useEffect } from "react";
import { Gavel, DollarSign, FileText, CheckCircle, XCircle, AlertTriangle, Clock, Scale, Send, Eye, EyeOff, Unlock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";

interface DecisionPanelProps {
  caseId: string;
  judgeId: string;
  onDecisionMade: () => void;
}

interface CaseDetails {
  id: string;
  case_number: string;
  dispute_type: string;
  priority_level: string;
  status: string;
  disputed_amount: number;
  refund_amount?: number | null;
  learner_id: string;
  provider_id: string;
  opened_at: string;
  complexity_score: number;
  refunds: {
    id: string;
    amount: number;
    reason: string;
    payment_type: string;
    content_title?: string;
  };
}

interface Evidence {
  id: string;
  title: string;
  description?: string;
  evidence_type: string;
  evidence_weight: string;
  submitter_type: string;
  verified: boolean;
  created_at: string;
}

export default function JudgeDecisionPanel({ caseId, judgeId, onDecisionMade }: DecisionPanelProps) {
  const [caseDetails, setCaseDetails] = useState<CaseDetails | null>(null);
  const [evidence, setEvidence] = useState<Evidence[]>([]);
  const [decision, setDecision] = useState<'approve' | 'reject' | ''>('');
  const [refundAmount, setRefundAmount] = useState<string>('');
  const [refundAmountError, setRefundAmountError] = useState('');
  const [reasoning, setReasoning] = useState('');
  const [reviewConfirmed, setReviewConfirmed] = useState(false);
  const [showInternalNotes, setShowInternalNotes] = useState(false);
  const [internalNotes, setInternalNotes] = useState('');
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [precedentCases, setPrecedentCases] = useState<any[]>([]);

  // Judge-granted access state
  const [showGrantAccess, setShowGrantAccess] = useState(false);
  const [grantDuration, setGrantDuration] = useState<30 | 60 | 120>(60);
  const [grantReason, setGrantReason] = useState('');
  const [granting, setGranting] = useState(false);
  const [grantSuccess, setGrantSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!caseId || !judgeId) return;

    const fetchCaseData = async () => {
      try {
        // Fetch case details
        const { data: caseData, error: caseError } = await supabase
          .from('court_cases')
          .select(`
            *,
            refunds(*)
          `)
          .eq('id', caseId)
          .single();

        if (caseError) throw caseError;
        setCaseDetails(caseData);
        setRefundAmount(caseData.disputed_amount.toString());

        // Fetch evidence
        const { data: evidenceData, error: evidenceError } = await supabase
          .from('dispute_evidence')
          .select('*')
          .eq('case_id', caseId)
          .order('created_at', { ascending: false });

        if (evidenceError) throw evidenceError;
        setEvidence(evidenceData || []);

        // Fetch similar precedent cases
        const { data: precedentData, error: precedentError } = await supabase
          .from('court_cases')
          .select('case_number, dispute_type, disputed_amount, refund_amount, status')
          .eq('dispute_type', caseData.dispute_type)
          .eq('status', 'resolved')
          .neq('id', caseId)
          .limit(5);

        if (!precedentError && precedentData) {
          setPrecedentCases(precedentData);
        }

      } catch (error) {
        console.error('Error fetching case data:', error);
      } finally {
        setLoading(false);
      }
    };

    fetchCaseData();
  }, [caseId, judgeId]);

  const handleGrantAccess = async () => {
    if (!grantReason.trim() || granting) return;
    setGranting(true);
    try {
      const response = await fetch(`/api/court/case/${caseId}/grant-access`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-judge-id': judgeId,
        },
        body: JSON.stringify({
          durationMinutes: grantDuration,
          reason: grantReason.trim(),
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.message || 'Failed to grant access');
      const expiresAt = new Date(data.access.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setGrantSuccess(`Access granted for ${grantDuration} minutes — expires at ${expiresAt}. Provider has been emailed.`);
      setGrantReason('');
      setShowGrantAccess(false);

      // Log internal note about the grant
      const { error: logError } = await supabase.from('case_messages').insert({
        case_id: caseId,
        sender_id: judgeId,
        sender_type: 'judge',
        message_type: 'text',
        content: `[JUDGE ACTION] Granted provider temporary portal access for ${grantDuration} minutes.\nReason: ${grantReason.trim()}`,
        is_internal: true,
        visible_to: ['judge'],
      });
      if (logError) {
        console.error('Provider access was granted but the internal activity note could not be saved:', logError);
        toast.error('Access was granted, but the internal activity note could not be saved.');
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Could not grant access.');
    } finally {
      setGranting(false);
    }
  };

  const handleDecisionSubmit = async () => {
    if (!decision || !reasoning.trim() || submitting) return;

    const parsedAmount = Number(refundAmount);
    if (decision === 'approve' && (!Number.isFinite(parsedAmount) || parsedAmount <= 0)) {
      setRefundAmountError('Enter a refund amount greater than $0.');
      return;
    }

    if (decision === 'approve' && parsedAmount > Number(caseDetails?.disputed_amount || 0)) {
      setRefundAmountError('The refund cannot be more than the disputed amount.');
      return;
    }
    if (!reviewConfirmed) return;

    setSubmitting(true);
    try {
      const finalRefundAmount = decision === 'approve' ? parseFloat(refundAmount) : 0;

      // Submit decision via API
      const response = await fetch(`/api/court/case/${caseId}/decision`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-judge-id': judgeId
        },
        body: JSON.stringify({
          decision,
          refundAmount: finalRefundAmount,
          reasoning: reasoning.trim(),
          newStatus: 'resolved'
        })
      });

      if (!response.ok) {
        const responseBody = await response.json().catch(() => null);
        throw new Error(responseBody?.message || `Could not submit the decision (${response.status}).`);
      }

      const loggingErrors: string[] = [];

      if (internalNotes.trim()) {
        const { error: notesError } = await supabase
          .from('case_messages')
          .insert({
            case_id: caseId,
            sender_id: judgeId,
            sender_type: 'judge',
            message_type: 'text',
            content: `**INTERNAL JUDGE NOTES:**\n\n${internalNotes.trim()}`,
            is_internal: true,
            visible_to: ['judge']
          });
        if (notesError) {
          console.error('Decision was saved but private judge notes could not be recorded:', notesError);
          loggingErrors.push('private notes');
        }
      }

      onDecisionMade();
      toast.success('Decision submitted and shared with the people involved.');
      if (loggingErrors.length) {
        toast.error(`The decision is saved, but ${loggingErrors.join(' and ')} could not be recorded. Contact Coursevia support.`);
      }

    } catch (error) {
      console.error('Error submitting decision:', error);
      toast.error(error instanceof Error ? error.message : 'Failed to submit the decision. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  const getDecisionColor = (dec: string) => {
    switch (dec) {
      case 'approve': return 'text-emerald-800 border-emerald-600 bg-emerald-50';
      case 'reject': return 'text-rose-800 border-rose-600 bg-rose-50';
      default: return 'text-slate-600 border-slate-300 bg-slate-50';
    }
  };

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="text-center py-8">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-[#0b7e84] mx-auto mb-4"></div>
          <p className="text-slate-600">Loading case details…</p>
        </div>
      </div>
    );
  }

  if (!caseDetails) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="text-center py-8">
          <AlertTriangle className="mx-auto mb-4 text-rose-600" size={32} />
          <p className="text-rose-700">Failed to load case details</p>
        </div>
      </div>
    );
  }

  if (caseDetails.status === 'resolved' || caseDetails.status === 'closed') {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-6">
        <div className="text-center py-8">
          <CheckCircle className="mx-auto mb-4 text-emerald-700" size={32} />
          <h3 className="mb-2 text-xl font-bold text-slate-950">Case already resolved</h3>
          <p className="text-slate-600">
            This case is already {caseDetails.status === 'resolved' ? 'resolved' : 'closed'}.
          </p>
          {caseDetails.refund_amount !== undefined && caseDetails.refund_amount !== null && (
            <p className="mt-2 font-semibold text-emerald-700">
              Refund approved for processing: ${caseDetails.refund_amount}
            </p>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Case Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-center space-x-3">
            <Scale className="text-[#0b7e84]" size={24} />
            <h2 className="text-lg font-bold text-slate-950 sm:text-xl">
              Review decision · {caseDetails.case_number}
            </h2>
          </div>
          <div className="sm:text-right">
            <p className="text-sm text-slate-500">Review focus</p>
            <p className="text-sm font-semibold text-slate-900">Evidence from both sides</p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="mb-1 text-sm text-slate-500">Dispute type</p>
            <p className="font-medium capitalize text-slate-900">{caseDetails.dispute_type.replace(/_/g, ' ')}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="mb-1 text-sm text-slate-500">Disputed amount</p>
            <p className="font-medium text-slate-900">${Number(caseDetails.disputed_amount).toFixed(2)}</p>
          </div>
          <div className="rounded-xl bg-slate-50 p-4">
            <p className="mb-1 text-sm text-slate-500">Case age</p>
            <p className="font-medium text-slate-900">
              {Math.ceil((new Date().getTime() - new Date(caseDetails.opened_at).getTime()) / (1000 * 60 * 60 * 24))} days
            </p>
          </div>
        </div>
      </div>

      {/* Evidence Summary */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h3 className="mb-4 text-lg font-semibold text-slate-950">Evidence summary</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mb-4">
          <div className="space-y-2">
            <p className="text-sm text-slate-600">Evidence items: {evidence.length}</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="text-teal-800">
                Learner: {evidence.filter(e => e.submitter_type === 'learner').length}
              </span>
              <span className="text-violet-800">
                Provider: {evidence.filter(e => e.submitter_type === 'provider').length}
              </span>
              <span className="text-amber-800">
                Judge: {evidence.filter(e => e.submitter_type === 'judge').length}
              </span>
            </div>
          </div>

          <div className="space-y-2">
            <p className="text-sm text-slate-600">Evidence weight labels (submitted by participants)</p>
            <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="text-rose-800">
                Critical: {evidence.filter(e => e.evidence_weight === 'critical').length}
              </span>
              <span className="text-slate-600">
                Minor: {evidence.filter(e => e.evidence_weight === 'minor').length}
              </span>
              <span className="text-orange-800">
                Major: {evidence.filter(e => e.evidence_weight === 'major').length}
              </span>
              <span className="text-blue-800">
                Normal: {evidence.filter(e => e.evidence_weight === 'normal').length}
              </span>
            </div>
          </div>
        </div>

        <div className="rounded-xl border border-sky-200 bg-sky-50 p-4">
          <div className="flex items-center space-x-3 mb-2">
            <AlertTriangle className="text-sky-700" size={16} />
            <span className="font-medium text-slate-900">Evidence labels are not ratings</span>
          </div>
          <p className="text-sm text-slate-700">
            Evidence weight is submitted by the parties and is not an automated assessment of credibility or a suggested outcome.
          </p>
        </div>
      </div>

      {/* Precedent Cases */}
      {precedentCases.length > 0 && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
          <h3 className="mb-1 text-lg font-semibold text-slate-950">Past resolved cases</h3>
          <p className="mb-4 text-sm text-slate-600">Reference only. Past outcomes do not determine this case.</p>
          <div className="space-y-2">
            {precedentCases.map((precedent, index) => (
              <div key={index} className="grid grid-cols-2 items-start gap-2 rounded-lg bg-slate-50 p-3 text-sm sm:flex sm:items-center sm:justify-between">
                <span className="min-w-0 break-all text-slate-700">{precedent.case_number}</span>
                <span className="text-right text-slate-600 sm:text-left">${precedent.disputed_amount}</span>
                <span className={`col-span-2 font-medium sm:col-span-1 ${precedent.refund_amount > 0                 ? 'text-emerald-700' : 'text-rose-700'
                  }`}>
                  {precedent.refund_amount === null
                    ? 'No refund amount recorded'
                    : precedent.refund_amount > 0
                    ? `$${precedent.refund_amount} refunded`
                    : 'Rejected'
                  }
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Decision Panel */}
      <div className="rounded-2xl border border-slate-200 bg-white p-4 sm:p-6">
        <h3 className="mb-6 flex items-center space-x-2 text-lg font-semibold text-slate-950">
          <Gavel className="text-teal-800" size={20} />
          <span>Make Decision</span>
        </h3>

        {/* Decision Choice */}
        <div className="mb-6">
          <p className="mb-3 text-sm font-medium text-slate-700">Choose an outcome</p>
          <div className="grid gap-3 sm:grid-cols-2 sm:gap-4">
            <button
              onClick={() => {
                setDecision('approve');
                setReviewConfirmed(false);
                setRefundAmountError('');
              }}
              aria-pressed={decision === 'approve'}
              className={`flex items-center justify-center space-x-2 p-4 border-2 rounded-lg transition ${decision === 'approve'
                ? getDecisionColor('approve')
                : 'border-slate-300 text-slate-700 hover:border-emerald-500 hover:text-emerald-800'
                }`}
            >
              <CheckCircle size={20} />
              <span className="font-medium">Approve Refund</span>
            </button>

            <button
              onClick={() => {
                setDecision('reject');
                setReviewConfirmed(false);
                setRefundAmountError('');
              }}
              aria-pressed={decision === 'reject'}
              className={`flex items-center justify-center space-x-2 p-4 border-2 rounded-lg transition ${decision === 'reject'
                ? getDecisionColor('reject')
                : 'border-slate-300 text-slate-700 hover:border-rose-500 hover:text-rose-800'
                }`}
            >
              <XCircle size={20} />
              <span className="font-medium">Reject Refund</span>
            </button>
          </div>
        </div>

        {/* Refund Amount (if approving) */}
        {decision === 'approve' && (
          <div className="mb-6">
            <label htmlFor="refund-amount" className="mb-2 block text-sm font-medium text-slate-700">
              Refund Amount
            </label>
            <div className="flex items-center space-x-4">
              <div className="relative flex-1">
                <DollarSign className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
                <input
                  id="refund-amount"
                  type="number"
                  step="0.01"
                  min="0"
                  max={caseDetails.disputed_amount}
                  value={refundAmount}
                  onChange={(e) => {
                    const value = e.target.value;
                    setRefundAmount(value);
                    setRefundAmountError(
                      value && Number(value) > Number(caseDetails.disputed_amount)
                        ? 'The refund cannot be more than the disputed amount.'
                        : value && Number(value) <= 0
                          ? 'Enter a refund amount greater than $0.'
                          : ''
                    );
                  }}
                  aria-invalid={Boolean(refundAmountError)}
                  aria-describedby={refundAmountError ? 'refund-amount-error' : 'refund-amount-limit'}
                  className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-10 pr-3 text-slate-900 focus:outline-none focus:ring-2 focus:ring-teal-700"
                  placeholder="0.00"
                />
              </div>
              <button
                onClick={() => {
                  setRefundAmount(caseDetails.disputed_amount.toString());
                  setRefundAmountError('');
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700 transition hover:bg-slate-50"
              >
                Full Amount
              </button>
            </div>
            <p id="refund-amount-limit" className="mt-1 text-xs text-slate-500">Maximum: ${Number(caseDetails.disputed_amount).toFixed(2)}</p>
            {refundAmountError && (
              <p id="refund-amount-error" role="alert" className="mt-2 text-sm text-rose-700">{refundAmountError}</p>
            )}
          </div>
        )}

        {/* Reasoning */}
        <div className="mb-6">
          <label htmlFor="decision-reason" className="mb-2 block text-sm font-medium text-slate-700">
            Explain your decision (required)
          </label>
          <textarea
            id="decision-reason"
            value={reasoning}
            onChange={(e) => setReasoning(e.target.value)}
            rows={4}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
            placeholder="Provide detailed reasoning for your decision. This will be visible to all parties."
          />
          <p className="mt-1 text-xs text-slate-500">
            {reasoning.length}/500 characters
          </p>
        </div>

        {/* Internal Notes */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <label htmlFor="internal-notes" className="block text-sm font-medium text-slate-700">
              Private judge notes (optional)
            </label>
            <button
              onClick={() => setShowInternalNotes(!showInternalNotes)}
              className="flex items-center space-x-1 text-xs text-slate-600 hover:text-slate-900"
            >
              {showInternalNotes ? <EyeOff size={14} /> : <Eye size={14} />}
              <span>{showInternalNotes ? 'Hide' : 'Show'} Internal Notes</span>
            </button>
          </div>

          {showInternalNotes && (
            <textarea
              id="internal-notes"
              value={internalNotes}
              onChange={(e) => setInternalNotes(e.target.value)}
              rows={3}
              className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-teal-700"
              placeholder="Internal notes for other judges or case records. Not visible to parties."
            />
          )}
        </div>

        {/* ── Grant Temporary Access ── */}
        <div className="mb-6 border-t border-slate-200 pt-6">
          <div className="flex items-center justify-between mb-3">
            <div className="flex items-center space-x-2">
              <Unlock size={18} className="text-amber-700" />
              <h4 className="text-sm font-semibold text-slate-900">Grant temporary provider access</h4>
            </div>
            <button
              onClick={() => { setShowGrantAccess(!showGrantAccess); setGrantSuccess(null); }}
              className="text-xs text-amber-800 underline hover:text-amber-950"
            >
              {showGrantAccess ? 'Cancel' : 'Grant Access'}
            </button>
          </div>
          <p className="mb-3 text-xs text-slate-600">
            Allow the provider to temporarily access their portal to gather evidence (screenshots, session logs, files).
            An email will be sent immediately with access details.
          </p>

          {grantSuccess && (
            <div className="mb-3 flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
              <CheckCircle size={16} className="shrink-0" />
              {grantSuccess}
            </div>
          )}

          {showGrantAccess && (
            <div className="space-y-4 rounded-lg border border-amber-200 bg-amber-50/60 p-4">
              {/* Duration */}
              <div>
                <label className="mb-2 block text-xs font-medium text-slate-700">Access duration</label>
                <div className="flex gap-2">
                  {([30, 60, 120] as const).map(d => (
                    <button
                      key={d}
                      onClick={() => setGrantDuration(d)}
                      aria-pressed={grantDuration === d}
                      className={`flex-1 py-2 rounded-lg text-sm font-medium border transition ${grantDuration === d
                          ? 'bg-amber-600 border-amber-500 text-white'
                          : 'border-slate-300 bg-white text-slate-700 hover:border-amber-500'
                        }`}
                    >
                      {d} min
                    </button>
                  ))}
                </div>
              </div>

              {/* Reason */}
              <div>
                <label htmlFor="grant-reason" className="mb-2 block text-xs font-medium text-slate-700">
                  Reason for access *
                </label>
                <textarea
                  id="grant-reason"
                  value={grantReason}
                  onChange={e => setGrantReason(e.target.value)}
                  rows={2}
                  placeholder="e.g. Provider needs to retrieve session logs and screenshots to support their defense"
                  className="w-full resize-none rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <button
                onClick={handleGrantAccess}
                disabled={!grantReason.trim() || granting}
                className="flex w-full items-center justify-center gap-2 rounded-lg bg-amber-700 py-2.5 text-sm font-medium text-white transition hover:bg-amber-800 disabled:bg-slate-400"
              >
                {granting
                  ? <><div className="animate-spin h-4 w-4 border-2 border-white border-t-transparent rounded-full" /> Granting…</>
                  : <><Unlock size={15} /> Grant {grantDuration} Min Access & Email Provider</>
                }
              </button>
            </div>
          )}
        </div>

        <label className="mb-6 flex items-start gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm text-slate-700">
          <input
            type="checkbox"
            checked={reviewConfirmed}
            onChange={(event) => setReviewConfirmed(event.target.checked)}
            className="mt-0.5 h-4 w-4 accent-[#0b7e84]"
          />
          <span>I reviewed the information shared by both sides and can make this decision impartially.</span>
        </label>

        {/* Submit Decision */}
        <div className="flex flex-col gap-4 border-t border-slate-200 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-sm text-slate-600">
            <p>This Coursevia decision will be shared with the people involved.</p>
            <p>Any approved refund is limited to the disputed amount.</p>
          </div>

          <button
            onClick={handleDecisionSubmit}
            disabled={!decision || !reasoning.trim() || !reviewConfirmed || submitting ||
              (decision === 'approve' && (!Number.isFinite(Number(refundAmount)) ||
                Number(refundAmount) <= 0 ||
                Number(refundAmount) > Number(caseDetails.disputed_amount)))}
            className="flex items-center space-x-2 rounded-lg bg-teal-800 px-6 py-3 font-medium text-white transition hover:bg-teal-900 disabled:bg-slate-400"
          >
            {submitting ? (
              <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white"></div>
            ) : (
              <Send size={16} />
            )}
            <span>{submitting ? 'Submitting...' : 'Submit Final Decision'}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
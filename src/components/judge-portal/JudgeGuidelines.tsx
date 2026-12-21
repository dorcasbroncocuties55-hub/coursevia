import { AlertTriangle, CheckCircle2, FileSearch, Scale, ShieldCheck, UserRoundCheck } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import JudgePortalLayout from './JudgePortalLayout';

const reviewPrinciples = [
  {
    icon: UserRoundCheck,
    title: 'Stay impartial',
    description: 'Treat the learner and provider with equal respect. Decide each case on its own record, not on assumptions about either person.',
  },
  {
    icon: FileSearch,
    title: 'Review both sides',
    description: 'Read the discussion and evidence from each participant. If important information is missing, use the case process to request it before deciding.',
  },
  {
    icon: Scale,
    title: 'Use evidence, not labels',
    description: 'Evidence labels and similar past outcomes are context only. They are not an automatic credibility score or a recommended result.',
  },
  {
    icon: ShieldCheck,
    title: 'Protect private information',
    description: 'Keep judge-only notes private, share case information only through Coursevia, and do not discuss a case outside the review process.',
  },
];

const JudgeGuidelines = () => (
  <JudgePortalLayout>
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <header className="mb-8">
        <p className="text-sm font-semibold text-teal-800">JUDGE RESOURCES</p>
        <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">A fair, clear case review</h1>
        <p className="mt-2 max-w-3xl text-sm leading-6 text-slate-600">
          This guide supports consistent Coursevia platform decisions. It is not a legal ruling or a substitute for professional legal advice.
        </p>
      </header>

      <section aria-label="Review principles" className="grid gap-4 sm:grid-cols-2">
        {reviewPrinciples.map(({ icon: Icon, title, description }) => (
          <Card key={title} className="rounded-2xl border-slate-200 shadow-sm">
            <CardHeader className="flex flex-row items-start gap-3 space-y-0">
              <span className="rounded-xl bg-teal-50 p-2.5 text-teal-900"><Icon className="h-5 w-5" /></span>
              <div>
                <CardTitle className="text-base text-slate-950">{title}</CardTitle>
                <CardDescription className="mt-1 leading-5">{description}</CardDescription>
              </div>
            </CardHeader>
          </Card>
        ))}
      </section>

      <Card className="mt-6 rounded-2xl border-slate-200 shadow-sm">
        <CardHeader>
          <CardTitle className="text-lg text-slate-950">Before you record a decision</CardTitle>
          <CardDescription>Take a moment to check the case record and make the result understandable.</CardDescription>
        </CardHeader>
        <CardContent>
          <ol className="space-y-4">
            {[
              'Read the case summary, participant discussion, and submitted evidence.',
              'Check that each person had a fair chance to share relevant information.',
              'Choose a result that fits the Coursevia dispute and the information available.',
              'If approving a refund, keep the amount within the disputed amount shown on the case.',
              'Explain the key facts you relied on and why they support the result. Avoid personal judgments.',
            ].map((step, index) => (
              <li key={step} className="flex gap-3 text-sm leading-6 text-slate-700">
                <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-teal-50 text-xs font-semibold text-teal-900">{index + 1}</span>
                <span>{step}</span>
              </li>
            ))}
          </ol>
        </CardContent>
      </Card>

      <Card className="mt-6 rounded-2xl border-amber-200 bg-amber-50/70 shadow-none">
        <CardContent className="flex gap-3 p-5">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-800" />
          <div>
            <p className="font-semibold text-amber-950">If you cannot review a case fairly</p>
            <p className="mt-1 text-sm leading-5 text-amber-900">
              Do not make a decision if you have a personal connection, a conflict of interest, or another reason you cannot be impartial. Contact the Coursevia administrator through the approved support channel and ask for the case to be reassigned.
            </p>
          </div>
        </CardContent>
      </Card>

      <div className="mt-6 flex items-start gap-3 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-950">
        <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
        <p>Write for the people involved: keep the explanation respectful, specific, and easy to understand.</p>
      </div>
    </main>
  </JudgePortalLayout>
);

export default JudgeGuidelines;

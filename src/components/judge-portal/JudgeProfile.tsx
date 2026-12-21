import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, Mail, Phone, UserRound } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import ProfileAvatar from '@/components/shared/ProfileAvatar';
import JudgePortalLayout from './JudgePortalLayout';
import { toast } from 'sonner';

interface JudgeProfileData {
  full_name: string;
  email: string;
  phone: string | null;
  hire_date: string;
  specialization: string[] | null;
  avatar_url: string | null;
}

const JudgeProfile = () => {
  const [judge, setJudge] = useState<JudgeProfileData | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const navigate = useNavigate();

  useEffect(() => {
    const loadJudgeProfile = async () => {
      try {
        const { data: { user }, error: userError } = await supabase.auth.getUser();
        if (userError) throw userError;
        if (!user?.email) {
          navigate('/judge-portal/login');
          return;
        }

        const { data: judgeData, error: judgeError } = await supabase
          .from('judges')
          .select('full_name, email, phone, hire_date, specialization')
          .eq('email', user.email)
          .eq('status', 'active')
          .single();
        if (judgeError) throw judgeError;

        const { data: profileData, error: profileError } = await supabase
          .from('profiles')
          .select('avatar_url')
          .eq('user_id', user.id)
          .maybeSingle();
        if (profileError) throw profileError;

        setJudge({ ...judgeData, avatar_url: profileData?.avatar_url ?? null });
      } catch (error) {
        console.error('Failed to load judge profile:', error);
        toast.error(error instanceof Error ? error.message : 'Failed to load your profile.');
      } finally {
        setIsLoading(false);
      }
    };

    void loadJudgeProfile();
  }, [navigate]);

  return (
    <JudgePortalLayout>
      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <header className="mb-7">
          <p className="text-sm font-semibold text-teal-800">ACCOUNT</p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-slate-950 sm:text-3xl">Profile</h1>
          <p className="mt-2 text-sm text-slate-600">Your Coursevia case-review account details.</p>
        </header>

        {isLoading ? (
          <Card className="rounded-2xl border-slate-200">
            <CardContent className="py-12 text-center text-sm text-slate-600">Loading profile…</CardContent>
          </Card>
        ) : judge ? (
          <div className="grid gap-5 md:grid-cols-[minmax(240px,0.7fr)_minmax(0,1.3fr)]">
            <Card className="rounded-2xl border-slate-200 shadow-sm">
              <CardContent className="flex flex-col items-center p-7 text-center">
                <ProfileAvatar
                  src={judge.avatar_url || undefined}
                  name={judge.full_name}
                  className="h-24 w-24 border-4 border-white shadow-sm"
                  fallbackClassName="bg-teal-100 text-2xl font-semibold text-teal-900"
                />
                <h2 className="mt-4 text-lg font-semibold text-slate-950">{judge.full_name}</h2>
                <p className="mt-1 text-sm text-slate-600">Coursevia judge</p>
                <p className="mt-4 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-800">Active account</p>
              </CardContent>
            </Card>

            <div className="space-y-5">
              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base text-slate-950">Contact and account</CardTitle>
                  <CardDescription>Details associated with your case-review access.</CardDescription>
                </CardHeader>
                <CardContent className="space-y-4">
                  <div className="flex items-start gap-3">
                    <Mail className="mt-0.5 h-4 w-4 text-teal-800" />
                    <div><p className="text-xs text-slate-500">Email</p><p className="text-sm font-medium text-slate-900">{judge.email}</p></div>
                  </div>
                  {judge.phone && (
                    <div className="flex items-start gap-3">
                      <Phone className="mt-0.5 h-4 w-4 text-teal-800" />
                      <div><p className="text-xs text-slate-500">Phone</p><p className="text-sm font-medium text-slate-900">{judge.phone}</p></div>
                    </div>
                  )}
                  <div className="flex items-start gap-3">
                    <CalendarDays className="mt-0.5 h-4 w-4 text-teal-800" />
                    <div><p className="text-xs text-slate-500">With Coursevia since</p><p className="text-sm font-medium text-slate-900">{new Date(judge.hire_date).toLocaleDateString()}</p></div>
                  </div>
                </CardContent>
              </Card>

              <Card className="rounded-2xl border-slate-200 shadow-sm">
                <CardHeader>
                  <CardTitle className="text-base text-slate-950">Areas of experience</CardTitle>
                  <CardDescription>Used to help route cases to an appropriate reviewer.</CardDescription>
                </CardHeader>
                <CardContent>
                  {judge.specialization?.length ? (
                    <div className="flex flex-wrap gap-2">
                      {judge.specialization.map((area) => (
                        <span key={area} className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-sm capitalize text-slate-700">
                          {area.replace(/_/g, ' ')}
                        </span>
                      ))}
                    </div>
                  ) : (
                    <div className="flex items-center gap-2 text-sm text-slate-600">
                      <UserRound className="h-4 w-4" /> No specific area listed
                    </div>
                  )}
                </CardContent>
              </Card>
            </div>
          </div>
        ) : (
          <Card className="rounded-2xl border-slate-200">
            <CardContent className="py-12 text-center">
              <p className="font-medium text-slate-900">Profile details could not be loaded</p>
              <p className="mt-1 text-sm text-slate-600">Please refresh the page or contact Coursevia support if this continues.</p>
            </CardContent>
          </Card>
        )}
      </main>
    </JudgePortalLayout>
  );
};

export default JudgeProfile;

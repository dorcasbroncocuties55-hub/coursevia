import { ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Gavel, LogOut } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';

interface JudgePortalLayoutProps {
  children: ReactNode;
}

const navigation = [
  { label: 'Overview', href: '/judge-portal/dashboard' },
  { label: 'My cases', href: '/judge-portal/cases' },
  { label: 'Review guide', href: '/judge-portal/guidelines' },
  { label: 'Profile', href: '/judge-portal/profile' },
];

const JudgePortalLayout = ({ children }: JudgePortalLayoutProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const [signingOut, setSigningOut] = useState(false);

  const handleSignOut = async () => {
    setSigningOut(true);
    const { error } = await supabase.auth.signOut();
    if (error) {
      toast.error('Could not sign out. Please try again.');
      setSigningOut(false);
      return;
    }
    navigate('/judge-portal/login');
    toast.success('Signed out successfully.');
  };

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex min-h-[72px] items-center justify-between gap-4">
            <Link to="/judge-portal/dashboard" className="flex shrink-0 items-center gap-3">
              <span className="rounded-xl bg-teal-50 p-2.5 text-teal-900"><Gavel className="h-5 w-5" /></span>
              <span>
                <span className="block text-base font-bold tracking-tight text-slate-950">Coursevia</span>
                <span className="block text-xs text-slate-500">Case review</span>
              </span>
            </Link>
            <Button variant="outline" size="sm" onClick={() => void handleSignOut()} disabled={signingOut}>
              <LogOut className="mr-2 h-4 w-4" /> {signingOut ? 'Signing out…' : 'Sign out'}
            </Button>
          </div>
          <nav aria-label="Judge portal" className="-mb-px flex gap-1 overflow-x-auto">
            {navigation.map((item) => {
              const active = location.pathname === item.href ||
                (item.href === '/judge-portal/cases' && location.pathname.startsWith('/judge-portal/cases/'));
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={`whitespace-nowrap border-b-2 px-3 py-3 text-sm font-medium transition ${
                    active
                      ? 'border-teal-800 text-teal-900'
                      : 'border-transparent text-slate-600 hover:border-slate-300 hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      {children}
    </div>
  );
};

export default JudgePortalLayout;

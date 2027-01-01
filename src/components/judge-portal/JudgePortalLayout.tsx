import { ReactNode, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { BookOpen, FileText, Gavel, LayoutDashboard, LogOut, UserRound } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { supabase } from '@/integrations/supabase/client';
import { toast } from 'sonner';
import PortalTour from '@/components/onboarding/PortalTour';
import { getPortalTourSteps } from '@/components/onboarding/portalTourSteps';

interface JudgePortalLayoutProps {
  children: ReactNode;
}

const navigation = [
  { label: 'Overview', mobileLabel: 'Home', href: '/judge-portal/dashboard', icon: LayoutDashboard },
  { label: 'My cases', mobileLabel: 'Cases', href: '/judge-portal/cases', icon: FileText },
  { label: 'Review guide', mobileLabel: 'Guide', href: '/judge-portal/guidelines', icon: BookOpen },
  { label: 'Profile', mobileLabel: 'Profile', href: '/judge-portal/profile', icon: UserRound },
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
          <div className="flex min-h-16 items-center justify-between gap-3 sm:min-h-[72px] sm:gap-4">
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
          <nav data-tour="portal-navigation" aria-label="Judge portal" className="grid grid-cols-4 gap-1 border-t border-slate-100 py-1 sm:mx-0 sm:border-0 sm:py-0 md:-mb-px md:flex">
            {navigation.map((item) => {
              const active = location.pathname === item.href ||
                (item.href === '/judge-portal/cases' && location.pathname.startsWith('/judge-portal/cases/'));
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  to={item.href}
                  data-tour={`portal-nav-judge-${item.href.split("/").filter(Boolean).pop() || "home"}`}
                  aria-current={active ? 'page' : undefined}
                  aria-label={item.label}
                  className={`flex min-w-0 flex-col items-center justify-center gap-1 rounded-lg px-1 py-2 text-[11px] font-medium transition md:flex-row md:gap-2 md:rounded-none md:border-b-2 md:px-3 md:py-3 md:text-sm ${
                    active
                      ? 'bg-teal-50 text-teal-900 md:border-teal-800'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900 md:border-transparent md:hover:border-slate-300'
                  }`}
                >
                  <Icon aria-hidden="true" className="h-4 w-4 shrink-0 md:hidden" />
                  <span className="truncate md:hidden">{item.mobileLabel}</span>
                  <span className="hidden whitespace-nowrap md:inline">{item.label}</span>
                </Link>
              );
            })}
          </nav>
        </div>
      </header>
      <div data-tour="portal-workspace">{children}</div>
      <PortalTour
        tourId="portal-judge"
        steps={getPortalTourSteps("judge")}
        enabled={location.pathname === "/judge-portal/dashboard"}
      />
    </div>
  );
};

export default JudgePortalLayout;

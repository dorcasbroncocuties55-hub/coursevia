import { type ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import { roleToDashboardPath } from "@/lib/authRoles";
import PortalTour from "@/components/onboarding/PortalTour";
import { getPortalTourSteps } from "@/components/onboarding/portalTourSteps";
import { Button } from "@/components/ui/button";
import {
  LayoutDashboard,
  BookOpen,
  Video,
  Calendar,
  MessageSquare,
  CreditCard,
  Settings,
  User,
  Wallet,
  Users,
  FileText,
  Flag,
  BarChart3,
  LogOut,
  ArrowDownCircle,
  UserPlus,
  Send,
  GraduationCap,
  Scale,
  Menu,
  X,
} from "lucide-react";

type Role = "learner" | "coach" | "creator" | "therapist" | "admin";

type NavItem = {
  label: string;
  href: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
};

const learnerNav: NavItem[] = [
  { label: "Dashboard", href: "/dashboard", icon: LayoutDashboard },
  { label: "Bookings", href: "/dashboard/bookings", icon: Calendar },
  { label: "Court Room", href: "/dashboard/court-room", icon: Scale },
  { label: "Video Courses", href: "/dashboard/videos", icon: Video },
  { label: "Payments", href: "/dashboard/payment-methods", icon: CreditCard },
  { label: "Messages", href: "/dashboard/messages", icon: MessageSquare },
  { label: "Subscription", href: "/dashboard/subscription", icon: FileText },
  { label: "Settings", href: "/dashboard/settings", icon: Settings },
];

const coachNav: NavItem[] = [
  { label: "Dashboard", href: "/coach/dashboard", icon: LayoutDashboard },
  { label: "Profile", href: "/coach/profile", icon: User },
  { label: "Services", href: "/coach/services", icon: BookOpen },
  { label: "Upload Video", href: "/coach/upload-video", icon: Video },
  { label: "Content", href: "/coach/content", icon: BookOpen },
  { label: "Calendar", href: "/coach/calendar", icon: Calendar },
  { label: "Bookings", href: "/coach/bookings", icon: Calendar },
  { label: "Clients", href: "/coach/clients", icon: Users },
  { label: "Sessions", href: "/coach/sessions", icon: Video },
  { label: "Messages", href: "/coach/messages", icon: MessageSquare },
  { label: "Wallet", href: "/coach/wallet", icon: Wallet },
  { label: "Transfers", href: "/coach/withdrawals", icon: Send },
  { label: "Refunds", href: "/coach/refunds", icon: ArrowDownCircle },
  { label: "Reviews", href: "/coach/reviews", icon: FileText },
  { label: "Bank Accounts", href: "/coach/bank-accounts", icon: Wallet },
  { label: "Invite Friends", href: "/coach/invite", icon: UserPlus },
  { label: "Profile Settings", href: "/coach/profile-settings", icon: Settings },
];

const therapistNav: NavItem[] = [
  { label: "Dashboard", href: "/therapist/dashboard", icon: LayoutDashboard },
  { label: "Profile", href: "/therapist/profile", icon: User },
  { label: "Services", href: "/therapist/services", icon: BookOpen },
  { label: "Upload Video", href: "/therapist/upload-video", icon: Video },
  { label: "Content", href: "/therapist/content", icon: BookOpen },
  { label: "Calendar", href: "/therapist/calendar", icon: Calendar },
  { label: "Bookings", href: "/therapist/bookings", icon: Calendar },
  { label: "Clients", href: "/therapist/clients", icon: Users },
  { label: "Sessions", href: "/therapist/sessions", icon: Video },
  { label: "Messages", href: "/therapist/messages", icon: MessageSquare },
  { label: "Wallet", href: "/therapist/wallet", icon: Wallet },
  { label: "Transfers", href: "/therapist/withdrawals", icon: Send },
  { label: "Refunds", href: "/therapist/refunds", icon: ArrowDownCircle },
  { label: "Invite Friends", href: "/therapist/invite", icon: UserPlus },
  { label: "Bank Accounts", href: "/therapist/bank-accounts", icon: Wallet },
  { label: "Profile Settings", href: "/therapist/profile-settings", icon: Settings },
];

const creatorNav: NavItem[] = [
  { label: "Dashboard", href: "/creator/dashboard", icon: LayoutDashboard },
  { label: "Upload Video", href: "/creator/upload-video", icon: Video },
  { label: "Content", href: "/creator/content", icon: BookOpen },
  { label: "Analytics", href: "/creator/analytics", icon: BarChart3 },
  { label: "Messages", href: "/creator/messages", icon: MessageSquare },
  { label: "Wallet", href: "/creator/wallet", icon: Wallet },
  { label: "Transfers", href: "/creator/withdrawals", icon: Send },
  { label: "Bank Accounts", href: "/creator/bank-accounts", icon: Wallet },
  { label: "Invite Friends", href: "/creator/invite", icon: UserPlus },
  { label: "Profile Settings", href: "/creator/profile-settings", icon: Settings },
];

const adminNav: NavItem[] = [
  { label: "Dashboard",    href: "/admin/dashboard",    icon: LayoutDashboard },
  { label: "Users",        href: "/admin/users",         icon: Users },
  { label: "Coaches",      href: "/admin/coaches",       icon: User },
  { label: "Creators",     href: "/admin/creators",      icon: User },
  { label: "Payments",     href: "/admin/payments",      icon: CreditCard },
  { label: "Wallet",       href: "/admin/wallet",        icon: Wallet },
  { label: "Bank Accounts",href: "/admin/bank-accounts", icon: Wallet },
  { label: "Transfers",    href: "/admin/withdrawals",   icon: Send },
  { label: "Transactions", href: "/admin/transactions",  icon: FileText },
  { label: "Refunds",      href: "/admin/refunds",       icon: ArrowDownCircle },
  { label: "Judges",       href: "/admin/judges",        icon: Scale },
  { label: "Reports",      href: "/admin/reports",       icon: Flag },
  { label: "Content",      href: "/admin/content",       icon: BookOpen },
  { label: "Categories",   href: "/admin/categories",    icon: BarChart3 },
  { label: "Settings",     href: "/admin/settings",      icon: Settings },
];

interface DashboardLayoutProps {
  children: ReactNode;
  role: Role;
}

const DashboardLayout = ({ children, role }: DashboardLayoutProps) => {
  const location = useLocation();
  const navigate = useNavigate();
  const { logout, profile, user } = useAuth();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);

  const sidebarName =
    profile?.display_name?.trim() ||
    profile?.full_name?.trim() ||
    (typeof user?.user_metadata?.full_name === "string" ? user.user_metadata.full_name.trim() : "") ||
    (typeof user?.user_metadata?.name === "string" ? user.user_metadata.name.trim() : "") ||
    profile?.email?.trim() ||
    user?.email?.split("@")[0] ||
    "User";

  const navMap = { learner: learnerNav, coach: coachNav, creator: creatorNav, therapist: therapistNav, admin: adminNav };
  const nav = navMap[role];
  const homeHref = roleToDashboardPath(role);
  const profileHref = role === "learner" ? "/dashboard/settings" : `/${role}/profile-settings`;
  const tourEnabled = {
    learner: pathnameIs(location.pathname, ["/dashboard"]),
    coach: pathnameIs(location.pathname, ["/coach", "/coach/dashboard"]),
    therapist: pathnameIs(location.pathname, ["/therapist", "/therapist/dashboard"]),
    creator: pathnameIs(location.pathname, ["/creator", "/creator/dashboard"]),
    admin: pathnameIs(location.pathname, ["/admin", "/admin/dashboard"]),
  }[role];

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileNavOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [mobileNavOpen]);

  useEffect(() => {
    const handleTourStep = (event: Event) => {
      const target = (event as CustomEvent<{ target?: string }>).detail?.target;
      setMobileNavOpen(window.innerWidth < 1024 && Boolean(target?.startsWith("portal-nav-")));
    };
    window.addEventListener("coursevia:tour-step", handleTourStep);
    return () => window.removeEventListener("coursevia:tour-step", handleTourStep);
  }, []);

  const handleSignOut = async () => {
    await logout();
  };

  return (
    <div className="h-screen bg-background flex overflow-hidden">
      {/* Fixed Sidebar */}
      <aside className={`${role === "learner" ? "w-[260px]" : "w-64"} border-r border-border bg-card hidden lg:flex flex-col fixed left-0 top-0 h-screen z-10`}>
        <div className={`${role === "learner" ? "p-6" : "p-4"} border-b border-border shrink-0`}>
          {role === "learner" ? (
            <Link to={homeHref} className="flex items-center gap-3 text-foreground no-underline">
              <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <GraduationCap size={21} />
              </span>
              <span className="flex flex-col">
                <span className="text-lg font-bold leading-tight">Coursevia</span>
                <span className="mt-1 text-[10px] font-medium tracking-wide text-muted-foreground">LEARNER PORTAL</span>
              </span>
            </Link>
          ) : (
            <>
              <Link to={homeHref} className="text-lg font-bold text-primary">Coursevia</Link>
              <p className="text-xs text-muted-foreground capitalize mt-0.5">{role} Dashboard</p>
            </>
          )}
        </div>

        <nav data-tour="portal-navigation" className={`${role === "learner" ? "px-6 py-2 space-y-1" : "p-3 space-y-0.5"} flex-1 overflow-y-auto`}>
          {nav.map((item) => {
            const isActive = location.pathname === item.href;
            return (
              <Link
                key={item.href}
                to={item.href}
                data-tour={`portal-nav-${item.href.split("/").filter(Boolean).pop() || "home"}`}
                className={`flex items-center gap-3 rounded-md text-sm transition-colors ${
                  isActive
                    ? role === "learner"
                      ? "bg-[#d2faf3] text-[#078f84] font-medium"
                      : "bg-primary/10 text-primary font-medium"
                    : "text-muted-foreground hover:text-foreground hover:bg-secondary"
                } ${role === "learner" ? "px-4 py-3" : "px-3 py-2"}`}
              >
                <item.icon size={18} />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-border shrink-0">
          <div className="flex items-center gap-3 px-3 py-2 mb-2">
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt={sidebarName} className="h-8 w-8 rounded-full object-cover border border-border" />
            ) : (
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center text-primary text-sm font-medium">
                {sidebarName[0]?.toUpperCase() || "U"}
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-foreground truncate">
                {sidebarName}
              </p>
              {role === "learner" && (
                <p className="text-xs text-muted-foreground">Learner</p>
              )}
            </div>
          </div>
          <button
            onClick={handleSignOut}
            className="flex items-center gap-3 px-3 py-2 rounded-md text-sm text-muted-foreground hover:text-foreground hover:bg-secondary w-full transition-colors"
          >
            <LogOut size={18} />
            Sign out
          </button>
        </div>
      </aside>

      {/* Mobile Header and expandable navigation */}
      <header className="lg:hidden fixed top-0 left-0 right-0 z-50 border-b border-border bg-card">
        <div className="flex h-16 items-center gap-3 px-4">
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={mobileNavOpen ? "Collapse navigation" : "Expand navigation"}
            aria-expanded={mobileNavOpen}
            aria-controls="mobile-dashboard-navigation"
            data-tour="portal-navigation"
            onClick={() => setMobileNavOpen((open) => !open)}
            className="shrink-0"
          >
            {mobileNavOpen ? <X size={20} /> : <Menu size={20} />}
          </Button>

          <Link to={homeHref} className="flex min-w-0 flex-1 items-center gap-2.5 text-foreground no-underline">
            {role === "learner" ? (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground">
                <GraduationCap size={19} />
              </span>
            ) : null}
            <span className="flex min-w-0 flex-col">
              <span className="truncate text-sm font-bold text-primary">Coursevia</span>
              <span className="truncate text-[10px] font-medium text-muted-foreground">
                {role === "learner" ? "Dashboard" : `${role} Dashboard`}
              </span>
            </span>
          </Link>

          <Link
            to={profileHref}
            aria-label={`Open ${sidebarName}'s profile`}
            className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-primary/10 text-sm font-semibold text-primary"
          >
            {profile?.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
            ) : (
              sidebarName[0]?.toUpperCase() || "U"
            )}
          </Link>
        </div>

        {mobileNavOpen && (
          <>
            <button
              type="button"
              aria-label="Close navigation"
              className="fixed inset-x-0 bottom-0 top-16 z-40 cursor-default bg-black/25"
              onClick={() => setMobileNavOpen(false)}
            />
            <nav
              id="mobile-dashboard-navigation"
              aria-label="Dashboard navigation"
              className="absolute left-0 right-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-border bg-card p-3 shadow-lg"
            >
              {nav.map((item) => {
                const isActive = location.pathname === item.href;
                return (
                  <Link
                    key={item.href}
                    to={item.href}
                    data-tour={`portal-nav-${item.href.split("/").filter(Boolean).pop() || "home"}`}
                    aria-current={isActive ? "page" : undefined}
                    onClick={() => setMobileNavOpen(false)}
                    className={`flex items-center gap-3 rounded-lg px-4 py-3 text-sm transition-colors ${
                      isActive
                        ? "bg-[#d2faf3] font-medium text-[#078f84]"
                        : "text-muted-foreground hover:bg-secondary hover:text-foreground"
                    }`}
                  >
                    <item.icon size={18} />
                    {item.label}
                  </Link>
                );
              })}
              <div className="mt-2 border-t border-border pt-2">
                <button
                  type="button"
                  onClick={handleSignOut}
                  className="flex w-full items-center gap-3 rounded-lg px-4 py-3 text-sm text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground"
                >
                  <LogOut size={18} />
                  Sign out
                </button>
              </div>
            </nav>
          </>
        )}
      </header>

      {/* Main Content — scrolls independently, sidebar stays fixed */}
      <main
        data-tour="portal-workspace"
        className={`flex-1 ${role === "learner" ? "lg:ml-[260px]" : "lg:ml-64"} overflow-y-auto`}
        style={{ WebkitOverflowScrolling: "touch" }}
      >
        <div className="min-h-full p-4 pt-20 lg:p-8">
          {children}
        </div>
      </main>
      <PortalTour tourId={`portal-${role}`} steps={getPortalTourSteps(role)} enabled={tourEnabled} />
    </div>
  );
};

const pathnameIs = (pathname: string, paths: string[]) => paths.includes(pathname);

export default DashboardLayout;

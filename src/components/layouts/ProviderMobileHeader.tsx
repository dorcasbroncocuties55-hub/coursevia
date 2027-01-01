import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { LogOut, Menu, X } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/contexts/AuthContext";

type ProviderRole = "coach" | "therapist" | "creator";

type NavItem = {
  href: string;
  label: string;
  icon: LucideIcon;
};

interface ProviderMobileHeaderProps {
  role: ProviderRole;
  nav: NavItem[];
  profileHref: string;
  homeHref: string;
  accent: string;
  activeBackground: string;
}

export default function ProviderMobileHeader({
  role,
  nav,
  profileHref,
  homeHref,
  accent,
  activeBackground,
}: ProviderMobileHeaderProps) {
  const { profile, logout } = useAuth();
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuId = `${role}-mobile-navigation`;
  const displayName = profile?.full_name?.trim() || profile?.email?.trim() || "User";

  useEffect(() => {
    setMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [menuOpen]);

  useEffect(() => {
    const handleTourStep = (event: Event) => {
      const target = (event as CustomEvent<{ target?: string }>).detail?.target;
      setMenuOpen(window.innerWidth < 1024 && Boolean(target?.startsWith("portal-nav-")));
    };
    window.addEventListener("coursevia:tour-step", handleTourStep);
    return () => window.removeEventListener("coursevia:tour-step", handleTourStep);
  }, []);

  return (
    <header
      data-tour="portal-navigation"
      className="provider-mobile-header lg:hidden border-b border-border bg-card text-foreground"
    >
      <div className="flex h-16 items-center gap-3 px-4">
        <button
          type="button"
          aria-label={menuOpen ? "Collapse navigation" : "Expand navigation"}
          aria-expanded={menuOpen}
          aria-controls={menuId}
          onClick={() => setMenuOpen((open) => !open)}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md text-foreground transition-colors hover:bg-secondary"
        >
          {menuOpen ? <X size={20} /> : <Menu size={20} />}
        </button>

        <Link to={homeHref} className="flex min-w-0 flex-1 flex-col text-foreground no-underline">
          <span className="truncate text-sm font-bold" style={{ color: accent }}>Coursevia</span>
          <span className="truncate text-[10px] font-medium capitalize text-muted-foreground">
            {role} Portal
          </span>
        </Link>

        <Link
          to={profileHref}
          aria-label={`Open ${displayName}'s profile`}
          className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-secondary text-sm font-semibold"
          style={{ color: accent }}
        >
          {profile?.avatar_url ? (
            <img src={profile.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : (
            displayName[0]?.toUpperCase() || "U"
          )}
        </Link>
      </div>

      {menuOpen && (
        <>
          <button
            type="button"
            aria-label="Close navigation"
            className="fixed inset-x-0 bottom-0 top-16 z-40 cursor-default bg-black/25"
            onClick={() => setMenuOpen(false)}
          />
          <nav
            id={menuId}
            aria-label={`${role} portal navigation`}
            className="absolute left-0 right-0 top-full z-50 max-h-[calc(100dvh-4rem)] overflow-y-auto border-b border-border bg-card p-3 shadow-lg"
          >
            {nav.map(({ href, label, icon: Icon }) => {
              const isActive = location.pathname === href || location.pathname.startsWith(`${href}/`);
              return (
                <Link
                  key={href}
                  to={href}
                  data-tour={`portal-nav-${href.split("/").filter(Boolean).pop() || "home"}`}
                  aria-current={isActive ? "page" : undefined}
                  onClick={() => setMenuOpen(false)}
                  className="flex items-center gap-3 rounded-lg px-4 py-3 text-sm transition-colors"
                  style={{
                    background: isActive ? activeBackground : undefined,
                    color: isActive ? accent : undefined,
                    fontWeight: isActive ? 600 : undefined,
                  }}
                >
                  <Icon size={18} />
                  {label}
                </Link>
              );
            })}
            <div className="mt-2 border-t border-border pt-2">
              <button
                type="button"
                onClick={() => void logout()}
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
  );
}

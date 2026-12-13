import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { buildRoleList, getPrimaryRole, parseRole, type AppRole } from "@/lib/authRoles";

type Profile = {
  user_id: string;
  full_name: string | null;
  avatar_url: string | null;
  onboarding_completed: boolean | null;
  email?: string | null;
  display_name?: string | null;
  role?: AppRole | null;
  account_type?: string | null;
  bio?: string | null;
  phone?: string | null;
  country?: string | null;
  city?: string | null;
  profession?: string | null;
  experience?: string | null;
  certification?: string | null;
  specialization_type?: string | null;
  headline?: string | null;
  languages?: string[] | null;
  skills?: string[] | null;
  learner_goal?: string | null;
  learner_looking_forward?: string | null;
  learner_interests?: string | null;
  services_offered?: string | null;
  works_with?: string | null;
  expertise_areas?: string | null;
  service_areas?: string | null;
  business_name?: string | null;
  business_email?: string | null;
  business_phone?: string | null;
  business_website?: string | null;
  business_address?: string | null;
  business_description?: string | null;
  service_delivery_mode?: string | null;
  calendar_mode?: string | null;
  meeting_preference?: string | null;
  office_address?: string | null;
  phone_visible_after_booking?: boolean | null;
  kyc_status?: string | null;
  is_verified?: boolean | null;
};

type AuthContextType = {
  user: User | null;
  session: Session | null;
  profile: Profile | null;
  roles: AppRole[];
  primaryRole: AppRole | null;
  loading: boolean;
  completeOnboarding: (completedProfile: Profile) => void;
  refreshProfile: () => Promise<void>;
  refreshRoles: () => Promise<void>;
  refreshAll: () => Promise<void>;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);
const OAUTH_ROLE_STORAGE_KEY = "coursevia_oauth_role";
const onboardingCompletionStorageKey = (userId: string) =>
  `coursevia_onboarding_complete:${userId}`;

const getStoredRequestedRole = (): AppRole | null => {
  if (typeof window === "undefined") return null;
  return parseRole(window.localStorage.getItem(OAUTH_ROLE_STORAGE_KEY));
};

const clearStoredRequestedRole = () => {
  if (typeof window === "undefined") return;
  window.localStorage.removeItem(OAUTH_ROLE_STORAGE_KEY);
};

const getUserDisplayName = (authUser: User) => {
  const fullName = typeof authUser.user_metadata?.full_name === "string" ? authUser.user_metadata.full_name.trim() : "";
  const name = typeof authUser.user_metadata?.name === "string" ? authUser.user_metadata.name.trim() : "";
  return fullName || name || authUser.email?.split("@")[0] || "User";
};

const logSupabaseError = (label: string, error: any) => {
  if (!error) return;
  console.error(label, {
    message: error.message ?? null,
    details: error.details ?? null,
    hint: error.hint ?? null,
    code: error.code ?? null,
    status: error.status ?? null,
    full: error,
  });
};

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);
  const [loading, setLoading] = useState(true);

  const syncingRef = useRef(false);
  const lastSyncedUserIdRef = useRef<string | null>(null);
  const initialSessionHandledRef = useRef(false);
  const completedOnboardingProfilesRef = useRef(new Map<string, Profile>());

  const clearAuthState = () => {
    if (user?.id) {
      localStorage.removeItem(onboardingCompletionStorageKey(user.id));
    }
    setSession(null);
    setUser(null);
    setProfile(null);
    setRoles([]);
    completedOnboardingProfilesRef.current.clear();
    lastSyncedUserIdRef.current = null;
  };

  const fetchProfile = async (userId: string, retryCount = 0): Promise<Profile | null> => {
    const locallyCompleted =
      localStorage.getItem(onboardingCompletionStorageKey(userId)) === "true";
    const { data, error } = await supabase
      .from("profiles")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      // If JWT expired, try to refresh the session once
      if ((error.message?.includes("JWT expired") || error.code === "PGRST301") && retryCount === 0) {
        console.log("[AuthContext] JWT expired, attempting session refresh...");

        const { data: { session: refreshedSession }, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError) {
          console.error("[AuthContext] Session refresh failed:", refreshError);
          // If refresh fails, sign out the user
          await logout();
          return null;
        }

        if (refreshedSession) {
          console.log("[AuthContext] Session refreshed successfully, retrying profile fetch");
          // Retry the fetch with the refreshed session
          return fetchProfile(userId, retryCount + 1);
        }
      }

      logSupabaseError("fetchProfile error:", error);
      const locallyCompletedProfile = completedOnboardingProfilesRef.current.get(userId);
      if (locallyCompletedProfile || locallyCompleted) {
        const preservedProfile: Profile = {
          ...(profile?.user_id === userId ? profile : {}),
          ...(locallyCompletedProfile ?? {}),
          user_id: userId,
          full_name:
            locallyCompletedProfile?.full_name ??
            (profile?.user_id === userId ? profile.full_name : null) ??
            (user?.id === userId ? getUserDisplayName(user) : null),
          avatar_url:
            locallyCompletedProfile?.avatar_url ??
            (profile?.user_id === userId ? profile.avatar_url : null),
          onboarding_completed: true,
          role:
            locallyCompletedProfile?.role ??
            (profile?.user_id === userId ? profile.role : null) ??
            (user?.id === userId
              ? parseRole(
                  user.user_metadata?.requested_role ??
                    user.user_metadata?.role ??
                    user.user_metadata?.account_type
                )
              : null),
        };
        setProfile(preservedProfile);
        return preservedProfile;
      }
      setProfile(null);
      return null;
    }

    const fetchedProfile = (data as Profile | null) ?? null;
    const locallyCompletedProfile = completedOnboardingProfilesRef.current.get(userId);
    const nextProfile = locallyCompletedProfile || locallyCompleted
      ? {
          ...(fetchedProfile ?? {}),
          ...(locallyCompletedProfile ?? {}),
          onboarding_completed: true,
        }
      : fetchedProfile;
    if (fetchedProfile?.onboarding_completed) {
      localStorage.removeItem(onboardingCompletionStorageKey(userId));
    }
    setProfile(nextProfile);
    return nextProfile;
  };

  const fetchRoles = async (userId: string, profileRole?: AppRole | null, metadataRole?: AppRole | null, retryCount = 0): Promise<AppRole[]> => {
    const { data, error } = await supabase
      .from("user_roles")
      .select("role")
      .eq("user_id", userId);

    if (error) {
      // If JWT expired, try to refresh the session once
      if ((error.message?.includes("JWT expired") || error.code === "PGRST301") && retryCount === 0) {
        console.log("[AuthContext] JWT expired in fetchRoles, attempting session refresh...");

        const { data: { session: refreshedSession }, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError) {
          console.error("[AuthContext] Session refresh failed in fetchRoles:", refreshError);
          await logout();
          const fallbackRoles = buildRoleList([], profileRole, metadataRole);
          setRoles(fallbackRoles);
          return fallbackRoles;
        }

        if (refreshedSession) {
          console.log("[AuthContext] Session refreshed successfully, retrying roles fetch");
          return fetchRoles(userId, profileRole, metadataRole, retryCount + 1);
        }
      }

      logSupabaseError("fetchRoles error:", error);
      const fallbackRoles = buildRoleList([], profileRole, metadataRole);
      setRoles(fallbackRoles);
      return fallbackRoles;
    }

    const nextRoles = buildRoleList(
      (data?.map((item) => parseRole(item.role)).filter(Boolean) as AppRole[] | undefined) ?? [],
      profileRole,
      metadataRole,
    );

    setRoles(nextRoles);
    return nextRoles;
  };

  const ensureProfileRecord = async (authUser: User, resolvedRole: AppRole | null) => {
    const avatarUrl = typeof authUser.user_metadata?.avatar_url === "string"
      ? authUser.user_metadata.avatar_url
      : typeof authUser.user_metadata?.picture === "string"
        ? authUser.user_metadata.picture
        : null;

    const fullName = getUserDisplayName(authUser);

    const { data: existingProfile, error: profileLookupError } = await supabase
      .from("profiles")
      .select("user_id, full_name, avatar_url, email, role, onboarding_completed, bio, phone, country, kyc_status, is_verified")
      .eq("user_id", authUser.id)
      .maybeSingle();

    if (profileLookupError) {
      logSupabaseError("ensureProfileRecord profile lookup error:", profileLookupError);
      return parseRole(existingProfile?.role) || resolvedRole || null;
    }

    if (existingProfile) {
      return parseRole(existingProfile.role) || resolvedRole || null;
    }

    const profilePayload: Database["public"]["Tables"]["profiles"]["Insert"] = {
      user_id: authUser.id,
      email: authUser.email ?? null,
      full_name: fullName,
      avatar_url: avatarUrl,
      onboarding_completed: false,
      ...(resolvedRole ? { role: resolvedRole } : {}),
    };

    const { error: insertProfileError } = await supabase.from("profiles").insert(profilePayload);

    if (insertProfileError) {
      if (insertProfileError.code === "23505" || insertProfileError.status === 409) {
        return resolvedRole || null;
      }
      logSupabaseError("ensureProfileRecord insert profile error:", insertProfileError);
    }

    return resolvedRole || null;
  };

  const ensureRoleRecord = async (authUser: User, role: AppRole | null) => {
    if (!role) return null;

    const { data: existingRole, error: lookupError } = await supabase
      .from("user_roles")
      .select("user_id, role")
      .eq("user_id", authUser.id)
      .eq("role", role)
      .maybeSingle();

    if (lookupError) {
      logSupabaseError("ensureRoleRecord lookup role error:", lookupError);
      return role;
    }

    if (existingRole) return role;

    const payload: Database["public"]["Tables"]["user_roles"]["Insert"] = {
      user_id: authUser.id,
      role,
    };

    const { error } = await supabase.from("user_roles").insert(payload);

    if (error) {
      if (error.code === "23505" || error.status === 409) {
        return role;
      }
      logSupabaseError("ensureRoleRecord create role error:", error);
    }

    return role;
  };

  const ensureUserMetadata = async (authUser: User, role: AppRole | null) => {
    if (!role) return;

    const currentRequestedRole = parseRole(authUser.user_metadata?.requested_role);
    const currentRole = parseRole(authUser.user_metadata?.role);
    const currentAccountType = parseRole(authUser.user_metadata?.account_type);

    if (
      currentRequestedRole === role &&
      currentRole === role &&
      currentAccountType === role
    ) {
      return;
    }

    const {
      data: { session: liveSession },
      error: sessionError,
    } = await supabase.auth.getSession();

    if (sessionError) {
      logSupabaseError("ensureUserMetadata getSession error:", sessionError);
      return;
    }

    if (!liveSession?.user || liveSession.user.id !== authUser.id) return;

    const { error } = await supabase.auth.updateUser({
      data: {
        requested_role: role,
        role,
        account_type: role,
        provider_type: role === "learner" ? null : role,
      },
    });

    if (error && !String(error.message || "").includes("User from sub claim in JWT does not exist")) {
      logSupabaseError("ensureUserMetadata update metadata error:", error);
    }
  };

  const ensureUserRecords = async (authUser: User) => {
    const { data: existingProfile, error: existingProfileError } = await supabase
      .from("profiles")
      .select("role, onboarding_completed")
      .eq("user_id", authUser.id)
      .maybeSingle();

    if (existingProfileError) {
      logSupabaseError("ensureUserRecords existing profile role lookup error:", existingProfileError);
    }

    const onboardingDone = existingProfile?.onboarding_completed === true;
    const existingRole = parseRole(existingProfile?.role);

    // Only resolve/write a role if onboarding is complete.
    // Pre-onboarding users have no role — it gets set by finishOnboarding.
    if (!onboardingDone) {
      // Just ensure the profile row exists (no role written)
      await ensureProfileRecord(authUser, null);
      return null;
    }

    // Post-onboarding: use the role from profile, then metadata, never default to learner blindly
    const requestedRole =
      parseRole(authUser.user_metadata?.requested_role) ||
      parseRole(authUser.user_metadata?.role) ||
      parseRole(authUser.user_metadata?.account_type) ||
      getStoredRequestedRole();

    const resolvedRole = existingRole || requestedRole || "learner";

    await Promise.allSettled([
      ensureProfileRecord(authUser, resolvedRole),
      ensureRoleRecord(authUser, resolvedRole),
      ensureUserMetadata(authUser, resolvedRole),
    ]);

    return resolvedRole;
  };

  const syncAuthState = async (nextSession: Session | null) => {
    if (syncingRef.current) return;
    syncingRef.current = true;

    // Hard timeout — never block UI for more than 8 seconds
    const timeout = setTimeout(() => {
      syncingRef.current = false;
      setLoading(false);
    }, 8000);

    try {
      setSession(nextSession ?? null);
      setUser(nextSession?.user ?? null);

      if (!nextSession?.user) {
        clearAuthState();
        return;
      }

      // Check if the session is expired and refresh if needed
      const now = Math.floor(Date.now() / 1000);
      const expiresAt = nextSession.expires_at;

      if (expiresAt && expiresAt < now) {
        console.log("[AuthContext] Session expired, attempting refresh...");

        const { data: { session: refreshedSession }, error: refreshError } = await supabase.auth.refreshSession();

        if (refreshError || !refreshedSession) {
          console.error("[AuthContext] Session refresh failed, logging out");
          await logout();
          return;
        }

        console.log("[AuthContext] Session refreshed successfully");
        nextSession = refreshedSession;
        setSession(refreshedSession);
        setUser(refreshedSession.user);
      }

      const currentUserId = nextSession.user.id;
      const metadataRole = parseRole(nextSession.user.user_metadata?.requested_role);

      if (lastSyncedUserIdRef.current === currentUserId) {
        const nextProfile = await fetchProfile(currentUserId);
        await fetchRoles(currentUserId, parseRole(nextProfile?.role), metadataRole);
        return;
      }

      const ensuredRole = await ensureUserRecords(nextSession.user);
      const nextProfile = await fetchProfile(currentUserId);

      await fetchRoles(currentUserId, parseRole(nextProfile?.role), ensuredRole || metadataRole);

      lastSyncedUserIdRef.current = currentUserId;

      if (nextProfile?.onboarding_completed) {
        clearStoredRequestedRole();
      }
    } catch (err) {
      console.error("syncAuthState error:", err);
    } finally {
      clearTimeout(timeout);
      syncingRef.current = false;
    }
  };

  const refreshProfile = async () => {
    if (!user?.id) return;
    await fetchProfile(user.id);
  };

  const refreshRoles = async () => {
    if (!user?.id) return;
    await fetchRoles(user.id, parseRole(profile?.role), parseRole(user.user_metadata?.requested_role));
  };

  const refreshAll = async () => {
    if (!user?.id) return;
    const nextProfile = await fetchProfile(user.id);
    await fetchRoles(user.id, parseRole(nextProfile?.role), parseRole(user.user_metadata?.requested_role));
  };

  const completeOnboarding = (
    completedProfile: Profile
  ) => {
    const nextCompletedProfile: Profile = {
      ...(profile ?? {}),
      ...completedProfile,
      onboarding_completed: true,
    };
    completedOnboardingProfilesRef.current.set(
      nextCompletedProfile.user_id,
      nextCompletedProfile
    );
    localStorage.setItem(
      onboardingCompletionStorageKey(nextCompletedProfile.user_id),
      "true"
    );
    setProfile((currentProfile) => ({
      ...(currentProfile ?? {}),
      ...nextCompletedProfile,
    }));

    if (completedProfile.role) {
      setRoles((currentRoles) =>
        buildRoleList(
          [...currentRoles, completedProfile.role as AppRole],
          completedProfile.role
        )
      );
    }
  };

  const logout = async () => {
    clearStoredRequestedRole();
    // Clear all Supabase auth data from localStorage immediately
    Object.keys(localStorage).forEach(key => {
      if (key.startsWith("sb-") || key.includes("supabase")) {
        localStorage.removeItem(key);
      }
    });
    // Clear React state immediately so UI updates
    clearAuthState();
    try {
      // Sign out globally with 4s timeout
      await Promise.race([
        supabase.auth.signOut({ scope: "global" }),
        new Promise(resolve => setTimeout(resolve, 4000)),
      ]);
    } catch { }
    window.location.replace("/");
  };

  useEffect(() => {
    let mounted = true;

    const restoreSession = async () => {
      setLoading(true);

      // Skip session restoration on the auth callback page —
      // AuthCallback.tsx handles everything there
      if (window.location.pathname === "/auth/callback") {
        if (mounted) setLoading(false);
        return;
      }

      const url = new URL(window.location.href);
      const code = url.searchParams.get("code");

      if (code) {
        const { error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);
        if (exchangeError) {
          logSupabaseError("exchangeCodeForSession error:", exchangeError);
        }

        url.searchParams.delete("code");
        window.history.replaceState({}, document.title, url.toString());
      }

      const {
        data: { session: nextSession },
        error,
      } = await supabase.auth.getSession();

      if (error) {
        logSupabaseError("getSession error:", error);
      }

      // If we have a session but the user was deleted from Supabase,
      // the profile fetch will fail - auto logout in that case
      if (nextSession?.user) {
        const { data: profile, error: profileError } = await supabase
          .from("profiles")
          .select("user_id")
          .eq("user_id", nextSession.user.id)
          .maybeSingle();

        if (profileError?.code === "PGRST301") {
          // User deleted - clear everything and redirect
          try { await supabase.auth.signOut({ scope: "local" }); } catch { }
          try { window.localStorage.clear(); window.sessionStorage.clear(); } catch { }
          if (mounted) {
            clearAuthState();
            setLoading(false);
            window.location.replace("/login");
          }
          return;
        }
      }

      if (!mounted) return;

      await syncAuthState(nextSession ?? null);

      if (mounted) {
        initialSessionHandledRef.current = true;
        setLoading(false);
      }
    };

    restoreSession();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, nextSession) => {
      if (!mounted) return;

      if (event === "INITIAL_SESSION" && initialSessionHandledRef.current) {
        return;
      }

      if (event === "SIGNED_OUT") {
        clearStoredRequestedRole();
        clearAuthState();
        setLoading(false);
        return;
      }

      await syncAuthState(nextSession ?? null);

      if (mounted) {
        setLoading(false);
      }
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  const primaryRole = useMemo<AppRole | null>(
    () => getPrimaryRole(roles, profile?.role, user?.user_metadata?.requested_role),
    [roles, profile?.role, user?.user_metadata?.requested_role],
  );

  const value = useMemo(
    () => ({
      user,
      session,
      profile,
      roles,
      primaryRole,
      loading,
      completeOnboarding,
      refreshProfile,
      refreshRoles,
      refreshAll,
      logout,
    }),
    [user, session, profile, roles, primaryRole, loading, completeOnboarding],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used inside AuthProvider");
  return context;
}

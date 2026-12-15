import { useCallback, useEffect, useMemo, useRef, useState, type ChangeEvent, type FormEvent, type ReactNode } from "react";
import { Link } from "react-router-dom";
import {
  CheckCircle2,
  Camera,
  Copy,
  Loader2,
  LockKeyhole,
  ShieldCheck,
  X,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import ProfileAvatar from "@/components/shared/ProfileAvatar";
import {
  getCurrentLearnerSubscription,
  type CurrentSubscription,
} from "@/lib/subscriptionBilling";
import "./LearnerSettings.css";

type SettingsTab = "profile" | "learning" | "security";
type ModalType = "profile" | "password" | "sessions" | "mfa" | null;

type LearningPreferences = {
  playback_speed: string;
  video_quality: string;
  autoplay_next_lesson: boolean;
  captions_language: string;
  remember_playback_position: boolean;
  weekly_learning_reminder: boolean;
};

const defaultLearningPreferences: LearningPreferences = {
  playback_speed: "1",
  video_quality: "auto",
  autoplay_next_lesson: true,
  captions_language: "English",
  remember_playback_position: true,
  weekly_learning_reminder: true,
};

const tabs: Array<{ id: SettingsTab; label: string }> = [
  { id: "profile", label: "Profile" },
  { id: "learning", label: "Learning preferences" },
  { id: "security", label: "Security" },
];

function firstAndLastName(value: string) {
  const parts = value.trim().split(/\s+/).filter(Boolean);
  return { firstName: parts[0] || "", lastName: parts.slice(1).join(" ") };
}

function getPlanName(subscription: CurrentSubscription | null) {
  if (!subscription || subscription.status?.toLowerCase() !== "active") return "No active subscription";
  return subscription.plan_code || subscription.plan || "Active learner plan";
}

function SettingCard({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <section className={`learner-settings-card ${className}`}>{children}</section>;
}

function SettingRow({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="learner-settings-row">
      <div>
        <strong>{title}</strong>
        <span>{description}</span>
      </div>
      {children}
    </div>
  );
}

function Toggle({
  checked,
  disabled,
  label,
  onChange,
}: {
  checked: boolean;
  disabled?: boolean;
  label: string;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      className={`learner-settings-toggle${checked ? " is-on" : ""}`}
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span />
      <span className="learner-settings-toggle-label">{checked ? "On" : "Off"}</span>
    </button>
  );
}

function SettingsModal({
  title,
  description,
  onClose,
  children,
  size = "normal",
}: {
  title: string;
  description: string;
  onClose: () => void;
  children: ReactNode;
  size?: "normal" | "wide";
}) {
  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onClose]);

  return (
    <div className="learner-settings-overlay" onMouseDown={onClose}>
      <section
        className={`learner-settings-modal${size === "wide" ? " is-wide" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="learner-settings-modal-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <button className="learner-settings-modal-close" type="button" aria-label="Close dialog" onClick={onClose}>
          <X size={18} />
        </button>
        <h2 id="learner-settings-modal-title">{title}</h2>
        <p className="learner-settings-modal-description">{description}</p>
        {children}
      </section>
    </div>
  );
}

export default function LearnerSettings() {
  const { user, profile, refreshProfile } = useAuth();
  const [tab, setTab] = useState<SettingsTab>("profile");
  const [modal, setModal] = useState<ModalType>(null);
  const [profileSaving, setProfileSaving] = useState(false);
  const [avatarUploading, setAvatarUploading] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [sessionSaving, setSessionSaving] = useState(false);
  const [learningSaving, setLearningSaving] = useState<keyof LearningPreferences | null>(null);
  const [learningLoading, setLearningLoading] = useState(true);
  const [learningError, setLearningError] = useState("");
  const [learningPreferences, setLearningPreferences] = useState(defaultLearningPreferences);
  const [subscription, setSubscription] = useState<CurrentSubscription | null>(null);
  const [subscriptionLoading, setSubscriptionLoading] = useState(true);
  const [profileForm, setProfileForm] = useState({ firstName: "", lastName: "", email: "" });
  const [passwordForm, setPasswordForm] = useState({ current: "", next: "", confirm: "" });
  const [factorsLoading, setFactorsLoading] = useState(true);
  const [verifiedFactorId, setVerifiedFactorId] = useState<string | null>(null);
  const [pendingFactorId, setPendingFactorId] = useState<string | null>(null);
  const [totpSecret, setTotpSecret] = useState("");
  const [totpCode, setTotpCode] = useState("");
  const [factorVerifying, setFactorVerifying] = useState(false);

  const displayName = profile?.full_name || user?.user_metadata?.full_name || user?.user_metadata?.name || "";
  const currentEmail = user?.email || "";
  const avatarInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const names = firstAndLastName(displayName);
    setProfileForm({ ...names, email: currentEmail });
  }, [displayName, currentEmail]);

  const loadLearningPreferences = useCallback(async () => {
    if (!user?.id) {
      setLearningLoading(false);
      return;
    }

    setLearningLoading(true);
    setLearningError("");
    try {
      const { data, error } = await supabase
        .from("learner_learning_preferences")
        .select("playback_speed, video_quality, autoplay_next_lesson, captions_language, remember_playback_position, weekly_learning_reminder")
        .eq("user_id", user.id)
        .maybeSingle();
      if (error) throw error;

      if (data) {
        setLearningPreferences({
          playback_speed: data.playback_speed,
          video_quality: data.video_quality,
          autoplay_next_lesson: data.autoplay_next_lesson,
          captions_language: data.captions_language,
          remember_playback_position: data.remember_playback_position,
          weekly_learning_reminder: data.weekly_learning_reminder,
        });
      } else {
        const { data: created, error: createError } = await supabase
          .from("learner_learning_preferences")
          .insert({ user_id: user.id, ...defaultLearningPreferences })
          .select("playback_speed, video_quality, autoplay_next_lesson, captions_language, remember_playback_position, weekly_learning_reminder")
          .single();
        if (createError) throw createError;
        setLearningPreferences(created);
      }
    } catch (error) {
      console.error("Could not load learning preferences:", error);
      const message = error instanceof Error ? error.message : "Could not load learning preferences.";
      setLearningError(message);
      toast.error(message);
    } finally {
      setLearningLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadLearningPreferences();
  }, [loadLearningPreferences]);

  useEffect(() => {
    if (!user?.id) {
      setSubscriptionLoading(false);
      return;
    }

    let active = true;
    getCurrentLearnerSubscription(user.id)
      .then((result) => { if (active) setSubscription(result); })
      .catch((error) => {
        if (active) {
          console.error("Could not load learner subscription:", error);
          toast.error("Could not load your account plan.");
        }
      })
      .finally(() => { if (active) setSubscriptionLoading(false); });
    return () => { active = false; };
  }, [user?.id]);

  const loadFactors = useCallback(async () => {
    if (!user?.id) {
      setFactorsLoading(false);
      return;
    }
    setFactorsLoading(true);
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const verified = data.all.find((factor) => factor.factor_type === "totp" && factor.status === "verified");
      setVerifiedFactorId(verified?.id || null);
    } catch (error) {
      console.error("Could not load two-step verification status:", error);
      toast.error(error instanceof Error ? error.message : "Could not load security status.");
    } finally {
      setFactorsLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    void loadFactors();
  }, [loadFactors]);

  const updatePreference = async <K extends keyof LearningPreferences>(
    key: K,
    value: LearningPreferences[K],
  ) => {
    if (!user?.id) return;
    const previous = learningPreferences;
    const next = { ...previous, [key]: value };
    setLearningPreferences(next);
    setLearningSaving(key);
    try {
      const { error } = await supabase
        .from("learner_learning_preferences")
        .upsert({ user_id: user.id, ...next }, { onConflict: "user_id" });
      if (error) throw error;
    } catch (error) {
      setLearningPreferences(previous);
      console.error("Could not save learning preference:", error);
      toast.error(error instanceof Error ? error.message : "Could not save this preference.");
    } finally {
      setLearningSaving(null);
    }
  };

  const saveProfile = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user?.id) return;
    const fullName = `${profileForm.firstName.trim()} ${profileForm.lastName.trim()}`.trim();
    if (!fullName) {
      toast.error("Enter your first and last name.");
      return;
    }

    setProfileSaving(true);
    try {
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ full_name: fullName })
        .eq("user_id", user.id);
      if (profileError) throw profileError;

      const { error: metadataError } = await supabase.auth.updateUser({ data: { full_name: fullName } });
      if (metadataError) throw metadataError;

      if (profileForm.email.trim().toLowerCase() !== currentEmail.toLowerCase()) {
        const { error: emailError } = await supabase.auth.updateUser({ email: profileForm.email.trim() });
        if (emailError) throw emailError;
        toast.success("Profile saved. Confirm the email change using the message sent to your new address.");
      } else {
        toast.success("Profile saved.");
      }
      await refreshProfile();
      setModal(null);
    } catch (error) {
      console.error("Could not update learner profile:", error);
      toast.error(error instanceof Error ? error.message : "Could not save your profile.");
    } finally {
      setProfileSaving(false);
    }
  };

  const uploadProfilePhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !user?.id) return;

    const extensions: Record<string, string> = {
      "image/jpeg": "jpg",
      "image/png": "png",
      "image/webp": "webp",
      "image/gif": "gif",
    };
    const extension = extensions[file.type];
    if (!extension) {
      toast.error("Choose a JPG, PNG, WebP, or GIF image.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("Choose an image smaller than 5 MB.");
      return;
    }

    setAvatarUploading(true);
    try {
      const path = `${user.id}/profile-${Date.now()}.${extension}`;
      const { error: uploadError } = await supabase.storage
        .from("avatars")
        .upload(path, file, { contentType: file.type, cacheControl: "3600", upsert: false });
      if (uploadError) throw uploadError;

      const { data } = supabase.storage.from("avatars").getPublicUrl(path);
      const { error: profileError } = await supabase
        .from("profiles")
        .update({ avatar_url: data.publicUrl })
        .eq("user_id", user.id);
      if (profileError) throw profileError;

      await refreshProfile();
      toast.success(profile?.avatar_url ? "Profile photo changed." : "Profile photo uploaded.");
    } catch (error) {
      console.error("Could not upload learner profile photo:", error);
      toast.error(error instanceof Error ? error.message : "Could not upload your profile photo.");
    } finally {
      setAvatarUploading(false);
    }
  };

  const changePassword = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!user?.email) {
      toast.error("Your account email is unavailable.");
      return;
    }
    if (passwordForm.next.length < 8) {
      toast.error("Use a password with at least 8 characters.");
      return;
    }
    if (passwordForm.next !== passwordForm.confirm) {
      toast.error("The new passwords do not match.");
      return;
    }

    setPasswordSaving(true);
    try {
      const { error: reauthError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: passwordForm.current,
      });
      if (reauthError) throw new Error("Your current password is incorrect. Please try again.");
      const { error } = await supabase.auth.updateUser({ password: passwordForm.next });
      if (error) throw error;
      setPasswordForm({ current: "", next: "", confirm: "" });
      setModal(null);
      toast.success("Password updated.");
    } catch (error) {
      console.error("Could not update learner password:", error);
      toast.error(error instanceof Error ? error.message : "Could not update your password.");
    } finally {
      setPasswordSaving(false);
    }
  };

  const signOutOtherSessions = async () => {
    setSessionSaving(true);
    try {
      const { error } = await supabase.auth.signOut({ scope: "others" });
      if (error) throw error;
      setModal(null);
      toast.success("You have been signed out of your other sessions.");
    } catch (error) {
      console.error("Could not sign out other sessions:", error);
      toast.error(error instanceof Error ? error.message : "Could not sign out other sessions.");
    } finally {
      setSessionSaving(false);
    }
  };

  const beginMfaSetup = async () => {
    setFactorVerifying(true);
    try {
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Coursevia authenticator",
      });
      if (error) throw error;
      setPendingFactorId(data.id);
      setTotpSecret(data.totp.secret);
      setTotpCode("");
    } catch (error) {
      console.error("Could not start authenticator setup:", error);
      toast.error(error instanceof Error ? error.message : "Could not start two-step verification.");
    } finally {
      setFactorVerifying(false);
    }
  };

  const verifyMfa = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!pendingFactorId || !/^\d{6}$/.test(totpCode)) {
      toast.error("Enter the 6-digit code from your authenticator app.");
      return;
    }
    setFactorVerifying(true);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: pendingFactorId,
        code: totpCode,
      });
      if (error) throw error;
      setVerifiedFactorId(pendingFactorId);
      setPendingFactorId(null);
      setTotpSecret("");
      setTotpCode("");
      setModal(null);
      toast.success("Two-step verification is enabled.");
    } catch (error) {
      console.error("Could not verify authenticator code:", error);
      toast.error(error instanceof Error ? error.message : "The code could not be verified.");
    } finally {
      setFactorVerifying(false);
    }
  };

  const closeModal = useCallback(async () => {
    const factorId = pendingFactorId;
    setModal(null);
    setPendingFactorId(null);
    setTotpSecret("");
    setTotpCode("");
    if (factorId) {
      const { error } = await supabase.auth.mfa.unenroll({ factorId });
      if (error) {
        console.error("Could not remove incomplete authenticator setup:", error);
        toast.error("Could not discard the unfinished authenticator setup.");
      }
    }
  }, [pendingFactorId]);

  const copyTotpSecret = async () => {
    try {
      await navigator.clipboard.writeText(totpSecret);
      toast.success("Setup key copied.");
    } catch (error) {
      console.error("Could not copy authenticator setup key:", error);
      toast.error("Could not copy the setup key. You can select and copy it manually.");
    }
  };

  const accountPlan = useMemo(() => getPlanName(subscription), [subscription]);

  return (
    <DashboardLayout role="learner">
      <main className="learner-settings-page">
        <div className="learner-settings-inner">
          <header className="learner-settings-header">
            <h1>Settings</h1>
            <p>Manage your account and personalize your learning experience.</p>
          </header>

          <nav className="learner-settings-tabs" aria-label="Settings sections">
            {tabs.map((item) => (
              <button
                key={item.id}
                type="button"
                className={tab === item.id ? "is-active" : ""}
                aria-current={tab === item.id ? "page" : undefined}
                onClick={() => setTab(item.id)}
              >
                {item.label}
              </button>
            ))}
          </nav>

          {learningError && (
            <div className="learner-settings-error" role="alert">
              <span>Learning preferences could not be loaded: {learningError}</span>
              <button type="button" onClick={() => void loadLearningPreferences()}>Try again</button>
            </div>
          )}

          {tab === "profile" && (
            <div className="learner-settings-columns">
              <div className="learner-settings-main-column">
                <SettingCard>
                  <div className="learner-settings-card-heading learner-profile-photo-heading">
                    <div className="learner-profile-photo">
                      <ProfileAvatar
                        src={profile?.avatar_url}
                        name={displayName}
                        className="learner-profile-photo-avatar"
                      />
                      <div>
                        <h2>Profile photo</h2>
                        <p>Use a clear image so people recognize you across Coursevia.</p>
                      </div>
                    </div>
                    <div>
                      <input
                        ref={avatarInputRef}
                        className="learner-profile-photo-input"
                        type="file"
                        accept="image/jpeg,image/png,image/webp,image/gif"
                        onChange={uploadProfilePhoto}
                        aria-label="Choose a profile photo"
                      />
                      <button
                        className="learner-settings-button secondary"
                        type="button"
                        disabled={avatarUploading}
                        onClick={() => avatarInputRef.current?.click()}
                      >
                        {avatarUploading ? <Loader2 size={15} className="learner-settings-spinner" /> : <Camera size={15} />}
                        {avatarUploading ? "Uploading…" : profile?.avatar_url ? "Change photo" : "Upload photo"}
                      </button>
                    </div>
                  </div>
                  <p className="learner-profile-photo-hint">JPG, PNG, WebP, or GIF · up to 5 MB</p>
                </SettingCard>
                <SettingCard>
                  <div className="learner-settings-card-heading">
                    <div><h2>Profile details</h2><p>Update your personal information.</p></div>
                    <button className="learner-settings-button secondary" onClick={() => setModal("profile")}>Edit profile</button>
                  </div>
                  <div className="learner-profile-readonly-grid">
                    <div><span>First name</span><strong>{firstAndLastName(displayName).firstName || "—"}</strong></div>
                    <div><span>Last name</span><strong>{firstAndLastName(displayName).lastName || "—"}</strong></div>
                    <div className="is-full"><span>Email address</span><strong>{currentEmail || "—"}</strong></div>
                  </div>
                </SettingCard>

                <SettingCard>
                  <div className="learner-settings-card-heading">
                    <div><h2>Learning preferences</h2><p>Choose how your lessons play.</p></div>
                  </div>
                  <SettingRow title="Playback speed" description="Default speed for all lessons">
                    <select
                      className="learner-settings-select"
                      value={learningPreferences.playback_speed}
                      disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)}
                      onChange={(event) => void updatePreference("playback_speed", event.target.value)}
                    >
                      {["0.5", "0.75", "1", "1.25", "1.5", "1.75", "2"].map((speed) => (
                        <option key={speed} value={speed}>{speed}×</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow title="Video quality" description="Adjust to your connection">
                    <select
                      className="learner-settings-select"
                      value={learningPreferences.video_quality}
                      disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)}
                      onChange={(event) => void updatePreference("video_quality", event.target.value)}
                    >
                      {["auto", "1080p", "720p", "480p", "360p"].map((quality) => (
                        <option key={quality} value={quality}>{quality === "auto" ? "Auto" : quality}</option>
                      ))}
                    </select>
                  </SettingRow>
                  <SettingRow title="Captions" description="Show captions when available">
                    <select
                      className="learner-settings-select"
                      value={learningPreferences.captions_language}
                      disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)}
                      onChange={(event) => void updatePreference("captions_language", event.target.value)}
                    >
                      {["English", "Spanish", "French", "German", "Portuguese", "Off"].map((language) => (
                        <option key={language} value={language}>{language}</option>
                      ))}
                    </select>
                  </SettingRow>
                </SettingCard>
              </div>

              <aside className="learner-settings-side-column">
                <SettingCard>
                  <h2>Your account</h2>
                  <strong className="learner-settings-plan">{subscriptionLoading ? "Loading plan…" : accountPlan}</strong>
                  <p>Your current Coursevia learning plan.</p>
                  <Link className="learner-settings-button secondary" to="/dashboard/subscription">Manage subscription</Link>
                </SettingCard>
                <SettingCard>
                  <h2>Learning reminders</h2>
                  <p>Stay on track with a gentle reminder to keep learning.</p>
                  <SettingRow title="Weekly reminder" description="Every Monday · Email">
                    <Toggle
                      checked={learningPreferences.weekly_learning_reminder}
                      label="Weekly learning reminder"
                      disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)}
                      onChange={(checked) => void updatePreference("weekly_learning_reminder", checked)}
                    />
                  </SettingRow>
                </SettingCard>
              </aside>
            </div>
          )}

          {tab === "learning" && (
            <div className="learner-settings-columns">
              <div className="learner-settings-main-column">
                <SettingCard>
                  <h2>Playback</h2>
                  <p className="learner-settings-card-intro">Choose how your lessons play across devices.</p>
                  <SettingRow title="Playback speed" description="Default speed for all lessons">
                    <select className="learner-settings-select" value={learningPreferences.playback_speed} disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)} onChange={(event) => void updatePreference("playback_speed", event.target.value)}>
                      {["0.5", "0.75", "1", "1.25", "1.5", "1.75", "2"].map((speed) => <option key={speed} value={speed}>{speed}×</option>)}
                    </select>
                  </SettingRow>
                  <SettingRow title="Video quality" description="Adjust to your connection">
                    <select className="learner-settings-select" value={learningPreferences.video_quality} disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)} onChange={(event) => void updatePreference("video_quality", event.target.value)}>
                      {["auto", "1080p", "720p", "480p", "360p"].map((quality) => <option key={quality} value={quality}>{quality === "auto" ? "Auto" : quality}</option>)}
                    </select>
                  </SettingRow>
                  <SettingRow title="Autoplay next lesson" description="Continue to the next lesson automatically">
                    <Toggle checked={learningPreferences.autoplay_next_lesson} label="Autoplay next lesson" disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)} onChange={(checked) => void updatePreference("autoplay_next_lesson", checked)} />
                  </SettingRow>
                </SettingCard>

                <SettingCard>
                  <h2>Accessibility</h2>
                  <p className="learner-settings-card-intro">Make lessons comfortable to follow.</p>
                  <SettingRow title="Captions" description="Show captions when available">
                    <select className="learner-settings-select" value={learningPreferences.captions_language} disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)} onChange={(event) => void updatePreference("captions_language", event.target.value)}>
                      {["English", "Spanish", "French", "German", "Portuguese", "Off"].map((language) => <option key={language} value={language}>{language}</option>)}
                    </select>
                  </SettingRow>
                  <SettingRow title="Remember playback position" description="Pick up where you left off on any device">
                    <Toggle checked={learningPreferences.remember_playback_position} label="Remember playback position" disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)} onChange={(checked) => void updatePreference("remember_playback_position", checked)} />
                  </SettingRow>
                </SettingCard>
              </div>

              <aside className="learner-settings-side-column">
                <SettingCard>
                  <h2>Learning reminders</h2>
                  <p>Stay on track with a gentle reminder to keep learning.</p>
                  <SettingRow title="Weekly reminder" description="Every Monday · Email">
                    <Toggle checked={learningPreferences.weekly_learning_reminder} label="Weekly learning reminder" disabled={learningLoading || Boolean(learningSaving) || Boolean(learningError)} onChange={(checked) => void updatePreference("weekly_learning_reminder", checked)} />
                  </SettingRow>
                  <button className="learner-settings-button secondary" onClick={() => setTab("learning")}>Manage reminders</button>
                </SettingCard>
                <SettingCard>
                  <h2>Your learning, your pace</h2>
                  <p>Your preferences apply to all video courses. You can change playback settings while watching a lesson, too.</p>
                </SettingCard>
              </aside>
            </div>
          )}

          {tab === "security" && (
            <div className="learner-settings-columns">
              <div className="learner-settings-main-column">
                <SettingCard>
                  <h2>Sign-in security</h2>
                  <p className="learner-settings-card-intro">Keep your account protected.</p>
                  <SettingRow title="Password" description="Use a unique password for your account.">
                    <button className="learner-settings-button secondary" onClick={() => setModal("password")}>Change password</button>
                  </SettingRow>
                  <SettingRow title="Two-step verification" description="Add another layer of protection when signing in.">
                    {factorsLoading ? (
                      <Loader2 className="learner-settings-loading-icon" size={18} />
                    ) : verifiedFactorId ? (
                      <span className="learner-settings-enabled"><CheckCircle2 size={16} /> Enabled</span>
                    ) : (
                      <button className="learner-settings-button secondary" onClick={() => setModal("mfa")}>Set up</button>
                    )}
                  </SettingRow>
                </SettingCard>

                <SettingCard>
                  <h2>Active sessions</h2>
                  <p className="learner-settings-card-intro">Review where you are signed in.</p>
                  <SettingRow title="Current session" description="This device">
                    <span className="learner-settings-current-session">Current</span>
                  </SettingRow>
                  <button className="learner-settings-button secondary" onClick={() => setModal("sessions")}>
                    Sign out of other sessions
                  </button>
                </SettingCard>
              </div>

              <aside className="learner-settings-side-column">
                <SettingCard>
                  <h2>Protect your account</h2>
                  <p>Choose a strong, unique password and enable two-step verification for added security.</p>
                </SettingCard>
                <SettingCard>
                  <h2>Recovery email</h2>
                  <p>Used to help you regain access to your account.</p>
                  <strong className="learner-settings-recovery-email">{currentEmail || "No account email"}</strong>
                  <button className="learner-settings-button secondary" onClick={() => setModal("profile")}>Manage profile</button>
                </SettingCard>
              </aside>
            </div>
          )}
        </div>
      </main>

      {modal === "profile" && (
        <SettingsModal title="Manage profile" description="Update the personal details associated with your account." onClose={() => setModal(null)}>
          <form className="learner-settings-form" onSubmit={(event) => void saveProfile(event)}>
            <div className="learner-settings-form-split">
              <label>First name<input value={profileForm.firstName} onChange={(event) => setProfileForm({ ...profileForm, firstName: event.target.value })} required autoComplete="given-name" /></label>
              <label>Last name<input value={profileForm.lastName} onChange={(event) => setProfileForm({ ...profileForm, lastName: event.target.value })} required autoComplete="family-name" /></label>
            </div>
            <label>Email address<input type="email" value={profileForm.email} onChange={(event) => setProfileForm({ ...profileForm, email: event.target.value })} required autoComplete="email" /></label>
            <p className="learner-settings-form-note">Your email is used for account and recovery messages. Email changes require confirmation.</p>
            <div className="learner-settings-modal-actions">
              <button type="button" className="learner-settings-button secondary" onClick={() => setModal(null)} disabled={profileSaving}>Cancel</button>
              <button type="submit" className="learner-settings-button primary" disabled={profileSaving}>
                {profileSaving ? <Loader2 className="learner-settings-spinner" size={15} /> : null}Save changes
              </button>
            </div>
          </form>
        </SettingsModal>
      )}

      {modal === "password" && (
        <SettingsModal title="Change password" description="Choose a strong, unique password to protect your account." onClose={() => setModal(null)}>
          <form className="learner-settings-form" onSubmit={(event) => void changePassword(event)}>
            <label>Current password<input type="password" value={passwordForm.current} onChange={(event) => setPasswordForm({ ...passwordForm, current: event.target.value })} placeholder="Enter current password" autoComplete="current-password" required /></label>
            <label>New password<input type="password" value={passwordForm.next} onChange={(event) => setPasswordForm({ ...passwordForm, next: event.target.value })} placeholder="Enter new password" autoComplete="new-password" minLength={8} required /></label>
            <p className="learner-settings-form-note">Use at least 8 characters.</p>
            <label>Confirm new password<input type="password" value={passwordForm.confirm} onChange={(event) => setPasswordForm({ ...passwordForm, confirm: event.target.value })} placeholder="Re-enter new password" autoComplete="new-password" minLength={8} required /></label>
            <div className="learner-settings-modal-actions">
              <button type="button" className="learner-settings-button secondary" onClick={() => setModal(null)} disabled={passwordSaving}>Cancel</button>
              <button type="submit" className="learner-settings-button primary" disabled={passwordSaving}>
                {passwordSaving ? <Loader2 className="learner-settings-spinner" size={15} /> : <LockKeyhole size={15} />}Update password
              </button>
            </div>
          </form>
        </SettingsModal>
      )}

      {modal === "sessions" && (
        <SettingsModal title="Sign out of other sessions?" description="You’ll be signed out on every other device where you’re currently logged in." onClose={() => setModal(null)}>
          <div className="learner-settings-session-notice">
            <strong>This session stays active</strong>
            <span>You can sign in again on other devices using your account details.</span>
          </div>
          <div className="learner-settings-modal-actions">
            <button type="button" className="learner-settings-button secondary" onClick={() => setModal(null)} disabled={sessionSaving}>Cancel</button>
            <button type="button" className="learner-settings-button danger" onClick={() => void signOutOtherSessions()} disabled={sessionSaving}>
              {sessionSaving ? <Loader2 className="learner-settings-spinner" size={15} /> : null}Sign out of other sessions
            </button>
          </div>
        </SettingsModal>
      )}

      {modal === "mfa" && (
        <SettingsModal
          title={pendingFactorId ? "Link your authenticator" : "Set up two-step verification"}
          description={pendingFactorId
            ? "Add this account to your authenticator app, then enter the code it generates."
            : "Add an extra layer of security when you sign in."}
          onClose={() => void closeModal()}
        >
          {!pendingFactorId ? (
            <>
              <div className="learner-settings-step-label">Step 1 of 2</div>
              <strong className="learner-settings-method-heading">Choose a verification method</strong>
              <div className="learner-settings-authenticator-option">
                <span aria-hidden="true" />
                <div><strong>Authenticator app</strong><small>Use a code from an app on your phone.</small></div>
              </div>
              <p className="learner-settings-form-note">Continue to link your authenticator app and verify a one-time code.</p>
              <div className="learner-settings-modal-actions">
                <button type="button" className="learner-settings-button secondary" onClick={() => void closeModal()} disabled={factorVerifying}>Cancel</button>
                <button type="button" className="learner-settings-button primary" onClick={() => void beginMfaSetup()} disabled={factorVerifying}>
                  {factorVerifying ? <Loader2 className="learner-settings-spinner" size={15} /> : null}Continue
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="learner-settings-step-label">Step 2 of 2</div>
              <div className="learner-settings-setup-label">Setup key</div>
              <div className="learner-settings-secret">
                <code>{totpSecret}</code>
                <button type="button" onClick={() => void copyTotpSecret()} aria-label="Copy setup key"><Copy size={16} />Copy key</button>
              </div>
              <p className="learner-settings-form-note">Enter this key manually in your authenticator app.</p>
              <form className="learner-settings-form learner-settings-mfa-form" onSubmit={(event) => void verifyMfa(event)}>
                <label>Verification code<input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={totpCode} onChange={(event) => setTotpCode(event.target.value.replace(/\D/g, "").slice(0, 6))} placeholder="Enter 6-digit code" autoComplete="one-time-code" required /></label>
                <div className="learner-settings-modal-actions">
                  <button type="button" className="learner-settings-button secondary" onClick={() => void closeModal()} disabled={factorVerifying}>Cancel</button>
                  <button type="submit" className="learner-settings-button primary" disabled={factorVerifying || totpCode.length !== 6}>
                    {factorVerifying ? <Loader2 className="learner-settings-spinner" size={15} /> : <ShieldCheck size={15} />}Verify and enable
                  </button>
                </div>
              </form>
            </>
          )}
        </SettingsModal>
      )}
    </DashboardLayout>
  );
}

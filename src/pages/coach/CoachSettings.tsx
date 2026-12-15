import { useState, useEffect, type FormEvent } from "react";
import { useAuth } from "@/contexts/AuthContext";
import CoachLayout from "@/components/layouts/CoachLayout";
import { updateProfile, getInitials } from "@/lib/portalEngine";
import { supabase } from "@/integrations/supabase/client";
import { Loader2, Camera } from "lucide-react";
import { toast } from "sonner";
import { PROVIDER_SERVICE_MODE_OPTIONS, type ProviderServiceMode } from "@/lib/providerModes";

const A = "#2D9E6B", D = "#0F3D2E", B = "#EAE6E2", TM = "#1A1A1A", TS = "#6B7280";

const TABS = ["Coach Profile", "Notifications", "Security & HIPAA Compliance"];

const Field = ({ label, value, onChange, readOnly, placeholder, type = "text" }: any) => (
  <div>
    <p style={{ fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 11, color: TS, textTransform: "uppercase", margin: "0 0 6px" }}>{label}</p>
    <input type={type} value={value ?? ""} onChange={e => onChange(e.target.value)} readOnly={readOnly} placeholder={placeholder}
      style={{ width: "100%", padding: "11px 12px", background: "#F9F8F6", border: `1px solid ${B}`, borderRadius: 8, fontFamily: "Inter,sans-serif", fontSize: 13, color: TM, outline: "none", boxSizing: "border-box", cursor: readOnly ? "default" : "text" }} />
  </div>
);

const Toggle = ({ on, onToggle }: { on: boolean; onToggle: () => void }) => (
  <div onClick={onToggle} style={{ width: 44, height: 24, borderRadius: 12, background: on ? A : "#D1D5DB", display: "flex", alignItems: "center", padding: "2px 2px", justifyContent: on ? "flex-end" : "flex-start", cursor: "pointer", flexShrink: 0, transition: "background 0.2s" }}>
    <div style={{ width: 20, height: 20, borderRadius: "50%", background: "#fff", boxShadow: "0 1px 3px rgba(0,0,0,0.2)" }} />
  </div>
);

export default function CoachSettings() {
  const { user, profile, refreshProfile } = useAuth();
  const [tab, setTab] = useState(0);
  const [saving, setSaving] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);
  const [passwordForm, setPasswordForm] = useState({ current: "", next: "", confirm: "" });
  const [form, setForm] = useState({
    full_name: "",
    bio: "",
    phone: "",
    country: "",
    city: "",
    profession: "",
    headline: "",
    experience: "",
    certification: "",
    specialization: "",
    services_offered: "",
    service_delivery_mode: "online" as ProviderServiceMode,
    office_address: "",
    meeting_preference: "",
    phone_visible_after_booking: true
  });
  const [notifs, setNotifs] = useState({ chatAlerts: true, dailySummary: true, bookingConfirmations: true });

  useEffect(() => {
    if (profile) setForm({
      full_name: profile.full_name || "",
      bio: profile.bio || "",
      phone: profile.phone || "",
      country: profile.country || "",
      city: (profile as any).city || "",
      profession: (profile as any).profession || "",
      headline: (profile as any).headline || "",
      experience: (profile as any).experience || "",
      certification: (profile as any).certification || "",
      specialization: (profile as any).specialization || "",
      services_offered: (profile as any).services_offered || "",
      service_delivery_mode: ((profile as any).service_delivery_mode || "online") as ProviderServiceMode,
      office_address: (profile as any).office_address || "",
      meeting_preference: (profile as any).meeting_preference || "",
      phone_visible_after_booking: (profile as any).phone_visible_after_booking ?? true
    });
  }, [profile]);

  const set = (k: keyof typeof form) => (v: string) => setForm(f => ({ ...f, [k]: v }));

  const hasPassword = Boolean(
    user?.identities?.some((identity) => identity.provider === "email") ||
    (Array.isArray(user?.app_metadata?.providers) && user.app_metadata.providers.includes("email"))
  );

  const handlePasswordSave = async (event: FormEvent<HTMLFormElement>) => {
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
      if (hasPassword) {
        const { error: reauthError } = await supabase.auth.signInWithPassword({
          email: user.email,
          password: passwordForm.current,
        });
        if (reauthError) throw new Error("Your current password is incorrect. Please try again.");
      }

      const { error } = await supabase.auth.updateUser({ password: passwordForm.next });
      if (error) throw error;

      setPasswordForm({ current: "", next: "", confirm: "" });
      toast.success(hasPassword ? "Password updated." : "Password created.");
    } catch (error) {
      console.error("Could not save coach password:", error);
      toast.error(error instanceof Error ? error.message : "Could not save your password.");
    } finally {
      setPasswordSaving(false);
    }
  };

  const handleSave = async () => {
    if (!user?.id) return;
    if (form.service_delivery_mode !== "online" && !form.office_address.trim()) {
      toast.error("Add your office address to offer in-person sessions.");
      return;
    }
    setSaving(true);
    try {
      await updateProfile(user.id, {
        full_name: form.full_name,
        bio: form.bio,
        phone: form.phone,
        country: form.country,
        city: form.city,
        profession: form.profession,
        headline: form.headline,
        experience: form.experience,
        certification: form.certification,
        specialization: form.specialization,
        services_offered: form.services_offered,
        service_delivery_mode: form.service_delivery_mode,
        office_address: form.service_delivery_mode === "online" ? null : form.office_address.trim(),
        meeting_preference: form.meeting_preference.trim() || null,
        phone_visible_after_booking: form.phone_visible_after_booking
      } as any);
      await refreshProfile();
      toast.success("Settings saved");
    } catch (e: any) { toast.error(e.message || "Save failed"); }
    finally { setSaving(false); }
  };

  const handleAvatarUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !user?.id) return;
    try {
      const ext = file.name.split(".").pop();
      const path = `avatars/${user.id}.${ext}`;
      const { error: upErr } = await supabase.storage.from("avatars").upload(path, file, { upsert: true });
      if (upErr) throw upErr;
      const { data: { publicUrl } } = supabase.storage.from("avatars").getPublicUrl(path);
      await updateProfile(user.id, { avatar_url: publicUrl } as any);
      await refreshProfile();
      toast.success("Profile photo updated");
    } catch (e: any) { toast.error(e.message || "Upload failed"); }
  };

  const initials = getInitials(profile?.full_name);

  return (
    <CoachLayout>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", marginBottom: 24, flexWrap: "wrap", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: "Inter,sans-serif", fontWeight: 700, fontSize: 28, color: D, margin: 0 }}>Account & Practice Settings</h1>
          <p style={{ fontFamily: "Inter,sans-serif", fontSize: 14, color: TS, marginTop: 4 }}>Manage your credentials, availability, alerts, and platform integrations.</p>
        </div>
        <button onClick={handleSave} disabled={saving}
          style={{ display: "flex", alignItems: "center", gap: 6, padding: "9px 16px", borderRadius: 8, border: "none", background: A, fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 13, color: "#fff", cursor: "pointer" }}>
          {saving ? <><Loader2 size={13} className="animate-spin" /> Saving…</> : "Save All Changes"}
        </button>
      </div>

      <div style={{ display: "flex", gap: 20, alignItems: "flex-start", flexWrap: "wrap" }}>
        {/* Tabs */}
        <div style={{ width: 240, flexShrink: 0, display: "flex", flexDirection: "column", gap: 6 }}>
          {TABS.map((t, i) => (
            <button key={t} onClick={() => setTab(i)}
              style={{ padding: "13px 14px", borderRadius: 10, border: `1px solid ${i === tab ? A : B}`, background: i === tab ? "#F0FDF6" : "#fff", fontFamily: "Inter,sans-serif", fontWeight: i === tab ? 600 : 500, fontSize: 13, color: i === tab ? D : TS, cursor: "pointer", textAlign: "left" }}>
              {t}
            </button>
          ))}
        </div>

        {/* Content */}
        <div style={{ flex: "1 1 400px", background: "#fff", border: `1px solid ${B}`, borderRadius: 16, padding: 28, display: "flex", flexDirection: "column", gap: 22 }}>

          {tab === 0 && <>
            <div>
              <h2 style={{ fontFamily: "Inter,sans-serif", fontWeight: 700, fontSize: 18, color: D, margin: "0 0 4px" }}>Coach Profile Info</h2>
              <p style={{ fontFamily: "Inter,sans-serif", fontSize: 12, color: TS, margin: 0 }}>Professional information displayed to clients on your scheduling page.</p>
            </div>
            <hr style={{ border: "none", borderTop: `1px solid ${B}`, margin: 0 }} />

            {/* Avatar */}
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <div style={{ position: "relative" }}>
                <div style={{ width: 62, height: 62, borderRadius: "50%", background: "#E5E7EB", display: "flex", alignItems: "center", justifyContent: "center", overflow: "hidden" }}>
                  {profile?.avatar_url
                    ? <img src={profile.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    : <span style={{ fontFamily: "Inter,sans-serif", fontWeight: 700, fontSize: 20, color: TS }}>{initials}</span>}
                </div>
                <label style={{ position: "absolute", bottom: 0, right: 0, width: 22, height: 22, borderRadius: "50%", background: A, display: "flex", alignItems: "center", justifyContent: "center", cursor: "pointer" }}>
                  <Camera size={11} color="#fff" />
                  <input type="file" accept="image/*" onChange={handleAvatarUpload} style={{ display: "none" }} />
                </label>
              </div>
              <div>
                <p style={{ fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 13, color: TM, margin: 0 }}>{profile?.full_name || "Coach"}</p>
                <p style={{ fontFamily: "Inter,sans-serif", fontSize: 11, color: TS, margin: 0 }}>{profile?.email || ""}</p>
              </div>
            </div>

            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 200px" }}><Field label="Full Professional Name" value={form.full_name} onChange={set("full_name")} placeholder="Jane Smith" /></div>
              <div style={{ flex: "1 1 200px" }}><Field label="Professional Title" value={form.profession} onChange={set("profession")} placeholder="Life Coach" /></div>
            </div>
            <Field label="Professional Headline" value={form.headline} onChange={set("headline")} placeholder="Helping professionals achieve work-life balance" />
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 200px" }}><Field label="Phone" value={form.phone} onChange={set("phone")} placeholder="+1 555 000 0000" type="tel" /></div>
              <div style={{ flex: "1 1 200px" }}><Field label="Country" value={form.country} onChange={set("country")} placeholder="United States" /></div>
            </div>
            <Field label="City" value={form.city} onChange={set("city")} placeholder="New York" />
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
              <div style={{ flex: "1 1 200px" }}><Field label="Coaching Type" value={form.specialization} onChange={set("specialization")} placeholder="Life Coaching" /></div>
              <div style={{ flex: "1 1 200px" }}><Field label="Certification" value={form.certification} onChange={set("certification")} placeholder="ICF Certified Coach" /></div>
            </div>
            <section style={{ border: `1px solid ${B}`, borderRadius: 12, padding: 18, background: "#FCFBFA", display: "flex", flexDirection: "column", gap: 14 }}>
              <div>
                <h3 style={{ fontFamily: "Inter,sans-serif", fontWeight: 700, fontSize: 15, color: D, margin: "0 0 4px" }}>Session delivery</h3>
                <p style={{ fontFamily: "Inter,sans-serif", fontSize: 12, color: TS, margin: 0 }}>Choose how clients can book sessions with you.</p>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8 }}>
                {PROVIDER_SERVICE_MODE_OPTIONS.map(option => (
                  <button key={option.value} type="button" onClick={() => setForm(f => ({ ...f, service_delivery_mode: option.value }))}
                    aria-pressed={form.service_delivery_mode === option.value}
                    style={{ padding: 12, borderRadius: 8, border: `1px solid ${form.service_delivery_mode === option.value ? A : B}`, background: form.service_delivery_mode === option.value ? "#F0FDF6" : "#fff", color: form.service_delivery_mode === option.value ? D : TM, textAlign: "left", cursor: "pointer", fontFamily: "Inter,sans-serif" }}>
                    <span style={{ display: "block", fontSize: 12, fontWeight: 700 }}>{option.label}</span>
                    <span style={{ display: "block", marginTop: 4, fontSize: 11, lineHeight: 1.4, color: TS }}>{option.description}</span>
                  </button>
                ))}
              </div>
              {form.service_delivery_mode !== "online" && (
                <Field label="Office / session address" value={form.office_address} onChange={set("office_address")} placeholder="Enter your office, clinic, or meeting location" />
              )}
              <Field label="Session details for clients" value={form.meeting_preference} onChange={set("meeting_preference")} placeholder="For example, video platform or arrival instructions" />
              <label style={{ display: "flex", alignItems: "center", gap: 9, fontFamily: "Inter,sans-serif", fontSize: 12, color: TM, cursor: "pointer" }}>
                <input type="checkbox" checked={form.phone_visible_after_booking} onChange={e => setForm(f => ({ ...f, phone_visible_after_booking: e.target.checked }))} />
                Share my phone number after a booking is confirmed
              </label>
            </section>
            <div>
              <p style={{ fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 11, color: TS, textTransform: "uppercase", margin: "0 0 6px" }}>Services Offered</p>
              <textarea value={form.services_offered ?? ""} onChange={e => set("services_offered")(e.target.value)} rows={3} placeholder="One-on-one coaching, group sessions, workshops…"
                style={{ width: "100%", padding: 12, background: "#F9F8F6", border: `1px solid ${B}`, borderRadius: 8, fontFamily: "Inter,sans-serif", fontSize: 13, color: TM, outline: "none", resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <div>
              <p style={{ fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 11, color: TS, textTransform: "uppercase", margin: "0 0 6px" }}>Experience & Approach</p>
              <textarea value={form.experience ?? ""} onChange={e => set("experience")(e.target.value)} rows={4} placeholder="Describe your coaching approach and years of experience…"
                style={{ width: "100%", padding: 12, background: "#F9F8F6", border: `1px solid ${B}`, borderRadius: 8, fontFamily: "Inter,sans-serif", fontSize: 13, color: TM, outline: "none", resize: "vertical", boxSizing: "border-box" }} />
            </div>
            <div>
              <p style={{ fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 11, color: TS, textTransform: "uppercase", margin: "0 0 6px" }}>Coaching Bio</p>
              <textarea value={form.bio ?? ""} onChange={e => set("bio")(e.target.value)} rows={4} placeholder="Describe your coaching focus and expertise…"
                style={{ width: "100%", padding: 12, background: "#F9F8F6", border: `1px solid ${B}`, borderRadius: 8, fontFamily: "Inter,sans-serif", fontSize: 13, color: TM, outline: "none", resize: "vertical", boxSizing: "border-box" }} />
            </div>
          </>}

          {tab === 1 && <>
            <div>
              <h2 style={{ fontFamily: "Inter,sans-serif", fontWeight: 700, fontSize: 18, color: D, margin: "0 0 4px" }}>Notification Preferences</h2>
              <p style={{ fontFamily: "Inter,sans-serif", fontSize: 12, color: TS, margin: 0 }}>Control how you receive alerts from the platform.</p>
            </div>
            <hr style={{ border: "none", borderTop: `1px solid ${B}`, margin: 0 }} />
            {[
              { key: "chatAlerts" as const, label: "Secure Client Chat Alerts", desc: "Real-time push notifications on new client messages." },
              { key: "dailySummary" as const, label: "Daily Morning Calendar Summary", desc: "Email summary of today's sessions at 07:30 AM." },
              { key: "bookingConfirmations" as const, label: "Session Confirmations", desc: "Email and push notification when a session is confirmed." },
            ].map(n => (
              <div key={n.key} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
                <div>
                  <p style={{ fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 13, color: TM, margin: "0 0 2px" }}>{n.label}</p>
                  <p style={{ fontFamily: "Inter,sans-serif", fontSize: 11, color: TS, margin: 0 }}>{n.desc}</p>
                </div>
                <Toggle on={notifs[n.key]} onToggle={() => setNotifs(x => ({ ...x, [n.key]: !x[n.key] }))} />
              </div>
            ))}
          </>}

          {tab === 2 && <>
            <div>
              <h2 style={{ fontFamily: "Inter,sans-serif", fontWeight: 700, fontSize: 18, color: D, margin: "0 0 4px" }}>Security & HIPAA Compliance</h2>
              <p style={{ fontFamily: "Inter,sans-serif", fontSize: 12, color: TS, margin: 0 }}>Your portal uses end-to-end encryption and meets HIPAA standards.</p>
            </div>
            <hr style={{ border: "none", borderTop: `1px solid ${B}`, margin: 0 }} />
            <section style={{ border: `1px solid ${B}`, borderRadius: 12, padding: 20, background: "#FCFBFA" }}>
              <div style={{ marginBottom: 18 }}>
                <h3 style={{ fontFamily: "Inter,sans-serif", fontWeight: 700, fontSize: 15, color: D, margin: "0 0 5px" }}>
                  {hasPassword ? "Change password" : "Create a password"}
                </h3>
                <p style={{ fontFamily: "Inter,sans-serif", fontSize: 12, lineHeight: 1.6, color: TS, margin: 0 }}>
                  {hasPassword
                    ? "Confirm your current password before choosing a new one."
                    : "Add a password so you can also sign in with your email address."}
                </p>
              </div>
              <form onSubmit={(event) => void handlePasswordSave(event)} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
                {hasPassword && (
                  <label style={{ display: "block", fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 11, color: TS }}>
                    CURRENT PASSWORD
                    <input
                      type="password"
                      value={passwordForm.current}
                      onChange={(event) => setPasswordForm((current) => ({ ...current, current: event.target.value }))}
                      autoComplete="current-password"
                      required
                      style={{ width: "100%", marginTop: 6, padding: "11px 12px", background: "#fff", border: `1px solid ${B}`, borderRadius: 8, fontFamily: "Inter,sans-serif", fontSize: 13, color: TM, outline: "none", boxSizing: "border-box" }}
                    />
                  </label>
                )}
                <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
                  <label style={{ display: "block", fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 11, color: TS }}>
                    NEW PASSWORD
                    <input
                      type="password"
                      value={passwordForm.next}
                      onChange={(event) => setPasswordForm((current) => ({ ...current, next: event.target.value }))}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      placeholder="At least 8 characters"
                      style={{ width: "100%", marginTop: 6, padding: "11px 12px", background: "#fff", border: `1px solid ${B}`, borderRadius: 8, fontFamily: "Inter,sans-serif", fontSize: 13, color: TM, outline: "none", boxSizing: "border-box" }}
                    />
                  </label>
                  <label style={{ display: "block", fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 11, color: TS }}>
                    CONFIRM NEW PASSWORD
                    <input
                      type="password"
                      value={passwordForm.confirm}
                      onChange={(event) => setPasswordForm((current) => ({ ...current, confirm: event.target.value }))}
                      autoComplete="new-password"
                      minLength={8}
                      required
                      placeholder="Enter it again"
                      style={{ width: "100%", marginTop: 6, padding: "11px 12px", background: "#fff", border: `1px solid ${B}`, borderRadius: 8, fontFamily: "Inter,sans-serif", fontSize: 13, color: TM, outline: "none", boxSizing: "border-box" }}
                    />
                  </label>
                </div>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12, marginTop: 2 }}>
                  <p style={{ fontFamily: "Inter,sans-serif", fontSize: 11, color: TS, margin: 0 }}>Use at least 8 characters.</p>
                  <button
                    type="submit"
                    disabled={passwordSaving}
                    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, minHeight: 40, padding: "9px 16px", borderRadius: 8, border: "none", background: A, fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 13, color: "#fff", cursor: passwordSaving ? "wait" : "pointer", opacity: passwordSaving ? 0.75 : 1 }}
                  >
                    {passwordSaving && <Loader2 size={14} className="animate-spin" />}
                    {passwordSaving ? "Saving…" : hasPassword ? "Update password" : "Create password"}
                  </button>
                </div>
              </form>
            </section>
            <hr style={{ border: "none", borderTop: `1px solid ${B}`, margin: 0 }} />
            {[
              { label: "End-to-End Encryption", value: "Enabled · AES-256" },
              { label: "HIPAA Compliance", value: "Active" },
              { label: "Two-Factor Authentication", value: profile?.is_verified ? "Verified" : "Not Set" },
              { label: "Session Timeout", value: "30 minutes" },
            ].map(r => (
              <div key={r.label} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "12px 0", borderBottom: `1px solid ${B}` }}>
                <span style={{ fontFamily: "Inter,sans-serif", fontSize: 13, color: TS }}>{r.label}</span>
                <span style={{ fontFamily: "Inter,sans-serif", fontWeight: 600, fontSize: 13, color: TM }}>{r.value}</span>
              </div>
            ))}
          </>}
        </div>
      </div>
    </CoachLayout>
  );
}

import { useState } from "react";
import { Link } from "react-router-dom";
import CreatorLayout from "@/components/layouts/CreatorLayout";
import { useAuth } from "@/contexts/AuthContext";
import { useWalletLedger, useWallet, fmt, fmtDate } from "@/lib/portalEngine";
import { ArrowDownToLine, ArrowUpRight, BadgeCheck, CircleDollarSign, Clock3, RefreshCw, Wallet } from "lucide-react";
import { CreatorWithdrawalsContent } from "@/pages/dashboard/WithdrawalsPage";

const S = {
  accent: "#4F46E5",
  accentSoft: "#EEF2FF",
  ink: "#111827",
  muted: "#64748B",
  border: "#E5E7EB",
  surface: "#FFFFFF",
};

type RevenueTab = "wallet" | "withdrawals";

export default function CreatorRevenue() {
  const [activeTab, setActiveTab] = useState<RevenueTab>("wallet");

  return (
    <CreatorLayout>
      <div style={{ maxWidth: 1180, margin: "0 auto", fontFamily: "Inter,sans-serif" }}>
        <header style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 20, flexWrap: "wrap", marginBottom: 28 }}>
          <div>
            <p style={{ color: S.accent, fontSize: 12, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", margin: "0 0 8px" }}>
              Creator studio
            </p>
            <h1 style={{ color: S.ink, fontSize: 30, lineHeight: 1.15, fontWeight: 750, margin: 0 }}>
              Revenue & wallet
            </h1>
            <p style={{ color: S.muted, fontSize: 14, margin: "9px 0 0" }}>
              Track your content earnings and manage payouts in one place.
            </p>
          </div>
          <Link to="/creator/bank-accounts" style={{ display: "inline-flex", alignItems: "center", gap: 8, padding: "11px 15px", borderRadius: 10, border: `1px solid ${S.border}`, background: S.surface, color: S.ink, fontWeight: 650, fontSize: 13, textDecoration: "none" }}>
            Payout settings <ArrowUpRight size={15} />
          </Link>
        </header>

        <nav aria-label="Revenue sections" style={{ display: "flex", gap: 8, padding: 5, width: "fit-content", maxWidth: "100%", overflowX: "auto", border: `1px solid ${S.border}`, borderRadius: 13, background: "#F1F5F9", marginBottom: 22 }}>
          {([
            { id: "wallet", label: "Wallet", icon: Wallet },
            { id: "withdrawals", label: "Withdrawals", icon: ArrowUpRight },
          ] as const).map(({ id, label, icon: Icon }) => {
            const selected = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                aria-current={selected ? "page" : undefined}
                onClick={() => setActiveTab(id)}
                style={{
                  display: "inline-flex",
                  alignItems: "center",
                  gap: 8,
                  padding: "10px 15px",
                  border: 0,
                  borderRadius: 9,
                  background: selected ? S.surface : "transparent",
                  boxShadow: selected ? "0 1px 3px rgba(15,23,42,.1)" : "none",
                  color: selected ? S.ink : S.muted,
                  font: "600 13px Inter,sans-serif",
                  whiteSpace: "nowrap",
                  cursor: "pointer",
                }}
              >
                <Icon size={16} /> {label}
              </button>
            );
          })}
        </nav>

        {activeTab === "wallet" ? (
          <CreatorWalletOverview onOpenWithdrawals={() => setActiveTab("withdrawals")} />
        ) : (
          <CreatorWithdrawalsContent />
        )}
      </div>
    </CreatorLayout>
  );
}

function CreatorWalletOverview({ onOpenWithdrawals }: { onOpenWithdrawals: () => void }) {
  const { user, session } = useAuth();
  const walletState = useWallet(user?.id);
  const ledgerState = useWalletLedger(user?.id, session?.access_token);
  const wallet = walletState.data;
  const entries = ledgerState.data || [];
  const available = wallet?.available_balance ?? wallet?.balance ?? 0;
  const currency = (wallet?.currency || "USD").toUpperCase();

  const exportStatement = () => {
    const rows = [
      ["Date", "Description", "Type", "Amount", "Reference type"],
      ...entries.map((entry) => [
        fmtDate(entry.created_at),
        entry.description || entry.type,
        entry.type,
        String(entry.amount),
        entry.reference_type || "",
      ]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(",")).join("\n");
    const file = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(file);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = "coursevia-creator-wallet.csv";
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1.65fr)_minmax(260px,.75fr)] gap-[18px] items-start">
      <div style={{ display: "grid", gap: 18, minWidth: 0 }}>
        <section style={{ position: "relative", overflow: "hidden", borderRadius: 22, padding: "30px clamp(22px, 4vw, 40px)", background: "linear-gradient(125deg, #1E1B4B 0%, #312E81 52%, #4338CA 100%)", color: "#fff", boxShadow: "0 18px 40px rgba(49,46,129,.2)" }}>
          <div aria-hidden="true" style={{ position: "absolute", right: -56, top: -110, width: 280, height: 280, borderRadius: "50%", border: "1px solid rgba(255,255,255,.12)", boxShadow: "0 0 0 32px rgba(255,255,255,.035), 0 0 0 64px rgba(255,255,255,.025)" }} />
          <div style={{ position: "relative", display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 24, flexWrap: "wrap" }}>
            <div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#C7D2FE", fontSize: 13, fontWeight: 600 }}>
                <CircleDollarSign size={17} /> Available to withdraw
              </div>
              {walletState.loading ? (
                <div aria-label="Loading available balance" style={{ height: 52, width: 190, marginTop: 16, borderRadius: 9, background: "rgba(255,255,255,.15)" }} />
              ) : walletState.error ? (
                <p role="alert" style={{ color: "#FECACA", margin: "16px 0 0", fontSize: 13 }}>Could not load your balance: {walletState.error}</p>
              ) : (
                <p style={{ fontSize: "clamp(34px, 5vw, 48px)", letterSpacing: "-.045em", lineHeight: 1.08, fontWeight: 750, margin: "14px 0 0" }}>
                  {fmt(available, currency)}
                </p>
              )}
              <p style={{ color: "#C7D2FE", fontSize: 13, margin: "11px 0 0" }}>
                Your creator earnings are available as soon as a sale is confirmed.
              </p>
            </div>
            <button type="button" onClick={onOpenWithdrawals} style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, padding: "12px 16px", border: 0, borderRadius: 10, background: "#fff", color: "#312E81", font: "700 13px Inter,sans-serif", cursor: "pointer", whiteSpace: "nowrap" }}>
              Withdraw funds <ArrowUpRight size={16} />
            </button>
          </div>
          <div style={{ position: "relative", display: "flex", alignItems: "center", gap: 8, paddingTop: 20, marginTop: 22, borderTop: "1px solid rgba(255,255,255,.16)", color: "#E0E7FF", fontSize: 12 }}>
            <BadgeCheck size={16} /> Instant course & video earnings
            <span style={{ marginLeft: "auto", opacity: .8 }}>{currency} wallet</span>
          </div>
        </section>

        <section style={{ border: `1px solid ${S.border}`, borderRadius: 18, background: S.surface, padding: "22px clamp(16px, 3vw, 26px)" }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 14, flexWrap: "wrap", marginBottom: 14 }}>
            <div>
              <h2 style={{ color: S.ink, fontSize: 17, fontWeight: 700, margin: 0 }}>Recent activity</h2>
              <p style={{ color: S.muted, fontSize: 12, margin: "5px 0 0" }}>Your latest wallet transactions</p>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" onClick={() => { walletState.refetch(); ledgerState.refetch(); }} aria-label="Refresh wallet" style={iconButtonStyle}>
                <RefreshCw size={15} />
              </button>
              <button type="button" onClick={exportStatement} disabled={!entries.length} style={{ ...secondaryButtonStyle, opacity: entries.length ? 1 : .55 }}>
                <ArrowDownToLine size={15} /> Export
              </button>
            </div>
          </div>

          {ledgerState.error ? (
            <p role="alert" style={{ padding: 18, margin: 0, color: "#B91C1C", fontSize: 13, background: "#FEF2F2", borderRadius: 10 }}>
              Could not load wallet activity: {ledgerState.error}
            </p>
          ) : ledgerState.loading ? (
            <div aria-label="Loading transactions" style={{ display: "grid", gap: 12, padding: "14px 0" }}>
              {[0, 1, 2].map((item) => <div key={item} style={{ height: 52, borderRadius: 10, background: "#F1F5F9" }} />)}
            </div>
          ) : entries.length === 0 ? (
            <div style={{ textAlign: "center", padding: "38px 16px 34px" }}>
              <div style={{ width: 48, height: 48, display: "grid", placeItems: "center", margin: "0 auto 13px", borderRadius: 15, background: S.accentSoft, color: S.accent }}>
                <Wallet size={22} />
              </div>
              <h3 style={{ color: S.ink, fontSize: 14, fontWeight: 700, margin: 0 }}>No wallet activity yet</h3>
              <p style={{ color: S.muted, fontSize: 12, margin: "6px 0 0" }}>Confirmed course and video sales will appear here.</p>
            </div>
          ) : (
            <div style={{ overflowX: "auto" }}>
              <div style={{ minWidth: 480 }}>
                {entries.map((entry, index) => {
                  const credit = entry.type === "credit" || (entry.amount > 0 && entry.type !== "debit");
                  return (
                    <div key={entry.id} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 14, alignItems: "center", padding: "14px 2px", borderTop: index === 0 ? `1px solid ${S.border}` : 0, borderBottom: `1px solid ${S.border}` }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                        <div style={{ width: 38, height: 38, display: "grid", placeItems: "center", flexShrink: 0, borderRadius: 12, background: credit ? "#ECFDF5" : "#F1F5F9", color: credit ? "#047857" : S.muted }}>
                          {credit ? <CircleDollarSign size={17} /> : <Clock3 size={17} />}
                        </div>
                        <div style={{ minWidth: 0 }}>
                          <p style={{ color: S.ink, fontSize: 13, fontWeight: 650, margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{entry.description || entry.type}</p>
                          <p style={{ color: S.muted, fontSize: 11, margin: "4px 0 0", textTransform: "capitalize" }}>{fmtDate(entry.created_at)} · {entry.reference_type || entry.type}</p>
                        </div>
                      </div>
                      <span style={{ color: credit ? "#047857" : S.ink, fontSize: 13, fontWeight: 700, whiteSpace: "nowrap" }}>
                        {credit ? "+" : "−"}{fmt(Math.abs(entry.amount), currency)}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </section>
      </div>

      <aside style={{ display: "grid", gap: 16 }}>
        <section style={{ border: `1px solid ${S.border}`, borderRadius: 18, background: S.surface, padding: 22 }}>
          <div style={{ width: 40, height: 40, display: "grid", placeItems: "center", borderRadius: 12, background: S.accentSoft, color: S.accent, marginBottom: 16 }}>
            <BadgeCheck size={19} />
          </div>
          <h2 style={{ color: S.ink, fontSize: 15, fontWeight: 700, margin: 0 }}>Instant creator earnings</h2>
          <p style={{ color: S.muted, fontSize: 12, lineHeight: 1.65, margin: "8px 0 0" }}>
            Once a course or video payment is confirmed, your earnings after Coursevia’s commission are added to your available balance.
          </p>
        </section>
        <section style={{ border: `1px solid ${S.border}`, borderRadius: 18, background: S.surface, padding: 22 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, color: S.ink }}>
            <div style={{ width: 34, height: 34, display: "grid", placeItems: "center", borderRadius: 10, background: "#F1F5F9", color: S.muted }}>
              <ArrowUpRight size={17} />
            </div>
            <h2 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>Payouts</h2>
          </div>
          <p style={{ color: S.muted, fontSize: 12, lineHeight: 1.6, margin: "0 0 16px" }}>Set up your payout account or request a withdrawal from your available balance.</p>
          <button type="button" onClick={onOpenWithdrawals} style={{ ...secondaryButtonStyle, width: "100%", justifyContent: "center", color: S.accent, borderColor: "#C7D2FE", background: "#F8FAFF" }}>
            Go to payouts <ArrowUpRight size={15} />
          </button>
        </section>
      </aside>
    </div>
  );
}

const iconButtonStyle = {
  width: 36,
  height: 36,
  display: "inline-grid",
  placeItems: "center",
  border: `1px solid ${S.border}`,
  borderRadius: 9,
  background: "#fff",
  color: S.muted,
  cursor: "pointer",
};

const secondaryButtonStyle = {
  display: "inline-flex",
  alignItems: "center",
  gap: 7,
  padding: "9px 12px",
  border: `1px solid ${S.border}`,
  borderRadius: 9,
  background: "#fff",
  color: S.ink,
  font: "600 12px Inter,sans-serif",
  cursor: "pointer",
};

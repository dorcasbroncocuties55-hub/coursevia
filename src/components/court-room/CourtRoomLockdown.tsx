/**
 * CourtRoomLockdown
 *
 * Full-portal blocking overlay shown to a coach or therapist when they have
 * an active court case.  Renders the entire court-room experience inline so
 * the provider never needs to navigate away:
 *   - Case header  (case number, disputed amount, dispute type)
 *   - Participants (judge name + rank, learner name, provider name)
 *   - Live chat    (real-time via Supabase channel)
 *   - Evidence     (upload + gallery — both sides can submit)
 *   - Mercy banner (shown when mercy window is active with countdown)
 *
 * Props
 *   userId          – current user's auth uid
 *   role            – "coach" | "therapist"
 *   onMercyWindow   – called when mercy window activates (portal can re-render)
 */

import { useEffect, useRef, useState, useCallback } from "react";
import { Link } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import ProfileAvatar from "@/components/shared/ProfileAvatar";
import {
  Scale, User, Gavel, Send, Upload, FileText, Image, Video,
  Music, File, X, CheckCircle, AlertTriangle, Shield, Clock,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";

// ─── Types ────────────────────────────────────────────────────────────────────

interface CaseDetails {
  id: string;
  case_number: string;
  dispute_type: string;
  status: string;
  priority_level: string;
  disputed_amount: number;
  opened_at: string;
  learner_id: string;
  provider_id: string;
  assigned_judge_id?: string;
  judges?: { full_name: string; rank: string };
  learner_name?: string;
  learner_avatar_url?: string | null;
  provider_name?: string;
  provider_avatar_url?: string | null;
}

interface CaseMessage {
  id: string;
  sender_id: string;
  sender_type: "learner" | "provider" | "judge" | "system";
  message_type: string;
  content: string;
  created_at: string;
}

interface UploadFile {
  localId: string;
  file: File;
  preview?: string;
  status: "pending" | "uploading" | "done" | "error";
  error?: string;
}

interface Props {
  userId: string;
  role: "coach" | "therapist";
  onMercyWindow?: () => void;
}

// ─── Allowed upload types ─────────────────────────────────────────────────────

const ALLOWED_MIME: Record<string, { label: string }> = {
  "image/jpeg": { label: "JPEG" },
  "image/png": { label: "PNG" },
  "image/webp": { label: "WebP" },
  "image/gif": { label: "GIF" },
  "application/pdf": { label: "PDF" },
  "application/msword": { label: "DOC" },
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": { label: "DOCX" },
  "video/mp4": { label: "MP4" },
  "video/quicktime": { label: "MOV" },
  "audio/mpeg": { label: "MP3" },
  "audio/wav": { label: "WAV" },
  "text/plain": { label: "TXT" },
};

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

// ─── Helper: file type icon ───────────────────────────────────────────────────

const FileIcon = ({ mime }: { mime: string }) => {
  if (mime.startsWith("image/")) return <Image size={18} className="text-blue-400" />;
  if (mime.startsWith("video/")) return <Video size={18} className="text-purple-400" />;
  if (mime.startsWith("audio/")) return <Music size={18} className="text-green-400" />;
  if (mime === "application/pdf") return <FileText size={18} className="text-red-400" />;
  return <File size={18} className="text-gray-400" />;
};

// ─── Main component ───────────────────────────────────────────────────────────

export default function CourtRoomLockdown({ userId, role, onMercyWindow }: Props) {
  // ── Case data ──────────────────────────────────────────────────────────────
  const [caseData, setCaseData] = useState<CaseDetails | null>(null);
  const [loadingCase, setLoadingCase] = useState(true);
  const [caseError, setCaseError] = useState<string | null>(null);

  // ── Mercy window ───────────────────────────────────────────────────────────
  const [mercyActive, setMercyActive] = useState(false);
  const [mercyEnd, setMercyEnd] = useState<Date | null>(null);
  const [mercySecondsLeft, setMercySecondsLeft] = useState(0);
  const mercyTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Judge-granted access ───────────────────────────────────────────────────
  const [judgeAccessActive, setJudgeAccessActive] = useState(false);
  const [judgeAccessEnd, setJudgeAccessEnd] = useState<Date | null>(null);
  const [judgeAccessReason, setJudgeAccessReason] = useState<string | null>(null);
  const [judgeAccessSeconds, setJudgeAccessSeconds] = useState(0);
  const judgeAccessTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  // ── Chat ───────────────────────────────────────────────────────────────────
  const [messages, setMessages] = useState<CaseMessage[]>([]);
  const [msgInput, setMsgInput] = useState("");
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  // ── Evidence ───────────────────────────────────────────────────────────────
  const [activeTab, setActiveTab] = useState<"chat" | "evidence">("chat");
  const [files, setFiles] = useState<UploadFile[]>([]);
  const [evTitle, setEvTitle] = useState("");
  const [evDesc, setEvDesc] = useState("");
  const [evWeight, setEvWeight] = useState<"minor" | "normal" | "major" | "critical">("normal");
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Scroll chat to bottom ──────────────────────────────────────────────────
  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // ── Load active court case for this provider ───────────────────────────────
  const loadCase = useCallback(async () => {
    setLoadingCase(true);
    setCaseError(null);
    try {
      // Find open/under_review case where this user is the provider
      const { data: cases, error } = await supabase
        .from("court_cases")
        .select(`
          id, case_number, dispute_type, status, priority_level,
          disputed_amount, opened_at, learner_id, provider_id,
          assigned_judge_id,
          judges ( full_name, rank )
        `)
        .eq("provider_id", userId)
        .in("status", ["open", "under_review", "in_progress"])
        .order("opened_at", { ascending: false })
        .limit(1);

      if (error) throw error;
      if (!cases || cases.length === 0) {
        // No active case — provider is free
        setCaseData(null);
        setLoadingCase(false);
        return;
      }

      const c = cases[0] as any;

      // Fetch learner name
      const { data: learnerProfile } = await supabase
        .from("profiles")
        .select("full_name, avatar_url")
        .eq("user_id", c.learner_id)
        .maybeSingle();

      // Fetch provider name
      const { data: providerProfile } = await supabase
        .from("profiles")
        .select("full_name, avatar_url")
        .eq("user_id", c.provider_id)
        .maybeSingle();

      setCaseData({
        ...c,
        judges: c.judges ?? undefined,
        learner_name: learnerProfile?.full_name || "Learner",
        learner_avatar_url: learnerProfile?.avatar_url,
        provider_name: providerProfile?.full_name || "Provider",
        provider_avatar_url: providerProfile?.avatar_url,
      });

      // Load messages
      const { data: msgs } = await supabase
        .from("case_messages")
        .select("*")
        .eq("case_id", c.id)
        .order("created_at", { ascending: true });
      setMessages((msgs as CaseMessage[]) || []);

    } catch (e: any) {
      setCaseError(e?.message || "Failed to load case");
    } finally {
      setLoadingCase(false);
    }
  }, [userId]);

  useEffect(() => { loadCase(); }, [loadCase]);

  // ── Real-time messages subscription ───────────────────────────────────────
  useEffect(() => {
    if (!caseData?.id) return;
    const channel = supabase
      .channel(`lockdown-msgs-${caseData.id}`)
      .on("postgres_changes", {
        event: "INSERT",
        schema: "public",
        table: "case_messages",
        filter: `case_id=eq.${caseData.id}`,
      }, (payload) => {
        setMessages(prev => [...prev, payload.new as CaseMessage]);
      })
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [caseData?.id]);

  // ── Mercy window polling (every 60 s) ─────────────────────────────────────
  const checkMercy = useCallback(async () => {
    if (!userId) return;
    try {
      const res = await fetch(`/api/court/provider/restrictions/${userId}`, {
        headers: { "x-user-id": userId },
      });
      const data = await res.json();

      // Mercy window (booking-based)
      if (data?.mercyWindow?.hasAccess) {
        const endTime = data.mercyWindow.accessEnd
          ? new Date(data.mercyWindow.accessEnd)
          : null;
        setMercyActive(true);
        setMercyEnd(endTime);
        onMercyWindow?.();
      } else {
        setMercyActive(false);
        setMercyEnd(null);
      }

      // Judge-granted access
      if (data?.judgeGrantedAccess?.hasAccess) {
        const expiresAt = data.judgeGrantedAccess.expiresAt
          ? new Date(data.judgeGrantedAccess.expiresAt)
          : null;
        setJudgeAccessActive(true);
        setJudgeAccessEnd(expiresAt);
        setJudgeAccessReason(data.judgeGrantedAccess.reason || null);
        onMercyWindow?.();
      } else {
        setJudgeAccessActive(false);
        setJudgeAccessEnd(null);
        setJudgeAccessReason(null);
      }
    } catch {
      // silently ignore
    }
  }, [userId, onMercyWindow]);

  useEffect(() => {
    checkMercy();
    const poll = setInterval(checkMercy, 60_000);
    return () => clearInterval(poll);
  }, [checkMercy]);

  // ── Mercy countdown ────────────────────────────────────────────────────────
  useEffect(() => {
    if (mercyTimerRef.current) clearInterval(mercyTimerRef.current);
    if (!mercyActive || !mercyEnd) return;
    const tick = () => {
      const left = Math.max(0, Math.round((mercyEnd.getTime() - Date.now()) / 1000));
      setMercySecondsLeft(left);
      if (left === 0) { setMercyActive(false); setMercyEnd(null); }
    };
    tick();
    mercyTimerRef.current = setInterval(tick, 1000);
    return () => { if (mercyTimerRef.current) clearInterval(mercyTimerRef.current); };
  }, [mercyActive, mercyEnd]);

  // ── Judge-access countdown ─────────────────────────────────────────────────
  useEffect(() => {
    if (judgeAccessTimerRef.current) clearInterval(judgeAccessTimerRef.current);
    if (!judgeAccessActive || !judgeAccessEnd) return;
    const tick = () => {
      const left = Math.max(0, Math.round((judgeAccessEnd.getTime() - Date.now()) / 1000));
      setJudgeAccessSeconds(left);
      if (left === 0) {
        setJudgeAccessActive(false);
        setJudgeAccessEnd(null);
        setJudgeAccessReason(null);
      }
    };
    tick();
    judgeAccessTimerRef.current = setInterval(tick, 1000);
    return () => { if (judgeAccessTimerRef.current) clearInterval(judgeAccessTimerRef.current); };
  }, [judgeAccessActive, judgeAccessEnd]);

  const fmtCountdown = (s: number) => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return `${m}:${sec.toString().padStart(2, "0")}`;
  };

  // ── Send message ───────────────────────────────────────────────────────────
  const sendMessage = async () => {
    if (!msgInput.trim() || !caseData || sending) return;
    setSending(true);
    try {
      const { error } = await supabase.from("case_messages").insert({
        case_id: caseData.id,
        sender_id: userId,
        sender_type: "provider",
        message_type: "text",
        content: msgInput.trim(),
        is_internal: false,
        visible_to: ["learner", "provider", "judge"],
      });
      if (error) throw error;
      setMsgInput("");
    } catch (e: any) {
      toast.error(e?.message || "Failed to send message");
    } finally {
      setSending(false);
    }
  };

  // ── Evidence file select ───────────────────────────────────────────────────
  const addFiles = async (list: FileList) => {
    const added: UploadFile[] = [];
    for (let i = 0; i < list.length; i++) {
      const f = list[i];
      if (f.size > MAX_BYTES) { toast.error(`${f.name} exceeds 25 MB`); continue; }
      if (!ALLOWED_MIME[f.type]) { toast.error(`${f.name}: file type not allowed`); continue; }
      let preview: string | undefined;
      if (f.type.startsWith("image/")) {
        preview = await new Promise<string>(res => {
          const r = new FileReader();
          r.onload = e => res(e.target!.result as string);
          r.readAsDataURL(f);
        });
      }
      added.push({ localId: crypto.randomUUID(), file: f, preview, status: "pending" });
    }
    setFiles(prev => [...prev, ...added]);
  };

  // ── Upload evidence ────────────────────────────────────────────────────────
  const uploadEvidence = async () => {
    if (!evTitle.trim() || files.length === 0 || !caseData || uploading) return;
    setUploading(true);
    let allOk = true;
    for (const fu of files) {
      setFiles(prev => prev.map(f => f.localId === fu.localId ? { ...f, status: "uploading" } : f));
      try {
        // Upload to storage
        const ext = fu.file.name.split(".").pop() || "bin";
        const path = `${caseData.id}/${Date.now()}-${fu.localId}.${ext}`;
        const { error: storErr } = await supabase.storage
          .from("evidence-files")
          .upload(path, fu.file);
        if (storErr) throw storErr;
        const { data: urlData } = supabase.storage.from("evidence-files").getPublicUrl(path);

        // Determine type
        let evidenceType = "document";
        if (fu.file.type.startsWith("image/")) evidenceType = "image";
        else if (fu.file.type.startsWith("video/")) evidenceType = "video";
        else if (fu.file.type.startsWith("audio/")) evidenceType = "audio";

        // Create record via backend
        const res = await fetch(`/api/court/case/${caseData.id}/evidence`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-user-id": userId,
            "x-user-role": "provider",
          },
          body: JSON.stringify({
            title: files.length === 1 ? evTitle : `${evTitle} (${files.indexOf(fu) + 1}/${files.length})`,
            description: evDesc || undefined,
            evidenceType,
            fileName: fu.file.name,
            fileUrl: urlData.publicUrl,
            fileSize: fu.file.size,
            fileType: fu.file.type,
            evidenceWeight: evWeight,
            isPublic: true,
          }),
        });
        if (!res.ok) throw new Error("Evidence record failed");
        setFiles(prev => prev.map(f => f.localId === fu.localId ? { ...f, status: "done" } : f));
      } catch (e: any) {
        allOk = false;
        setFiles(prev => prev.map(f =>
          f.localId === fu.localId ? { ...f, status: "error", error: e?.message || "Upload failed" } : f
        ));
      }
    }
    setUploading(false);
    if (allOk) {
      toast.success("Evidence submitted successfully");
      setFiles([]); setEvTitle(""); setEvDesc(""); setEvWeight("normal");
    }
  };

  // ── Helpers ────────────────────────────────────────────────────────────────
  const senderLabel = (msg: CaseMessage) => {
    if (msg.sender_type === "system") return "System";
    if (msg.sender_type === "judge") return `Judge ${caseData?.judges?.full_name || ""}`;
    if (msg.sender_id === caseData?.learner_id) return caseData?.learner_name || "Learner";
    if (msg.sender_id === caseData?.provider_id) return caseData?.provider_name || "Provider";
    return "Participant";
  };

  const bubbleColor = (msg: CaseMessage) => {
    if (msg.sender_type === "system") return "bg-blue-900 border border-blue-700 mx-auto text-center text-xs";
    if (msg.sender_type === "judge") return "bg-yellow-900 border border-yellow-700";
    if (msg.sender_id === userId) return "bg-[#0b7e84] text-white";
    return "bg-gray-700";
  };

  const fmtBytes = (b: number) => {
    if (b < 1024) return `${b} B`;
    if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
    return `${(b / 1024 / 1024).toFixed(1)} MB`;
  };

  // ── Loading / no case ──────────────────────────────────────────────────────
  if (loadingCase) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900">
        <div className="text-center text-white">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-[#0b7e84] mx-auto mb-4" />
          <p>Checking account status…</p>
        </div>
      </div>
    );
  }

  if (caseError) {
    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900">
        <div className="text-center text-white max-w-sm">
          <AlertTriangle className="mx-auto text-red-400 mb-4" size={48} />
          <h2 className="text-xl font-bold mb-2">Could not load case</h2>
          <p className="text-gray-400 mb-4">{caseError}</p>
          <button onClick={loadCase} className="flex items-center gap-2 mx-auto bg-[#0b7e84] px-4 py-2 rounded-lg text-white">
            <RefreshCw size={16} /> Retry
          </button>
        </div>
      </div>
    );
  }

  // No active case — render nothing (parent renders normally)
  if (!caseData) return null;

  // ── Full lockdown UI ───────────────────────────────────────────────────────
  return (
    <div className="fixed inset-0 z-50 bg-gray-900 flex flex-col overflow-hidden">

      {/* ── Judge-granted access banner ── */}
      {judgeAccessActive && (
        <div className="bg-blue-600 text-white px-6 py-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Gavel size={16} />
            Judge has granted you temporary portal access to gather evidence
            {judgeAccessReason && <span className="font-normal opacity-80">— {judgeAccessReason}</span>}
          </div>
          <span className="font-mono font-bold text-sm bg-blue-700 px-3 py-1 rounded-lg">
            {fmtCountdown(judgeAccessSeconds)} remaining
          </span>
        </div>
      )}

      {/* ── Mercy window banner ── */}
      {mercyActive && !judgeAccessActive && (
        <div className="bg-amber-500 text-amber-900 px-6 py-2 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2 font-semibold text-sm">
            <Clock size={16} />
            Mercy Window Active — temporary dashboard access granted for your upcoming session
          </div>
          <span className="font-mono font-bold text-sm">
            Closes in {fmtCountdown(mercySecondsLeft)}
          </span>
        </div>
      )}

      {/* ── Header ── */}
      <header className="bg-gray-800 border-b border-gray-700 px-6 py-4 shrink-0">
        <div className="flex items-center justify-between flex-wrap gap-3">
          <div className="flex items-center gap-4">
            <Scale className="text-[#0b7e84] shrink-0" size={32} />
            <div>
              <h1 className="text-xl font-bold text-white">
                Court Room — Case {caseData.case_number}
              </h1>
              <div className="flex flex-wrap items-center gap-3 mt-1 text-sm text-gray-300">
                <span className="capitalize">{caseData.dispute_type.replace(/_/g, " ")}</span>
                <span>•</span>
                <span className={`px-2 py-0.5 rounded-full text-xs font-semibold ${caseData.priority_level === "urgent" ? "bg-red-600 text-white" :
                  caseData.priority_level === "high" ? "bg-orange-500 text-white" :
                    caseData.priority_level === "medium" ? "bg-yellow-500 text-gray-900" :
                      "bg-green-600 text-white"
                  }`}>
                  {caseData.priority_level.toUpperCase()}
                </span>
                <span>•</span>
                <span className="font-semibold text-white">${caseData.disputed_amount}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span className={`px-3 py-1 rounded-full text-xs font-semibold ${caseData.status === "resolved" ? "bg-green-700 text-green-100" :
              "bg-blue-700 text-blue-100"
              }`}>
              {caseData.status.replace(/_/g, " ").toUpperCase()}
            </span>
            <Link
              to={`/court-room/${caseData.id}`}
              className="rounded-lg border border-gray-600 px-3 py-2 text-sm font-medium text-white transition hover:border-[#0b7e84] hover:bg-gray-700"
            >
              Open case workspace
            </Link>
          </div>
        </div>
      </header>

      {/* ── Tab bar ── */}
      <div className="bg-gray-800 border-b border-gray-700 px-6 shrink-0">
        <div className="flex gap-8">
          {(["chat", "evidence"] as const).map(tab => (
            <button
              key={tab}
              onClick={() => setActiveTab(tab)}
              className={`py-3 text-sm font-medium border-b-2 transition capitalize ${activeTab === tab
                ? "border-[#0b7e84] text-[#0b7e84]"
                : "border-transparent text-gray-400 hover:text-gray-200"
                }`}
            >
              {tab === "chat" ? "💬 Live Chat" : "📁 Evidence"}
            </button>
          ))}
        </div>
      </div>

      {/* ── Body ── */}
      <div className="flex-1 flex overflow-hidden">

        {/* ── LEFT: chat / evidence panel ── */}
        <div className="flex-1 flex flex-col overflow-hidden">

          {activeTab === "chat" && (
            <>
              {/* Messages */}
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {messages.length === 0 && (
                  <p className="text-center text-gray-500 text-sm mt-8">
                    No messages yet. State your position clearly for the judge.
                  </p>
                )}
                {messages.map(msg => (
                  <div key={msg.id} className={`flex ${msg.sender_id === userId ? "justify-end" : "justify-start"}`}>
                    <div className={`max-w-md px-4 py-3 rounded-xl text-sm text-white ${bubbleColor(msg)}`}>
                      <div className="flex items-center gap-2 mb-1 opacity-75 text-xs">
                        {msg.sender_type === "judge" && <Gavel size={11} />}
                        {msg.sender_type === "system" && <Shield size={11} />}
                        {(msg.sender_type === "learner" || msg.sender_type === "provider") && <User size={11} />}
                        <span className="font-medium">{senderLabel(msg)}</span>
                        <span className="ml-auto">{new Date(msg.created_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                      </div>
                      <div className="whitespace-pre-wrap">{msg.content}</div>
                    </div>
                  </div>
                ))}
                <div ref={messagesEndRef} />
              </div>

              {/* Input */}
              <div className="border-t border-gray-700 p-4 shrink-0">
                <div className="flex gap-3">
                  <input
                    value={msgInput}
                    onChange={e => setMsgInput(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && !e.shiftKey && sendMessage()}
                    placeholder="State your position for the judge…"
                    className="flex-1 bg-gray-700 border border-gray-600 rounded-lg px-4 py-2 text-white placeholder-gray-400 text-sm focus:outline-none focus:border-[#0b7e84]"
                  />
                  <button
                    onClick={sendMessage}
                    disabled={!msgInput.trim() || sending}
                    className="bg-[#0b7e84] hover:bg-[#096a70] disabled:bg-gray-600 text-white px-4 rounded-lg transition"
                  >
                    <Send size={18} />
                  </button>
                </div>
                <p className="text-xs text-gray-500 mt-1">All messages are visible to the learner and assigned judge.</p>
              </div>
            </>
          )}

          {activeTab === "evidence" && (
            <div className="flex-1 overflow-y-auto p-4">
              <div className="max-w-2xl mx-auto space-y-5">
                <h3 className="text-lg font-bold text-white flex items-center gap-2">
                  <Upload size={20} className="text-[#0b7e84]" />
                  Submit Evidence
                </h3>

                {/* Form */}
                <div className="space-y-3">
                  <input
                    value={evTitle}
                    onChange={e => setEvTitle(e.target.value)}
                    placeholder="Evidence title *"
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#0b7e84]"
                  />
                  <textarea
                    value={evDesc}
                    onChange={e => setEvDesc(e.target.value)}
                    placeholder="Description (optional)"
                    rows={2}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#0b7e84] resize-none"
                  />
                  <select
                    value={evWeight}
                    onChange={e => setEvWeight(e.target.value as any)}
                    className="w-full bg-gray-700 border border-gray-600 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#0b7e84]"
                  >
                    <option value="minor">Minor — supporting info</option>
                    <option value="normal">Normal — standard evidence</option>
                    <option value="major">Major — important proof</option>
                    <option value="critical">Critical — key evidence</option>
                  </select>
                </div>

                {/* Drop zone */}
                <div
                  onDrop={e => { e.preventDefault(); setDragActive(false); e.dataTransfer.files && addFiles(e.dataTransfer.files); }}
                  onDragOver={e => { e.preventDefault(); setDragActive(true); }}
                  onDragLeave={() => setDragActive(false)}
                  onClick={() => fileInputRef.current?.click()}
                  className={`relative border-2 border-dashed rounded-xl p-8 text-center cursor-pointer transition ${dragActive ? "border-[#0b7e84] bg-gray-700" : "border-gray-600 hover:border-gray-500"
                    }`}
                >
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept={Object.keys(ALLOWED_MIME).join(",")}
                    className="hidden"
                    onChange={e => e.target.files && addFiles(e.target.files)}
                  />
                  <Upload className="mx-auto text-gray-400 mb-2" size={36} />
                  <p className="text-gray-300 text-sm">Drop files here or click to browse</p>
                  <p className="text-gray-500 text-xs mt-1">Images, Videos, PDFs, Docs, Audio — max 25 MB each</p>
                </div>

                {/* File list */}
                {files.length > 0 && (
                  <div className="space-y-2">
                    {files.map(fu => (
                      <div key={fu.localId} className="flex items-center gap-3 bg-gray-700 border border-gray-600 rounded-lg p-3">
                        {fu.preview
                          ? <img src={fu.preview} className="w-10 h-10 rounded object-cover" alt="" />
                          : <div className="w-10 h-10 bg-gray-600 rounded flex items-center justify-center"><FileIcon mime={fu.file.type} /></div>
                        }
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-white truncate">{fu.file.name}</p>
                          <p className="text-xs text-gray-400">{fmtBytes(fu.file.size)}</p>
                          {fu.status === "uploading" && <div className="mt-1 h-1 bg-gray-600 rounded-full"><div className="h-1 bg-[#0b7e84] rounded-full w-1/2 animate-pulse" /></div>}
                          {fu.status === "done" && <p className="text-xs text-green-400 flex items-center gap-1 mt-0.5"><CheckCircle size={10} /> Uploaded</p>}
                          {fu.status === "error" && <p className="text-xs text-red-400 flex items-center gap-1 mt-0.5"><AlertTriangle size={10} /> {fu.error}</p>}
                        </div>
                        {fu.status === "pending" && (
                          <button onClick={() => setFiles(prev => prev.filter(f => f.localId !== fu.localId))} className="text-gray-500 hover:text-red-400">
                            <X size={16} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                )}

                <button
                  onClick={uploadEvidence}
                  disabled={!evTitle.trim() || files.length === 0 || uploading}
                  className="w-full flex items-center justify-center gap-2 bg-[#0b7e84] hover:bg-[#096a70] disabled:bg-gray-600 text-white py-3 rounded-xl font-medium transition"
                >
                  {uploading ? <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-white" /> Uploading…</> : <><Upload size={16} /> Submit Evidence</>}
                </button>
              </div>
            </div>
          )}
        </div>

        {/* ── RIGHT: participants sidebar ── */}
        <div className="w-72 bg-gray-800 border-l border-gray-700 p-5 flex flex-col gap-4 overflow-y-auto shrink-0 hidden lg:flex">
          <h3 className="text-sm font-semibold text-gray-300 uppercase tracking-wider">Case Participants</h3>

          {/* Judge */}
          <div className="bg-yellow-900/60 border border-yellow-700 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <div className="w-9 h-9 bg-yellow-700 rounded-full flex items-center justify-center shrink-0">
                <Gavel size={16} className="text-yellow-200" />
              </div>
              <div className="min-w-0">
                <p className="text-xs text-yellow-400 font-medium uppercase tracking-wide">Presiding Judge</p>
                <p className="truncate text-sm font-semibold text-yellow-100">
                  {caseData.judges?.full_name || "Unassigned"}
                </p>
                {caseData.judges?.rank && (
                  <p className="text-xs text-yellow-400 capitalize">{caseData.judges.rank} Judge</p>
                )}
              </div>
            </div>
          </div>

          {/* Learner */}
          <div className="bg-green-900/60 border border-green-700 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <ProfileAvatar
                src={caseData.learner_avatar_url}
                name={caseData.learner_name}
                className="h-10 w-10 shrink-0 border border-green-600"
                fallbackClassName="bg-green-700 font-semibold text-green-100"
              />
              <div className="min-w-0">
                <p className="text-xs text-green-400 font-medium uppercase tracking-wide">Complainant</p>
                <p className="truncate text-sm font-semibold text-green-100">{caseData.learner_name}</p>
                <p className="text-xs text-green-400">Filed refund request</p>
              </div>
            </div>
          </div>

          {/* Provider (you) */}
          <div className="bg-purple-900/60 border border-purple-700 rounded-xl p-4">
            <div className="flex items-center gap-3">
              <ProfileAvatar
                src={caseData.provider_avatar_url}
                name={caseData.provider_name}
                className="h-10 w-10 shrink-0 border border-purple-600"
                fallbackClassName="bg-purple-700 font-semibold text-purple-100"
              />
              <div className="min-w-0">
                <p className="text-xs text-purple-400 font-medium uppercase tracking-wide">Defendant (You)</p>
                <p className="truncate text-sm font-semibold text-purple-100">{caseData.provider_name}</p>
                <p className="text-xs text-purple-400 capitalize">{role}</p>
              </div>
            </div>
          </div>

          {/* Case info */}
          <div className="border-t border-gray-700 pt-4 space-y-2 text-sm">
            <h4 className="text-xs text-gray-400 uppercase tracking-wide font-medium">Case Info</h4>
            <div className="flex justify-between text-gray-300">
              <span className="text-gray-500">Opened</span>
              <span>{new Date(caseData.opened_at).toLocaleDateString()}</span>
            </div>
            <div className="flex justify-between text-gray-300">
              <span className="text-gray-500">Amount</span>
              <span className="font-semibold">${caseData.disputed_amount}</span>
            </div>
            <div className="flex justify-between text-gray-300">
              <span className="text-gray-500">Status</span>
              <span className="capitalize">{caseData.status.replace(/_/g, " ")}</span>
            </div>
          </div>

          {/* Access status */}
          <div className="border-t border-gray-700 pt-4">
            {judgeAccessActive ? (
              <div className="rounded-xl p-3 text-xs space-y-1 bg-blue-900/60 border border-blue-700">
                <p className="font-semibold text-blue-300 flex items-center gap-1">
                  <Gavel size={12} /> Judge-Granted Access Active
                </p>
                <p className="text-blue-200">
                  You have temporary portal access to gather evidence. Closes in {fmtCountdown(judgeAccessSeconds)}.
                </p>
                {judgeAccessReason && (
                  <p className="text-blue-400 italic">"{judgeAccessReason}"</p>
                )}
              </div>
            ) : mercyActive ? (
              <div className="rounded-xl p-3 text-xs space-y-1 bg-amber-900/60 border border-amber-700">
                <p className="font-semibold text-amber-300">⏱ Mercy Window Active</p>
                <p className="text-amber-200">
                  Temporary access for your upcoming session. Closes in {fmtCountdown(mercySecondsLeft)}.
                </p>
              </div>
            ) : (
              <div className="rounded-xl p-3 text-xs space-y-1 bg-gray-700/50 border border-gray-600">
                <p className="font-semibold text-gray-400">🔒 Portal Restricted</p>
                <p className="text-gray-500">
                  Your portal is locked while this case is open. You'll receive an email 30 minutes before
                  each scheduled session, or if the judge grants you evidence-gathering access.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

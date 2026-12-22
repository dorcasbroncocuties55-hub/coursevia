import { useEffect, useRef, useState } from "react";
import { Gavel, MessageSquare, Send, ShieldCheck, UserRound } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";

type CourtRole = "learner" | "provider" | "judge";

interface CourtMessage {
  id: string;
  case_id: string;
  sender_id: string;
  sender_type: CourtRole | "system";
  message_type: string;
  content: string;
  is_internal: boolean;
  created_at: string;
}

interface CourtRoomDiscussionProps {
  caseId: string;
  userId: string;
  judgeId?: string;
  userRole: CourtRole;
}

export default function CourtRoomDiscussion({
  caseId,
  userId,
  judgeId,
  userRole,
}: CourtRoomDiscussionProps) {
  const [messages, setMessages] = useState<CourtMessage[]>([]);
  const [messageText, setMessageText] = useState("");
  const [privateNote, setPrivateNote] = useState(false);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const endOfMessagesRef = useRef<HTMLDivElement>(null);
  const senderId = userRole === "judge" ? judgeId : userId;

  useEffect(() => {
    let active = true;

    const loadMessages = async () => {
      setLoading(true);
      let query = supabase
        .from("case_messages")
        .select("*")
        .eq("case_id", caseId)
        .order("created_at", { ascending: true });

      if (userRole !== "judge") {
        query = query.eq("is_internal", false);
      }

      const { data, error } = await query;
      if (!active) return;
      if (error) {
        console.error("Failed to load court messages:", error);
        toast.error("Could not load the case discussion.");
      } else {
        setMessages((data || []) as CourtMessage[]);
      }
      setLoading(false);
    };

    void loadMessages();
    const channel = supabase
      .channel(`court-room-messages-${caseId}-${userRole}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "case_messages",
          filter: `case_id=eq.${caseId}`,
        },
        (payload) => {
          const message = payload.new as CourtMessage;
          if (userRole !== "judge" && message.is_internal) return;
          setMessages((current) =>
            current.some((item) => item.id === message.id) ? current : [...current, message],
          );
        },
      )
      .subscribe();

    return () => {
      active = false;
      void supabase.removeChannel(channel);
    };
  }, [caseId, userRole]);

  useEffect(() => {
    endOfMessagesRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const sendMessage = async () => {
    const content = messageText.trim();
    if (!content || !senderId || sending) return;

    setSending(true);
    const isInternal = userRole === "judge" && privateNote;
    const { data, error } = await supabase
      .from("case_messages")
      .insert({
        case_id: caseId,
        sender_id: senderId,
        sender_type: userRole,
        message_type: "text",
        content,
        is_internal: isInternal,
        visible_to: isInternal ? ["judge"] : ["learner", "provider", "judge"],
      })
      .select()
      .single();

    if (error) {
      console.error("Failed to send court message:", error);
      toast.error("Your message was not sent. Please try again.");
    } else {
      setMessages((current) =>
        current.some((item) => item.id === data.id) ? current : [...current, data as CourtMessage],
      );
      setMessageText("");
      setPrivateNote(false);
    }
    setSending(false);
  };

  const senderLabel = (message: CourtMessage) => {
    if (message.sender_type === "system") return "Coursevia";
    if (message.sender_type === "judge") return "Presiding judge";
    if (message.sender_id === userId) return "You";
    return message.sender_type === "learner" ? "Learner" : "Provider";
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-start justify-between gap-3 border-b border-slate-100 px-4 py-4 sm:gap-4 sm:px-6">
        <div>
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <MessageSquare className="h-4 w-4 text-teal-700" />
            Case discussion
          </h2>
          <p className="mt-1 text-sm text-slate-500">
            Updates here are recorded on the case timeline.
          </p>
        </div>
        <span className="hidden items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-medium text-emerald-700 sm:inline-flex">
          <ShieldCheck className="h-3.5 w-3.5" />
          Case-only conversation
        </span>
      </div>

      <div className="max-h-[min(58vh,620px)] min-h-64 space-y-4 overflow-y-auto bg-slate-50/70 px-3 py-4 sm:px-6 sm:py-5">
        {loading ? (
          <p className="py-12 text-center text-sm text-slate-500">Loading case discussion…</p>
        ) : messages.length === 0 ? (
          <div className="mx-auto max-w-sm py-12 text-center">
            <MessageSquare className="mx-auto h-8 w-8 text-slate-300" />
            <p className="mt-3 font-medium text-slate-700">No messages yet</p>
            <p className="mt-1 text-sm text-slate-500">
              Share a clear update or ask a question related to this case.
            </p>
          </div>
        ) : (
          messages.map((message) => {
            const ownMessage = message.sender_id === senderId;
            const systemMessage = message.sender_type === "system";
            return (
              <article
                key={message.id}
                className={`flex ${systemMessage ? "justify-center" : ownMessage ? "justify-end" : "justify-start"}`}
              >
                <div
                  className={`max-w-[min(94%,620px)] rounded-2xl px-3 py-3 sm:max-w-[min(90%,620px)] sm:px-4 ${
                    systemMessage
                      ? "border border-sky-100 bg-sky-50 text-center text-sky-800"
                      : message.is_internal
                        ? "border border-amber-200 bg-amber-50 text-amber-950"
                        : ownMessage
                          ? "bg-teal-700 text-white"
                          : "border border-slate-200 bg-white text-slate-800"
                  }`}
                >
                  <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs opacity-80">
                    {message.sender_type === "judge" ? (
                      <Gavel className="h-3.5 w-3.5" />
                    ) : (
                      <UserRound className="h-3.5 w-3.5" />
                    )}
                    <span className="font-semibold">{senderLabel(message)}</span>
                    {message.is_internal && <span>· Private judge note</span>}
                    <time className="ml-auto whitespace-nowrap text-right" dateTime={message.created_at}>
                      {new Date(message.created_at).toLocaleString()}
                    </time>
                  </div>
                  <p className="whitespace-pre-wrap break-words text-sm leading-6">{message.content}</p>
                </div>
              </article>
            );
          })
        )}
        <div ref={endOfMessagesRef} />
      </div>

      <div className="border-t border-slate-100 p-4 sm:p-5">
        {userRole === "judge" && (
          <label className="mb-3 inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600">
            <input
              checked={privateNote}
              onChange={(event) => setPrivateNote(event.target.checked)}
              className="h-4 w-4 rounded border-slate-300 text-teal-700 focus:ring-teal-600"
              type="checkbox"
            />
            Keep this note private to the judge
          </label>
        )}
        {privateNote && userRole === "judge" && (
          <p className="mb-3 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Private notes are not visible to the learner or provider.
          </p>
        )}
        <div className="flex items-end gap-2 sm:gap-3">
          <textarea
            value={messageText}
            onChange={(event) => setMessageText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && !event.shiftKey) {
                event.preventDefault();
                void sendMessage();
              }
            }}
            placeholder={privateNote ? "Write a private case note…" : "Write a case update…"}
            rows={2}
            className="min-h-12 min-w-0 flex-1 resize-y rounded-xl border border-slate-200 bg-white px-3 py-3 text-sm text-slate-900 outline-none transition placeholder:text-slate-400 focus:border-teal-600 focus:ring-2 focus:ring-teal-100 sm:px-4"
          />
          <button
            type="button"
            onClick={() => void sendMessage()}
            disabled={!messageText.trim() || !senderId || sending}
            aria-label={sending ? "Sending message" : "Send message"}
            className="inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-teal-700 px-3 text-sm font-semibold text-white transition hover:bg-teal-800 disabled:cursor-not-allowed disabled:opacity-50 sm:px-4"
          >
            <Send className="h-4 w-4" />
            <span className="hidden sm:inline">{sending ? "Sending…" : "Send"}</span>
          </button>
        </div>
        {!senderId && (
          <p className="mt-2 text-xs text-rose-600">Your case account could not be verified.</p>
        )}
        <p className="mt-2 text-xs text-slate-500">Press Enter to send · Shift + Enter for a new line</p>
      </div>
    </section>
  );
}

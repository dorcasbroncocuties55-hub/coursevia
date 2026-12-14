import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { LoaderCircle, Search, Send, ShieldCheck } from "lucide-react";
import { toast } from "sonner";
import { useAuth } from "@/contexts/AuthContext";
import { supabase } from "@/integrations/supabase/client";
import { sendMessage, useConversations, useMessages, type Conversation } from "@/lib/portalEngine";
import { redactContactDetails } from "@/lib/api/messageSafety";

type Person = NonNullable<Conversation["other_user"]>;

const S = {
  accent: "#4F46E5",
  accentLight: "#EEF2FF",
  bg: "#F8FAFC",
  card: "#FFFFFF",
  border: "#E2E8F0",
  dim: "#64748B",
  full: "#0F172A",
};

function getConversationId(userId: string, otherUserId: string) {
  return [userId, otherUserId].sort().join("_");
}

function getInitials(name: string | null | undefined) {
  return name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("en", { hour: "numeric", minute: "2-digit" }).format(new Date(value));
}

export default function CreatorMessages() {
  const { user } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const requestedUserId = searchParams.get("user");
  const {
    data: conversations,
    loading: loadingConversations,
    error: conversationsError,
    refetch: refetchConversations,
  } = useConversations(user?.id);
  const [selectedUserId, setSelectedUserId] = useState<string | null>(requestedUserId);
  const [directPerson, setDirectPerson] = useState<Person | null>(null);
  const [directProfileLoading, setDirectProfileLoading] = useState(false);
  const [directProfileError, setDirectProfileError] = useState("");
  const [searchQuery, setSearchQuery] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [sending, setSending] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (requestedUserId) {
      setSelectedUserId(requestedUserId);
    } else if (!selectedUserId && conversations?.length) {
      setSelectedUserId(conversations[0].other_user?.user_id || null);
    }
  }, [requestedUserId, conversations, selectedUserId]);

  const activeConversation = useMemo(
    () => conversations?.find((conversation) =>
      conversation.other_user?.user_id === selectedUserId
    ) || null,
    [conversations, selectedUserId],
  );
  const selectedPerson = activeConversation?.other_user || directPerson;
  const conversationId = user?.id && selectedUserId
    ? activeConversation?.id || getConversationId(user.id, selectedUserId)
    : undefined;
  const {
    data: messages,
    loading: loadingMessages,
    error: messagesError,
    refetch: refetchMessages,
  } = useMessages(conversationId);

  useEffect(() => {
    if (!requestedUserId || !user?.id || requestedUserId === user.id) {
      setDirectPerson(null);
      setDirectProfileError("");
      return;
    }
    if (activeConversation?.other_user) {
      setDirectPerson(null);
      setDirectProfileError("");
      return;
    }

    let active = true;
    setDirectProfileLoading(true);
    setDirectProfileError("");
    supabase
      .from("profiles")
      .select("user_id, full_name, avatar_url, email, role")
      .eq("user_id", requestedUserId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setDirectProfileError(error.message);
          return;
        }
        if (!data) {
          setDirectProfileError("This profile could not be found.");
          return;
        }
        setDirectPerson(data);
      })
      .finally(() => {
        if (active) setDirectProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestedUserId, user?.id, activeConversation?.other_user]);

  useEffect(() => {
    if (!messages?.length || !user?.id || !selectedUserId) return;
    supabase
      .from("messages")
      .update({ is_read: true })
      .eq("sender_id", selectedUserId)
      .eq("receiver_id", user.id)
      .eq("is_read", false)
      .then(({ error }) => {
        if (error) console.error("Could not mark creator messages as read", error);
        else refetchConversations();
      });
  }, [messages, selectedUserId, user?.id, refetchConversations]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (!conversationId) return;
    const channel = supabase
      .channel(`creator-messages:${conversationId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "messages", filter: `conversation_id=eq.${conversationId}` },
        () => {
          refetchMessages();
          refetchConversations();
        },
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [conversationId, refetchMessages, refetchConversations]);

  const handleSendMessage = async () => {
    if (!user?.id || !selectedUserId || !newMessage.trim() || sending) return;
    setSending(true);
    try {
      await sendMessage(user.id, selectedUserId, newMessage);
      setNewMessage("");
      refetchMessages();
      refetchConversations();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Your message could not be sent.";
      toast.error(message);
    } finally {
      setSending(false);
    }
  };

  const selectConversation = (conversation: Conversation) => {
    const otherUserId = conversation.other_user?.user_id;
    if (!otherUserId) return;
    setSelectedUserId(otherUserId);
    setDirectPerson(null);
    if (requestedUserId) setSearchParams({});
  };

  const filteredConversations = (conversations || []).filter((conversation) =>
    conversation.other_user?.full_name?.toLowerCase().includes(searchQuery.toLowerCase()) ||
    redactContactDetails(conversation.last_message || "").toLowerCase().includes(searchQuery.toLowerCase())
  );
  const roleLabel = selectedPerson?.role === "creator"
    ? "Course creator"
    : selectedPerson?.role === "therapist"
      ? "Therapist"
      : selectedPerson?.role === "coach"
        ? "Coach"
        : "Coursevia member";

  return (
    <div style={{ fontFamily: "Inter,sans-serif", color: S.full }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 28, fontWeight: 700, margin: "0 0 8px" }}>Messages</h1>
        <p style={{ fontSize: 15, color: S.dim, margin: 0 }}>Communicate with your students and learning community.</p>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "minmax(260px, 350px) minmax(0, 1fr)", gap: 20, height: "calc(100vh - 220px)", minHeight: 420 }}>
        <aside style={{ background: S.card, borderRadius: 12, border: `1px solid ${S.border}`, display: "flex", flexDirection: "column", overflow: "hidden" }}>
          <label style={{ position: "relative", padding: 16, borderBottom: `1px solid ${S.border}` }}>
            <Search size={18} style={{ position: "absolute", left: 28, top: "50%", transform: "translateY(-50%)", color: S.dim }} />
            <input
              type="search"
              placeholder="Search conversations..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              style={{ boxSizing: "border-box", width: "100%", padding: "10px 12px 10px 40px", border: `1px solid ${S.border}`, borderRadius: 8, fontSize: 14, fontFamily: "inherit", outline: "none" }}
            />
          </label>

          <div style={{ flex: 1, overflowY: "auto" }}>
            {conversationsError ? (
              <div role="alert" style={{ padding: 24, color: S.dim, textAlign: "center" }}>
                <p>Couldn’t load your conversations.</p>
                <button type="button" onClick={refetchConversations}>Try again</button>
              </div>
            ) : loadingConversations ? (
              <div role="status" style={{ padding: 40, display: "grid", placeItems: "center", color: S.dim }}>
                <LoaderCircle size={20} className="animate-spin" />
              </div>
            ) : filteredConversations.map((conversation) => {
              const isSelected = selectedUserId === conversation.other_user?.user_id;
              return (
                <button
                  key={conversation.id}
                  type="button"
                  onClick={() => selectConversation(conversation)}
                  style={{ boxSizing: "border-box", display: "flex", width: "100%", alignItems: "center", gap: 12, padding: 16, border: 0, borderBottom: `1px solid ${S.border}`, cursor: "pointer", textAlign: "left", background: isSelected ? S.accentLight : S.card }}
                >
                  <span style={{ width: 44, height: 44, flex: "0 0 44px", display: "grid", placeItems: "center", overflow: "hidden", borderRadius: "50%", background: S.accentLight, color: S.accent, fontWeight: 700 }}>
                    {conversation.other_user?.avatar_url
                      ? <img src={conversation.other_user.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : getInitials(conversation.other_user?.full_name)}
                  </span>
                  <span style={{ minWidth: 0, flex: 1 }}>
                    <span style={{ display: "flex", justifyContent: "space-between", gap: 8, marginBottom: 4 }}>
                      <strong style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontSize: 14 }}>
                        {conversation.other_user?.full_name || "Coursevia member"}
                      </strong>
                      {Boolean(conversation.unread_count) && (
                        <span style={{ minWidth: 20, height: 20, borderRadius: 10, display: "grid", placeItems: "center", padding: "0 5px", background: S.accent, color: "#fff", fontSize: 11 }}>
                          {conversation.unread_count}
                        </span>
                      )}
                    </span>
                    <span style={{ display: "block", overflow: "hidden", color: S.dim, fontSize: 12, textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {redactContactDetails(conversation.last_message || "Start a conversation")}
                    </span>
                  </span>
                </button>
              );
            })}
            {!loadingConversations && !conversationsError && filteredConversations.length === 0 && (
              <div style={{ padding: "60px 20px", textAlign: "center", color: S.dim, fontSize: 14 }}>
                {searchQuery ? "No conversations found." : "Your conversations with learners will appear here."}
              </div>
            )}
          </div>
        </aside>

        <section style={{ minWidth: 0, background: S.card, borderRadius: 12, border: `1px solid ${S.border}`, display: "flex", flexDirection: "column", overflow: "hidden" }} aria-label="Conversation">
          {selectedPerson ? (
            <>
              <header style={{ minHeight: 72, boxSizing: "border-box", padding: "14px 20px", borderBottom: `1px solid ${S.border}`, display: "flex", alignItems: "center", gap: 12 }}>
                <span style={{ width: 42, height: 42, flex: "0 0 42px", display: "grid", placeItems: "center", overflow: "hidden", borderRadius: "50%", background: S.accentLight, color: S.accent, fontWeight: 700 }}>
                  {selectedPerson.avatar_url
                    ? <img src={selectedPerson.avatar_url} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                    : getInitials(selectedPerson.full_name)}
                </span>
                <span style={{ display: "flex", flexDirection: "column", gap: 3 }}>
                  <strong>{selectedPerson.full_name || "Coursevia member"}</strong>
                  <span style={{ color: S.dim, fontSize: 12 }}>{roleLabel}</span>
                </span>
                <span style={{ marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6, color: S.dim, fontSize: 11 }}>
                  <ShieldCheck size={15} /> Coursevia messages
                </span>
              </header>

              <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: 20, display: "flex", flexDirection: "column", gap: 12 }}>
                {directProfileError ? (
                  <p role="alert" style={{ color: "#b4232a" }}>{directProfileError}</p>
                ) : directProfileLoading || loadingMessages ? (
                  <div role="status" style={{ margin: "auto", color: S.dim }}><LoaderCircle size={22} className="animate-spin" /></div>
                ) : messagesError ? (
                  <div role="alert" style={{ margin: "auto", color: "#b4232a", textAlign: "center" }}>
                    <p>Couldn’t load messages: {messagesError}</p>
                    <button type="button" onClick={refetchMessages}>Retry</button>
                  </div>
                ) : messages?.length ? messages.map((message) => {
                  const isMine = message.sender_id === user?.id;
                  return (
                    <div key={message.id} style={{ display: "flex", justifyContent: isMine ? "flex-end" : "flex-start" }}>
                      <div style={{ maxWidth: "75%", padding: "10px 14px", borderRadius: 12, background: isMine ? S.accent : S.bg, color: isMine ? "#fff" : S.full }}>
                        <div style={{ fontSize: 14, lineHeight: 1.5, overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}>
                          {redactContactDetails(message.content)}
                        </div>
                        <div style={{ marginTop: 4, fontSize: 11, opacity: 0.72, textAlign: "right" }}>
                          {formatTime(message.created_at)}
                        </div>
                      </div>
                    </div>
                  );
                }) : (
                  <div style={{ margin: "auto", color: S.dim, textAlign: "center", fontSize: 14 }}>
                    No messages yet. Send a message to start the conversation.
                  </div>
                )}
                <div ref={messagesEndRef} />
              </div>

              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  void handleSendMessage();
                }}
                style={{ display: "flex", gap: 10, padding: 16, borderTop: `1px solid ${S.border}` }}
              >
                <input
                  type="text"
                  maxLength={4000}
                  placeholder="Type a message..."
                  value={newMessage}
                  onChange={(event) => setNewMessage(event.target.value)}
                  aria-label="Write a message"
                  style={{ minWidth: 0, flex: 1, padding: "12px 14px", border: `1px solid ${S.border}`, borderRadius: 9, fontSize: 14, fontFamily: "inherit" }}
                />
                <button
                  type="submit"
                  disabled={!newMessage.trim() || sending}
                  aria-label="Send message"
                  style={{ width: 44, height: 44, flex: "0 0 44px", display: "grid", placeItems: "center", border: 0, borderRadius: 9, background: S.accent, color: "#fff", cursor: "pointer", opacity: !newMessage.trim() || sending ? 0.5 : 1 }}
                >
                  {sending ? <LoaderCircle size={18} className="animate-spin" /> : <Send size={17} />}
                </button>
              </form>
            </>
          ) : (
            <div style={{ margin: "auto", padding: 24, color: directProfileError ? "#b4232a" : S.dim, textAlign: "center" }}>
              {directProfileLoading
                ? <LoaderCircle size={22} className="animate-spin" />
                : directProfileError || "Select a conversation to view messages."}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

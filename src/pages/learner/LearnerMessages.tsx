import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  CheckCheck,
  Filter,
  LoaderCircle,
  MessageCircle,
  Search,
  Send,
  ShieldCheck,
  Smile,
} from "lucide-react";
import { toast } from "sonner";
import DashboardLayout from "@/components/layouts/DashboardLayout";
import CustomOfferCard, { type CustomOffer } from "@/components/messages/CustomOfferCard";
import { useAuth } from "@/contexts/AuthContext";
import { sendMessage, useConversations, useMessages, type Conversation } from "@/lib/portalEngine";
import { supabase } from "@/integrations/supabase/client";
import {
  getContactDetailTypes,
  getContactDetailWarning,
  redactContactDetails,
} from "@/lib/api/messageSafety";
import "./LearnerMessages.css";

type Person = NonNullable<Conversation["other_user"]>;

function getConversationId(userId: string, otherUserId: string) {
  return [userId, otherUserId].sort().join("_");
}

function getInitials(name: string | null | undefined) {
  return name?.trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join("") || "?";
}

function getRelativeTime(value: string) {
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (elapsedMinutes < 1) return "now";
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;
  const elapsedDays = Math.floor(elapsedHours / 24);
  return elapsedDays === 1 ? "Yesterday" : `${elapsedDays}d ago`;
}

function getMessageTime(value: string) {
  return new Intl.DateTimeFormat("en", {
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(value));
}

function getMessageDate(value: string) {
  const date = new Date(value);
  const today = new Date();
  const yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return "Today";
  if (date.toDateString() === yesterday.toDateString()) return "Yesterday";
  return new Intl.DateTimeFormat("en", {
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(date);
}

function Avatar({
  person,
  size = "normal",
}: {
  person: Person | null;
  size?: "normal" | "large";
}) {
  return person?.avatar_url ? (
    <img
      className={`learner-messages__avatar learner-messages__avatar--${size}`}
      src={person.avatar_url}
      alt=""
    />
  ) : (
    <span className={`learner-messages__avatar learner-messages__avatar--${size} learner-messages__avatar--fallback`}>
      {getInitials(person?.full_name)}
    </span>
  );
}

export default function LearnerMessages() {
  const { user, profile } = useAuth();
  const [searchParams, setSearchParams] = useSearchParams();
  const { data: conversations, loading: loadingConversations, error: conversationsError, refetch: refetchConversations } =
    useConversations(user?.id);
  const requestedUserId = searchParams.get("user");
  const [activeUserId, setActiveUserId] = useState<string | null>(requestedUserId);
  const [directMessagePerson, setDirectMessagePerson] = useState<Person | null>(null);
  const [directProfileLoading, setDirectProfileLoading] = useState(false);
  const [directProfileError, setDirectProfileError] = useState("");
  const [search, setSearch] = useState("");
  const [showSearch, setShowSearch] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");
  const [offers, setOffers] = useState<Record<string, CustomOffer>>({});
  const [offersLoading, setOffersLoading] = useState(false);
  const [offersError, setOffersError] = useState("");
  const [mobileChatOpen, setMobileChatOpen] = useState(Boolean(requestedUserId));
  const bottomRef = useRef<HTMLDivElement>(null);
  const composerRef = useRef<HTMLTextAreaElement>(null);
  const offerLoadId = useRef(0);

  useEffect(() => {
    if (requestedUserId) {
      setActiveUserId(requestedUserId);
      setMobileChatOpen(true);
      return;
    }

    if (!activeUserId && conversations?.length) {
      setActiveUserId(conversations[0].other_user?.user_id || null);
    }
  }, [requestedUserId, conversations, activeUserId]);

  const activeConversation = useMemo(
    () => conversations?.find((conversation) =>
      conversation.other_user?.user_id === activeUserId
    ) || null,
    [conversations, activeUserId],
  );
  const activePerson = activeConversation?.other_user || directMessagePerson;
  const conversationId = user?.id && activeUserId
    ? activeConversation?.id || getConversationId(user.id, activeUserId)
    : undefined;
  const {
    data: messages,
    loading: loadingMessages,
    error: messagesError,
    refetch: refetchMessages,
  } = useMessages(conversationId);

  const loadOffers = useCallback(async () => {
    const requestId = ++offerLoadId.current;
    const offerIds = Array.from(new Set(
      (messages || [])
        .map((message) => (message as typeof message & { offer_id?: string | null }).offer_id)
        .filter((offerId): offerId is string => Boolean(offerId)),
    ));

    if (!offerIds.length) {
      setOffers({});
      setOffersError("");
      setOffersLoading(false);
      return;
    }

    setOffersLoading(true);
    setOffersError("");
    try {
      const [{ data: messageOffers, error: messageOffersError }, { data: customOffers, error: customOffersError }] = await Promise.all([
        supabase
          .from("message_offers")
          .select("*")
          .in("id", offerIds),
        supabase
          .from("custom_offers")
          .select("*")
          .in("id", offerIds),
      ]);
      if (messageOffersError) throw messageOffersError;
      if (customOffersError) throw customOffersError;
      if (requestId !== offerLoadId.current) return;

      const mapped: Record<string, CustomOffer> = {};
      (customOffers || []).forEach((offer) => {
        mapped[offer.id] = { ...offer, offerTable: "custom_offers" } as CustomOffer;
      });
      (messageOffers || []).forEach((offer) => {
        mapped[offer.id] = { ...offer, offerTable: "message_offers" } as CustomOffer;
      });
      setOffers(mapped);
    } catch (error) {
      if (requestId !== offerLoadId.current) return;
      console.error("Could not load custom offers in learner messages:", error);
      setOffersError(error instanceof Error ? error.message : "Could not load offer details.");
    } finally {
      if (requestId === offerLoadId.current) setOffersLoading(false);
    }
  }, [messages]);

  useEffect(() => {
    void loadOffers();
  }, [loadOffers]);

  useEffect(() => {
    if (!requestedUserId || !user?.id || requestedUserId === user.id) {
      setDirectMessagePerson(null);
      setDirectProfileError("");
      return;
    }

    if (activeConversation?.other_user) {
      setDirectMessagePerson(null);
      setDirectProfileError("");
      return;
    }

    let active = true;
    setDirectProfileLoading(true);
    setDirectProfileError("");
    supabase
      .from("profiles")
      .select("user_id,full_name,avatar_url,email")
      .eq("user_id", requestedUserId)
      .maybeSingle()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          setDirectProfileError(error.message);
          return;
        }
        if (!data) {
          setDirectProfileError("This user’s profile could not be found.");
          return;
        }
        setDirectMessagePerson(data);
      })
      .finally(() => {
        if (active) setDirectProfileLoading(false);
      });

    return () => {
      active = false;
    };
  }, [requestedUserId, user?.id, activeConversation?.other_user]);

  useEffect(() => {
    if (!messages?.length || !user?.id || !activeUserId) return;
    supabase
      .from("messages")
      .update({ is_read: true })
      .eq("sender_id", activeUserId)
      .eq("receiver_id", user.id)
      .eq("is_read", false)
      .then(({ error }) => {
        if (error) console.error("Could not mark messages as read", error);
        else refetchConversations();
      });
  }, [messages, activeUserId, user?.id, refetchConversations]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, activeUserId]);

  useEffect(() => {
    if (!conversationId) return;
    const channel = supabase
      .channel(`learner-messages:${conversationId}`)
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

  const filteredConversations = useMemo(() => {
    const query = search.trim().toLowerCase();
    if (!query) return conversations || [];
    return (conversations || []).filter((conversation) =>
      conversation.other_user?.full_name?.toLowerCase().includes(query) ||
      redactContactDetails(conversation.last_message || "").toLowerCase().includes(query)
    );
  }, [conversations, search]);

  const draftContactTypes = getContactDetailTypes(draft);
  const draftWarning = getContactDetailWarning(draftContactTypes);
  const canSend = Boolean(draft.trim() && activeUserId && !draftWarning && !sending);

  const selectConversation = (conversation: Conversation) => {
    const otherId = conversation.other_user?.user_id;
    if (!otherId) return;
    setActiveUserId(otherId);
    setDirectMessagePerson(null);
    setMobileChatOpen(true);
    setSendError("");
    if (requestedUserId) setSearchParams({});
  };

  const sendCurrentMessage = async () => {
    if (!user?.id || !activeUserId || !draft.trim() || sending) return;
    if (draftWarning) {
      setSendError(draftWarning);
      return;
    }
    if (draft.trim().length > 4000) {
      setSendError("Messages must be 4,000 characters or fewer.");
      return;
    }

    setSending(true);
    setSendError("");
    try {
      await sendMessage(user.id, activeUserId, draft.trim());

      setDraft("");
      refetchMessages();
      refetchConversations();
    } catch (error) {
      const message = error instanceof Error ? error.message : "Your message could not be sent.";
      setSendError(message);
      toast.error(message);
    } finally {
      setSending(false);
    }
  };

  const insertEmoji = () => {
    const input = composerRef.current;
    if (!input) {
      setDraft((value) => `${value}🙂`);
      return;
    }
    const start = input.selectionStart;
    const end = input.selectionEnd;
    const next = `${draft.slice(0, start)}🙂${draft.slice(end)}`;
    setDraft(next);
    requestAnimationFrame(() => {
      input.focus();
      input.setSelectionRange(start + 2, start + 2);
    });
  };

  const headingName = profile?.full_name?.trim().split(/\s+/)[0] || "";

  return (
    <DashboardLayout role="learner">
      <main className="learner-messages">
        <div className="learner-messages__content">
          <header className="learner-messages__page-heading">
            <h1>Messages</h1>
            <p>Instant chat access with your mentors, coaches, and learning support advisors.</p>
            {headingName && <span className="learner-messages__greeting">Your conversations, {headingName}</span>}
          </header>

          <section className={`learner-messages__panel${mobileChatOpen ? " learner-messages__panel--chat-open" : ""}`}>
            <aside className="learner-messages__inbox">
              <div className="learner-messages__inbox-heading">
                {showSearch ? (
                  <label className="learner-messages__search">
                    <Search size={16} />
                    <input
                      autoFocus
                      value={search}
                      onChange={(event) => setSearch(event.target.value)}
                      placeholder="Search conversations"
                    />
                  </label>
                ) : (
                  <h2>Inbox</h2>
                )}
                <button
                  type="button"
                  aria-label={showSearch ? "Close search" : "Search conversations"}
                  onClick={() => {
                    setShowSearch((value) => !value);
                    setSearch("");
                  }}
                >
                  {showSearch ? <XIcon /> : <Filter size={17} />}
                </button>
              </div>

              {conversationsError ? (
                <div className="learner-messages__inbox-error" role="alert">
                  <p>Couldn’t load your conversations.</p>
                  <button type="button" onClick={refetchConversations}>Try again</button>
                </div>
              ) : loadingConversations ? (
                <div className="learner-messages__inbox-loading" role="status">
                  <LoaderCircle size={20} className="animate-spin" />
                </div>
              ) : filteredConversations.length ? (
                <div className="learner-messages__conversation-list">
                  {filteredConversations.map((conversation) => {
                    const isActive = conversation.other_user?.user_id === activeUserId;
                    const unread = conversation.unread_count || 0;
                    return (
                      <button
                        key={conversation.id}
                        type="button"
                        className={`learner-messages__conversation${isActive ? " learner-messages__conversation--active" : ""}`}
                        onClick={() => selectConversation(conversation)}
                      >
                        <Avatar person={conversation.other_user} />
                        <span className="learner-messages__conversation-copy">
                          <span className="learner-messages__conversation-top">
                            <strong>{conversation.other_user?.full_name || "Coursevia member"}</strong>
                            <time>{getRelativeTime(conversation.updated_at)}</time>
                          </span>
                          <span className="learner-messages__conversation-bottom">
                            <span>{redactContactDetails(conversation.last_message || "Start a conversation")}</span>
                            {unread > 0 && <span className="learner-messages__unread">{unread}</span>}
                          </span>
                        </span>
                      </button>
                    );
                  })}
                </div>
              ) : (
                <div className="learner-messages__inbox-empty">
                  <MessageCircle size={22} />
                  <p>{search ? "No conversations match your search." : "Your conversations will appear here."}</p>
                  {!search && <Link to="/coaches">Browse coaches</Link>}
                </div>
              )}
            </aside>

            <section className="learner-messages__chat" aria-label="Conversation">
              {activePerson ? (
                <>
                  <header className="learner-messages__chat-heading">
                    <button
                      type="button"
                      className="learner-messages__back"
                      aria-label="Back to inbox"
                      onClick={() => setMobileChatOpen(false)}
                    >
                      <ArrowLeft size={19} />
                    </button>
                    <Avatar person={activePerson} size="large" />
                    <span className="learner-messages__chat-person">
                      <strong>{activePerson.full_name || "Coursevia member"}</strong>
                      <span>Coursevia member</span>
                    </span>
                    <span className="learner-messages__secure"><ShieldCheck size={15} /> Coursevia messages</span>
                  </header>

                  <div className="learner-messages__thread" aria-live="polite">
                    {directProfileLoading || loadingMessages ? (
                      <div className="learner-messages__thread-state" role="status">
                        <LoaderCircle size={22} className="animate-spin" />
                        <span>Loading messages…</span>
                      </div>
                    ) : directProfileError ? (
                      <div className="learner-messages__thread-state" role="alert">{directProfileError}</div>
                    ) : messagesError ? (
                      <div className="learner-messages__thread-state learner-messages__thread-state--error" role="alert">
                        Couldn’t load this conversation: {messagesError}
                        <button type="button" onClick={refetchMessages}>Retry</button>
                      </div>
                    ) : messages?.length ? (
                      messages.map((message, index) => {
                        const mine = message.sender_id === user?.id;
                        const previous = messages[index - 1];
                        const showDate = !previous ||
                          new Date(previous.created_at).toDateString() !== new Date(message.created_at).toDateString();
                        const displayedContent = redactContactDetails(message.content);
                        const offerMessage = message as typeof message & {
                          message_type?: string | null;
                          offer_id?: string | null;
                        };
                        const isCustomOffer = offerMessage.message_type === "custom_offer" && Boolean(offerMessage.offer_id);
                        return (
                          <div key={message.id}>
                            {showDate && (
                              <div className="learner-messages__date-divider">
                                <span>{getMessageDate(message.created_at)}</span>
                              </div>
                            )}
                            <article className={`learner-messages__message-row${mine ? " learner-messages__message-row--mine" : ""}${isCustomOffer ? " learner-messages__message-row--offer" : ""}`}>
                              {!mine && <Avatar person={activePerson} size="large" />}
                              {isCustomOffer && offerMessage.offer_id ? (
                                <div className="learner-messages__offer-message">
                                  <CustomOfferCard
                                    offer={offers[offerMessage.offer_id]}
                                    currentUserId={user?.id || ""}
                                    offerTable={offers[offerMessage.offer_id]?.offerTable}
                                    loading={offersLoading}
                                    error={offersError}
                                    onAction={() => {
                                      void loadOffers();
                                      refetchMessages();
                                    }}
                                  />
                                  <span className="learner-messages__offer-time">
                                    {getMessageTime(message.created_at)}
                                    {mine && (message.is_read ? <CheckCheck size={13} /> : <Check size={13} />)}
                                  </span>
                                </div>
                              ) : (
                                <div className={`learner-messages__bubble${mine ? " learner-messages__bubble--mine" : ""}`}>
                                  <p>{displayedContent}</p>
                                  <span>
                                    {getMessageTime(message.created_at)}
                                    {mine && (message.is_read ? <CheckCheck size={13} /> : <Check size={13} />)}
                                  </span>
                                </div>
                              )}
                            </article>
                          </div>
                        );
                      })
                    ) : (
                      <div className="learner-messages__thread-empty">
                        <Avatar person={activePerson} size="large" />
                        <strong>Start a conversation with {activePerson.full_name || "your coach"}</strong>
                        <span>Keep your messages here on Coursevia.</span>
                      </div>
                    )}
                    <div ref={bottomRef} />
                  </div>

                  <form
                    className="learner-messages__composer"
                    onSubmit={(event) => {
                      event.preventDefault();
                      void sendCurrentMessage();
                    }}
                  >
                    {sendError && <p className="learner-messages__composer-error" role="alert">{sendError}</p>}
                    <div className="learner-messages__composer-tools">
                      <button type="button" aria-label="Insert emoji" onClick={insertEmoji}>
                        <Smile size={19} />
                      </button>
                      <span><ShieldCheck size={13} /> Contact details and links are blocked</span>
                      <span className="learner-messages__character-count">{draft.length}/4000</span>
                    </div>
                    <div className="learner-messages__composer-row">
                      <textarea
                        ref={composerRef}
                        rows={1}
                        maxLength={4000}
                        value={draft}
                        onChange={(event) => {
                          setDraft(event.target.value);
                          if (!getContactDetailWarning(getContactDetailTypes(event.target.value))) {
                            setSendError("");
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === "Enter" && !event.shiftKey) {
                            event.preventDefault();
                            void sendCurrentMessage();
                          }
                        }}
                        placeholder="Write a reply…"
                        aria-label="Write a message"
                      />
                      <button
                        type="submit"
                        aria-label="Send message"
                        disabled={!canSend}
                      >
                        {sending ? <LoaderCircle size={17} className="animate-spin" /> : <Send size={17} />}
                      </button>
                    </div>
                    {draftWarning && <p className="learner-messages__composer-warning" role="status">{draftWarning}</p>}
                  </form>
                </>
              ) : directProfileLoading ? (
                <div className="learner-messages__thread-state" role="status">
                  <LoaderCircle size={22} className="animate-spin" /> Loading conversation…
                </div>
              ) : directProfileError ? (
                <div className="learner-messages__thread-state learner-messages__thread-state--error" role="alert">
                  {directProfileError}
                </div>
              ) : (
                <div className="learner-messages__select-state">
                  <MessageCircle size={31} />
                  <strong>Select a conversation</strong>
                  <span>Choose a person from your inbox to read and send messages.</span>
                </div>
              )}
            </section>
          </section>
        </div>
      </main>
    </DashboardLayout>
  );
}

function XIcon() {
  return <span aria-hidden="true">×</span>;
}

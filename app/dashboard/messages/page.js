"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { DashboardShell, RequireRole } from "@/components/shell";
import { useAuth, api, getData, money, timeAgo, fullName } from "@/components/client";
import { useToast } from "@/components/ui";
import { Icon } from "@/components/icons";
import { EmptyState } from "@/components/listings";

function ConversationList({ conversations, activeId, onSelect }) {
  return (
    <div className="rounded-card border border-line bg-paper">
      <div className="border-b border-line px-4 py-3">
        <h2 className="font-display text-[17px] font-black text-ink">Conversations</h2>
      </div>
      {conversations.length === 0 ? (
        <p className="p-4 text-[13px] text-ink-soft">No conversations yet.</p>
      ) : (
        <ul className="max-h-[62vh] overflow-y-auto">
          {conversations.map((c) => {
            const active = c.id === activeId;
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onSelect(c.id)}
                  aria-current={active ? "true" : undefined}
                  className={`flex w-full items-start gap-3 border-b border-line/70 px-4 py-3 text-left transition last:border-0 ${
                    active ? "bg-mist" : "hover:bg-mist/60"
                  }`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-mist-2 font-display text-[13px] font-black text-ink">
                    {c.otherUser?.firstName?.[0] || "?"}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2">
                      <span className="truncate text-[13px] font-semibold text-ink">
                        {c.otherUser?.firstName || "Rent Hub member"}
                        {c.otherUser?.verified ? " · Verified" : ""}
                      </span>
                      {c.unread > 0 && (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-pink px-1.5 text-[10px] font-bold text-white">
                          {c.unread}
                        </span>
                      )}
                    </span>
                    <span className="mt-0.5 block truncate text-[12px] text-ink-soft">
                      {c.listing?.title || c.tenantPost?.bio || "Conversation"}
                    </span>
                    <span className="mt-0.5 block truncate text-[11px] text-muted">
                      {c.lastMessage?.body || "No messages yet"} · {c.updatedAt ? timeAgo(c.updatedAt) : ""}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function MessagesInner() {
  const { user } = useAuth();
  const { toast } = useToast();
  const search = useSearchParams();
  const [conversations, setConversations] = useState(null);
  const [activeId, setActiveId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [showChat, setShowChat] = useState(false);
  const bottomRef = useRef(null);
  const initialCid = search.get("c");

  const loadConversations = useCallback(async () => {
    const r = await getData("/api/conversations");
    const list = r.data?.conversations || [];
    setConversations(list);
    setActiveId((prev) => {
      if (prev && list.some((c) => c.id === prev)) return prev;
      if (initialCid && list.some((c) => c.id === initialCid)) return initialCid;
      return list[0]?.id || null;
    });
    if (initialCid) setShowChat(true);
  }, [initialCid]);

  useEffect(() => {
    loadConversations();
  }, [loadConversations]);

  useEffect(() => {
    if (!activeId) {
      setMessages([]);
      return;
    }
    let stop = false;
    async function poll() {
      const r = await getData(`/api/conversations/${activeId}/messages`);
      if (!stop) setMessages(r.data?.messages || []);
    }
    poll();
    const t = setInterval(poll, 4000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, [activeId]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [messages, showChat]);

  async function send(e) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || !activeId) return;
    setSending(true);
    const r = await api("POST", `/api/conversations/${activeId}/messages`, { body });
    setSending(false);
    if (r.status === 200 || r.status === 201) {
      setDraft("");
      const fresh = await getData(`/api/conversations/${activeId}/messages`);
      setMessages(fresh.data?.messages || []);
      loadConversations();
    } else if (r.status === 401) {
      toast("Your session expired. Sign in again.", "error");
    } else {
      toast(r.json?.error || "Message didn't send.", "error");
    }
  }

  const active = conversations?.find((c) => c.id === activeId) || null;
  const otherName = active ? fullName(active.otherUser) || active.otherUser?.firstName || "Rent Hub member" : "";

  return (
    <DashboardShell title="Messages" subtitle="Keep the conversation on Rent Hub so there's a record if something goes wrong.">
      {conversations === null ? (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className="skeleton h-72 rounded-card" />
          <div className="skeleton h-96 rounded-card" />
        </div>
      ) : conversations.length === 0 ? (
        <EmptyState
          icon="message"
          title="No conversations yet"
          body="Message an owner from a listing page and the conversation will appear here."
          action={
            <Link href="/browse" className="btn btn-primary btn-sm">
              Browse rentals
            </Link>
          }
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[320px_minmax(0,1fr)]">
          <div className={`min-w-0 ${showChat ? "hidden lg:block" : "block"}`}>
            <ConversationList
              conversations={conversations}
              activeId={activeId}
              onSelect={(id) => {
                setActiveId(id);
                setShowChat(true);
              }}
            />
          </div>

          <div className={`min-w-0 ${showChat ? "block" : "hidden"} lg:block`}>
            <div className="flex min-h-[62vh] flex-col overflow-hidden rounded-card border border-line bg-paper">
              {!active ? (
                <div className="flex flex-1 items-center justify-center p-8 text-center text-[13px] text-muted">
                  Pick a conversation to read it.
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-3 border-b border-line px-4 py-3">
                    <button
                      type="button"
                      onClick={() => setShowChat(false)}
                      aria-label="Back to conversations"
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-mist hover:text-ink lg:hidden"
                    >
                      <Icon name="chevronLeft" className="h-5 w-5" />
                    </button>
                    <span className="flex h-9 w-9 items-center justify-center rounded-full bg-mist-2 font-display text-[13px] font-black text-ink">
                      {active.otherUser?.firstName?.[0] || "?"}
                    </span>
                    <div className="min-w-0">
                      <p className="flex items-center gap-1.5 truncate text-[14px] font-semibold text-ink">
                        {otherName}
                        {active.otherUser?.verified && <span className="badge-verified">Verified</span>}
                      </p>
                      <p className="truncate text-[12px] text-muted">
                        {active.listing
                          ? `${active.listing.title} · ${money(active.listing.rentPerWeek)}/wk`
                          : active.tenantPost
                            ? `Looking for ${active.tenantPost.beds} in ${active.tenantPost.suburb}`
                            : "Rent Hub"}
                      </p>
                    </div>
                  </div>

                  <div className="flex-1 space-y-2 overflow-y-auto bg-mist/40 p-4" aria-live="polite">
                    {messages.length === 0 && (
                      <p className="mt-8 text-center text-[13px] text-muted">
                        Say hello. Phone numbers stay private until you share them.
                      </p>
                    )}
                    {messages.map((m) => {
                      const mine = m.senderId === user.id;
                      return (
                        <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
                          <div
                            className={`max-w-[78%] rounded-2xl px-3.5 py-2 text-[14px] leading-relaxed ${
                              mine
                                ? "rounded-br-md bg-ink text-white"
                                : "rounded-bl-md border border-line bg-paper text-ink"
                            }`}
                          >
                            {m.body}
                            <span className={`mt-1 block text-[10px] ${mine ? "text-white/55" : "text-muted"}`}>
                              {timeAgo(m.createdAt)}
                            </span>
                          </div>
                        </div>
                      );
                    })}
                    <div ref={bottomRef} />
                  </div>

                  <form onSubmit={send} className="flex items-end gap-2 border-t border-line p-3">
                    <label htmlFor="message-draft" className="sr-only">
                      Message
                    </label>
                    <input
                      id="message-draft"
                      className="input h-11"
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      placeholder="Write a message…"
                      autoComplete="off"
                    />
                    <button type="submit" disabled={sending || !draft.trim()} className="btn btn-accent h-11 px-5">
                      <Icon name="send" className="h-4 w-4" />
                      Send
                    </button>
                  </form>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </DashboardShell>
  );
}

export default function MessagesPage() {
  return (
    <RequireRole roles={["landlord", "tenant", "agent"]}>
      <Suspense
        fallback={
          <div className="min-h-screen bg-mist">
            <div className="mx-auto max-w-[1200px] px-5 py-10">
              <div className="skeleton h-9 w-48 rounded-lg" />
              <div className="skeleton mt-6 h-96 rounded-card" />
            </div>
          </div>
        }
      >
        <MessagesInner />
      </Suspense>
    </RequireRole>
  );
}

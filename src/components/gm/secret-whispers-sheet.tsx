"use client";

import { useState, useEffect, useCallback, useRef } from "react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ChevronLeft, Image as ImageIcon, Send, Loader2, X } from "lucide-react";
import { useWhisperRead } from "@/components/use-whisper-read";
import { createSupabaseBrowserClient } from "@/utils/supabase/client";
import {
  getCampaignPlayersForWhispers,
  getSecretWhispers,
  getWhisperRulesStatus,
  insertSecretWhisper,
  type WhisperDirectory,
  type WhisperPlayer,
  type SecretWhisperRow,
} from "@/app/campaigns/whisper-actions";
import { uploadFileToTelegram } from "@/app/actions/upload-telegram";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { format } from "date-fns";
import { it } from "date-fns/locale";
import { ReportWhisperButton, WhisperRulesDialog } from "@/components/whisper-safety-controls";
import type { CampaignSessionOption } from "@/app/campaigns/gm-actions";

type Props = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignId: string;
  currentUserId: string;
  sessions: CampaignSessionOption[];
  sessionId: string | null;
  attendance?: Readonly<Record<string, "attended" | "absent">>;
};

function proxyImageUrl(fileIdOrUrl: string): string {
  if (fileIdOrUrl.startsWith("/api/tg-image/")) return fileIdOrUrl;
  if (fileIdOrUrl.startsWith("http")) return fileIdOrUrl;
  return `/api/tg-image/${encodeURIComponent(fileIdOrUrl)}`;
}

export function SecretWhispersSheet(props: Props) {
  return <CampaignWhispersSheet key={props.campaignId} {...props} />;
}

function CampaignWhispersSheet({
  open,
  onOpenChange,
  campaignId,
  currentUserId,
  sessions,
  sessionId,
  attendance,
}: Props) {
  const [rulesOpen, setRulesOpen] = useState(false);
  const [sessionChoice, setSessionChoice] = useState<{ gmSessionId: string | null; id: string | null }>();
  const selectedSessionId = sessionChoice?.gmSessionId === sessionId ? sessionChoice.id : sessionId;
  const [directory, setDirectory] = useState<{ sessionId: string | null; data: WhisperDirectory }>();
  const [directoryError, setDirectoryError] = useState(false);
  const [directoryRevision, setDirectoryRevision] = useState(0);
  const [outsideOpen, setOutsideOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [readMessageIds, setReadMessageIds] = useState(() => new Set<string>());
  const [selectedPlayer, setSelectedPlayer] = useState<WhisperPlayer | null>(null);
  const [messages, setMessages] = useState<SecretWhisperRow[]>([]);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [messageText, setMessageText] = useState("");
  const [imageToSend, setImageToSend] = useState<string | null>(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [sending, setSending] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setDirectoryError(false);
    void getCampaignPlayersForWhispers(campaignId, selectedSessionId).then((res) => {
      if (!active) return;
      if (res.success && res.data) setDirectory({ sessionId: selectedSessionId, data: res.data });
      else setDirectoryError(true);
    }).catch(() => { if (active) setDirectoryError(true); });
    return () => { active = false; };
  }, [open, campaignId, selectedSessionId, directoryRevision]);

  useEffect(() => {
    if (!open || !selectedPlayer?.id) return;
    let active = true;
    setLoadingMessages(true);
    void getSecretWhispers(campaignId, currentUserId, selectedPlayer.id, selectedPlayer.archiveGmId).then((res) => {
      if (!active) return;
      if (res.success && res.data) {
        const history = res.data;
        const fetched = new Set(history.map((message) => message.id));
        setMessages((live) => [...history, ...live.filter((message) => !fetched.has(message.id))]);
      }
    }).catch(() => {
      if (active) toast.error("Conversazione non disponibile.");
    }).finally(() => { if (active) setLoadingMessages(false); });
    return () => { active = false; };
  }, [open, campaignId, currentUserId, selectedPlayer?.id, selectedPlayer?.archiveGmId]);

  const onRead = useCallback((ids: string[]) => {
    setReadMessageIds(prev => new Set([...prev, ...ids]));
  }, []);
  useWhisperRead(messages, campaignId, currentUserId, open ? selectedPlayer?.id : undefined, onRead);

  useEffect(() => {
    if (!open || !campaignId) return;
    const supabase = createSupabaseBrowserClient();
    const channel = supabase
      .channel(`gm-whisper-directory-${campaignId}-${currentUserId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "secret_whispers",
          filter: `campaign_id=eq.${campaignId}`,
        },
        (payload) => {
          const row = payload.new as SecretWhisperRow;
          const isForThisConversation =
            (row.sender_id === currentUserId && row.receiver_id === selectedPlayer?.id) ||
            (row.sender_id === selectedPlayer?.id && row.receiver_id === currentUserId);
          if (isForThisConversation && !selectedPlayer?.archiveGmId) {
            setMessages((prev) => (prev.some((m) => m.id === row.id) ? prev : [...prev, row]));
          }
          if (row.receiver_id === currentUserId) {
            setDirectoryRevision((revision) => revision + 1);
          }
        }
      )
      .on("postgres_changes", {
        event: "UPDATE", schema: "public", table: "secret_whispers", filter: `receiver_id=eq.${currentUserId}`,
      }, ({ new: row }) => {
        if (row.read_at || row.archived_at) onRead([row.id]);
        if (row.archived_at) {
          setMessages(prev => prev.map(m => m.id === row.id ? { ...m, archived_at: row.archived_at } : m));
          setDirectoryRevision(revision => revision + 1);
        }
      })
      .on("postgres_changes", { event: "DELETE", schema: "public", table: "secret_whispers" }, ({ old: row }) => {
        if (row.id) {
          setMessages((prev) => prev.filter((message) => message.id !== row.id));
          setDirectory((prev) => prev && ({
            ...prev, data: { ...prev.data, incoming: prev.data.incoming.filter((message) => message.id !== row.id) },
          }));
        }
      })
      .subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [open, campaignId, currentUserId, selectedPlayer?.id, selectedPlayer?.archiveGmId, onRead]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages]);

  const handleImageSelect = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = "";
      if (!file || !file.type.startsWith("image/")) return;
      setUploadingImage(true);
      const rules = await getWhisperRulesStatus();
      if (!rules.success || !rules.data) {
        setUploadingImage(false);
        if (rules.success) setRulesOpen(true);
        else toast.error(rules.error);
        return;
      }
      const formData = new FormData();
      formData.append("file", file);
      formData.append("type", "photo");
      const result = await uploadFileToTelegram(formData);
      setUploadingImage(false);
      if (result.success) {
        setImageToSend(`/api/tg-image/${result.fileId}`);
      } else {
        toast.error(result.error ?? "Errore upload immagine");
      }
    },
    []
  );

  const handleSend = useCallback(async () => {
    if (!selectedPlayer?.canSend) return;
    const hasText = messageText.trim() !== "";
    const hasImage = imageToSend != null && imageToSend.trim() !== "";
    if (!hasText && !hasImage) return;
    setSending(true);
    const res = await insertSecretWhisper(campaignId, selectedPlayer.id, {
      message: hasText ? messageText.trim() : null,
      image_url: hasImage ? imageToSend : null,
    });
    setSending(false);
    if (res.success) {
      setMessageText("");
      setImageToSend(null);
      if (res.data) {
        const row = res.data;
        setMessages((prev) => [...prev, row]);
      }
    } else if (res.requiresRules) {
      setRulesOpen(true);
    } else {
      toast.error(res.error ?? "Errore invio");
    }
  }, [campaignId, selectedPlayer, messageText, imageToSend]);

  const directoryData = directory?.sessionId === selectedSessionId ? directory.data : undefined;
  const canSend = directoryData?.players.find(p => p.id === selectedPlayer?.id)?.canSend;
  const sessionPlayerIds = new Set(directoryData?.sessionPlayers);
  const unreadByPlayer = new Map<string, number>();
  for (const message of directoryData?.incoming ?? []) {
    if (!readMessageIds.has(message.id)) {
      unreadByPlayer.set(message.sender_id, (unreadByPlayer.get(message.sender_id) ?? 0) + 1);
    }
  }
  const tablePlayers: WhisperPlayer[] = [];
  const outsidePlayers: WhisperPlayer[] = [];
  for (const player of directoryData?.players ?? []) {
    const absent = selectedSessionId === sessionId && attendance?.[player.id] === "absent";
    const list = sessionPlayerIds.has(player.id) && !absent ? tablePlayers : outsidePlayers;
    list.push(player);
  }
  outsidePlayers.sort((a, b) => (unreadByPlayer.get(b.id) ?? 0) - (unreadByPlayer.get(a.id) ?? 0) ||
    a.label.localeCompare(b.label, "it"));
  const outsideUnread = outsidePlayers.reduce((sum, player) => sum + (unreadByPlayer.get(player.id) ?? 0), 0);
  const searchTerm = search.trim().toLocaleLowerCase("it");
  const matchingPlayers = outsidePlayers.filter((player) =>
    `${player.label} ${player.characterName ?? ""}`.toLocaleLowerCase("it").includes(searchTerm),
  );

  function openConversation(player: WhisperPlayer | null) {
    setSelectedPlayer(player);
    setMessages([]);
    setMessageText("");
    setImageToSend(null);
  }

  const renderPlayer = (player: WhisperPlayer) => {
    const unread = unreadByPlayer.get(player.id) ?? 0;
    return (
      <button key={player.id} type="button" onClick={() => openConversation(player)}
        className="flex w-full items-center gap-3 rounded-lg border border-amber-600/30 bg-zinc-900/80 px-3 py-2 text-left text-sm text-zinc-200 hover:bg-amber-600/10">
        <div className="grid h-8 w-8 shrink-0 place-items-center overflow-hidden rounded-full bg-zinc-700 text-xs text-amber-300">
          {player.avatar_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={player.avatar_url} alt="" className="h-full w-full object-cover" />
          ) : player.label.slice(0, 1).toUpperCase()}
        </div>
        <span className="min-w-0 flex-1">
          <span className="block truncate">{player.label}</span>
          {player.characterName && player.characterName !== player.label && (
            <span className="block truncate text-xs text-zinc-400">{player.characterName}</span>
          )}
        </span>
        {unread > 0 && <span className="rounded-full bg-amber-500/20 px-2 py-1 text-xs text-amber-200">{unread} non letti</span>}
      </button>
    );
  };

  return (
    <Sheet open={open} onOpenChange={(next) => {
      if (!next && !sending && !uploadingImage) {
        openConversation(null);
        setSessionChoice(undefined);
      }
      onOpenChange(next);
    }}>
      <WhisperRulesDialog open={rulesOpen} onOpenChange={setRulesOpen} />
      <SheetContent
        side="right"
        className="flex w-full flex-col border-amber-600/30 bg-zinc-950 p-0 sm:max-w-md"
      >
        <SheetHeader className="shrink-0 border-b border-amber-600/20 px-4 py-3">
          <SheetTitle className="text-left text-amber-200">
            Sussurri Segreti
          </SheetTitle>
          <SheetDescription className="sr-only">
            Scegli un giocatore della sessione o cerca una conversazione fuori sessione.
          </SheetDescription>
        </SheetHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
          {!selectedPlayer && (
            <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
              <label className="block space-y-1.5 text-sm text-zinc-300">
                <span>Sessione</span>
                <select value={selectedSessionId ?? ""} onChange={(event) => {
                  setSessionChoice({ gmSessionId: sessionId, id: event.target.value || null });
                  setSearch("");
                }} className="block min-h-11 w-full rounded-md border border-amber-600/30 bg-zinc-900 px-3 text-zinc-100">
                  <option value="">Nessuna sessione</option>
                  {sessions.map((session) => (
                    <option key={session.id} value={session.id}>
                      {[session.title || "Sessione", format(new Date(session.scheduled_at), "d MMM, HH:mm", { locale: it }), session.party_name].filter(Boolean).join(" · ")}
                    </option>
                  ))}
                </select>
              </label>
              {directoryError ? (
                <Button variant="outline" onClick={() => setDirectoryRevision((revision) => revision + 1)}>
                  Elenco non disponibile. Riprova
                </Button>
              ) : !directoryData ? (
                <p className="flex items-center gap-2 text-sm text-zinc-400" role="status">
                  <Loader2 className="h-4 w-4 animate-spin" /> Caricamento giocatori
                </p>
              ) : (
                <>
                  {selectedSessionId && (
                    <section className="space-y-2" aria-labelledby="whisper-table-players">
                      <h3 className="text-sm font-semibold text-amber-200" id="whisper-table-players">
                        {directoryData.attendanceRecorded ? "Giocatori del tavolo" : "Iscritti confermati"}
                      </h3>
                      {!directoryData.sessionRosterAvailable ? (
                        <Button variant="outline" onClick={() => setDirectoryRevision((revision) => revision + 1)}>
                          Elenco del tavolo non disponibile. Riprova
                        </Button>
                      ) : tablePlayers.length > 0 ? tablePlayers.map(renderPlayer) : (
                        <p className="text-sm text-zinc-400">Nessun giocatore al tavolo.</p>
                      )}
                    </section>
                  )}
                  <section className="space-y-2">
                    {selectedSessionId ? (
                      <button type="button" onClick={() => setOutsideOpen((value) => !value)}
                        aria-expanded={outsideOpen} className="flex min-h-11 w-full items-center justify-between rounded-md border border-amber-600/30 px-3 text-sm text-zinc-200">
                        Fuori sessione {outsideUnread > 0 && <span className="text-amber-200">{outsideUnread} non letti</span>}
                      </button>
                    ) : <h3 className="text-sm font-semibold text-amber-200">Fuori sessione</h3>}
                    {(!selectedSessionId || outsideOpen) && (
                      <>
                        <Input value={search} onChange={(event) => setSearch(event.target.value)}
                          aria-label="Cerca giocatore" placeholder="Cerca per nome o personaggio" />
                        {matchingPlayers.length > 0 ? matchingPlayers.map(renderPlayer) : (
                          <p className="text-sm text-zinc-400">Nessun giocatore trovato.</p>
                        )}
                      </>
                    )}
                  </section>
                </>
              )}
            </div>
          )}

          {/* Area chat */}
          {selectedPlayer && (
            <>
              <div className="flex shrink-0 items-center gap-2 border-b border-amber-600/20 px-3 py-2">
                <Button type="button" variant="ghost" size="icon" aria-label="Torna ai giocatori"
                  disabled={sending || uploadingImage} onClick={() => openConversation(null)}>
                  <ChevronLeft size={18} />
                </Button>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-amber-100">{selectedPlayer.label}</p>
                  {selectedPlayer.characterName && selectedPlayer.characterName !== selectedPlayer.label && (
                    <p className="truncate text-xs text-zinc-400">{selectedPlayer.characterName}</p>
                  )}
                </div>
              </div>
              <div
                ref={scrollRef}
                className="min-h-0 flex-1 overflow-y-auto px-3 py-4"
              >
                <div className="flex flex-col gap-3">
                  {loadingMessages ? (
                    <div className="flex justify-center py-8">
                      <Loader2 className="h-6 w-6 animate-spin text-amber-400" />
                    </div>
                  ) : (
                    messages.map((msg) => {
                      const isFromMe = msg.sender_id === currentUserId;
                      return (
                        <div
                          key={msg.id}
                          className={cn(
                            "max-w-[85%] rounded-lg border px-3 py-2",
                            isFromMe
                              ? "ml-auto border-amber-600/40 bg-amber-950/50 text-amber-100"
                              : "mr-auto border-zinc-600/40 bg-zinc-800/80 text-zinc-200"
                          )}
                        >
                          {msg.message && (
                            <p className="whitespace-pre-wrap text-sm">{msg.message}</p>
                          )}
                          {msg.image_url && (
                            <a
                              href={proxyImageUrl(msg.image_url)}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-2 block"
                            >
                              {/* eslint-disable-next-line @next/next/no-img-element */}
                              <img
                                src={proxyImageUrl(msg.image_url)}
                                alt=""
                                className="max-h-48 rounded border border-amber-600/20 object-contain"
                              />
                            </a>
                          )}
                          <p
                            className={cn(
                              "mt-1 text-[10px]",
                              isFromMe ? "text-amber-400/70" : "text-zinc-500"
                            )}
                          >
                            {msg.archived_at && "Archivio · "}{format(new Date(msg.created_at), "HH:mm · d MMM", { locale: it })}
                          </p>
                          {msg.receiver_id === currentUserId && !isFromMe ? <ReportWhisperButton messageId={msg.id} /> : null}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>

              {canSend ? (
              <div className="shrink-0 border-t border-amber-600/20 p-3">
                {imageToSend && (
                  <div className="relative mb-2 inline-block">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={proxyImageUrl(imageToSend)}
                      alt=""
                      className="h-20 rounded border border-amber-600/30 object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setImageToSend(null)}
                      className="absolute -right-1 -top-1 rounded-full bg-zinc-800 p-0.5 text-zinc-400 hover:bg-red-900 hover:text-red-200"
                      aria-label="Rimuovi immagine"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
                <div className="flex gap-2">
                  <label className="cursor-pointer">
                    <input
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={handleImageSelect}
                      disabled={uploadingImage || sending}
                    />
                    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-md border border-amber-600/30 bg-zinc-900 text-amber-400 hover:bg-amber-600/20 disabled:opacity-50">
                      {uploadingImage ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <ImageIcon className="h-4 w-4" />
                      )}
                    </span>
                  </label>
                  <Input
                    placeholder="Scrivi un messaggio..."
                    value={messageText}
                    onChange={(e) => setMessageText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && !e.shiftKey) {
                        e.preventDefault();
                        handleSend();
                      }
                    }}
                    disabled={sending}
                    className="min-w-0 flex-1 border-amber-600/30 bg-zinc-900 text-zinc-100 placeholder:text-zinc-500"
                  />
                  <Button
                    type="button"
                    size="icon"
                    onClick={handleSend}
                    disabled={
                      sending ||
                      (messageText.trim() === "" && !imageToSend)
                    }
                    className="shrink-0 bg-amber-600 text-zinc-950 hover:bg-amber-500"
                  >
                    {sending ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Send className="h-4 w-4" />
                    )}
                  </Button>
                </div>
              </div>
              ) : <p className="p-3 text-sm text-zinc-400">Conversazione in sola lettura</p>}
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

"use client";
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  Images,
  Search,
  Maximize2,
  RefreshCw,
  Plus,
  X,
  MapPin,
  Users,
  History,
  Menu,
  ChevronRight,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  LayoutGrid,
  List,
  Check,
  MonitorPlay,
  Compass,
  Trash2,
  Undo2,
  SquareArrowOutUpRight,
  Video,
  Play,
} from "lucide-react";
import { getRegiaData } from "@/app/campaigns/wiki-geography-actions";
import type { GmGalleryItem } from "@/app/campaigns/wiki-actions";
import {
  buildCatalog,
  explore,
  newTab,
  searchEntries,
  toggleMedia,
  type Entry,
  type RegiaData,
  type View,
  type Tab,
} from "@/lib/wiki/regia";
import { openProjectionWindow } from "@/lib/browser/projection-window";
import { Sheet, SheetTitle, SheetContent } from "@/components/ui/sheet";
import { DualSourceImage } from "@/components/dual-source-image";
import { DownloadAllImagesButton } from "@/components/media/download-all-images-button";
import { DownloadImageButton } from "@/components/media/download-image-button";
import { useProjectedImageIds } from "./projection-presence";
import { ExtraGallery, ExtraDetail, useExtras } from "./regia-extras";
import { extraPlaces } from "@/lib/wiki/extras";
import "./regia-v2.css";

type Props = {
  sessionId: string | null;
  campaignId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  campaignType?: string | null;
};
type Session = {
  tabs: Tab[];
  active: number;
  staged: string[];
  recent: string[];
  previous: string[];
};
function readSession(key: string): Session {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(key) ?? "null",
    ) as Session | null;
    if (
      saved?.tabs[saved.active] &&
      saved.tabs.every((t) => t.history[t.cursor]) &&
      [saved.recent, saved.staged, saved.previous].every(Array.isArray)
    )
      return saved;
  } catch {}
  return { tabs: [newTab()], active: 0, staged: [], recent: [], previous: [] };
}
function Pic({ item, alt = "" }: { item?: GmGalleryItem; alt?: string }) {
  if (!item || item.media_type === "video")
    return <span className="missing">{item ? <Video /> : <BookOpen />}</span>;
  return (
    <DualSourceImage
      key={item.id}
      driveUrl={item.image_url}
      telegramFallbackId={item.telegram_fallback_id}
      alt={alt}
      sizes="(max-width:740px) 48vw, 320px"
    />
  );
}
function Tool({
  label,
  children,
  run,
  disabled = false,
  style = "",
}: {
  label: string;
  children: ReactNode;
  run: () => void;
  disabled?: boolean;
  style?: string;
}) {
  return (
    <button
      type="button"
      className={style}
      title={label}
      aria-label={label}
      disabled={disabled}
      onClick={run}
    >
      {children}
    </button>
  );
}
const categories = [
  ["map", "Mappe"],
  ["location", "Luoghi"],
  ["npc", "PNG"],
  ["pg", "PG"],
  ["monster", "Mostri"],
  ["item", "Oggetti"],
  ["lore", "Lore"],
];
const label = (e: Entry) =>
  ({
    map: "Mappa",
    location: "Luogo",
    npc: "PNG",
    extra: "Comparsa",
    pg: "PG",
    monster: "Mostro",
    item: "Oggetto",
    lore: "Lore",
  })[e.type] ?? e.type;

export function RegiaSheet(props: Props) {
  return <RegiaLoader key={props.campaignId} {...props} />;
}
function RegiaLoader(props: Props) {
  const { open, campaignId, onOpenChange } = props;
  const [data, setData] = useState<RegiaData>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [version, setVersion] = useState(0);
  const reload = () => setVersion((x) => x + 1);
  useEffect(() => {
    if (!open) return;
    let valid = true;
    setBusy(true);
    setError("");
    getRegiaData(campaignId)
      .then((r) => {
        if (!valid) return;
        if (r.success) setData(r.data);
        else {
          setData(undefined);
          setError(r.error);
        }
      })
      .catch(() => {
        if (valid) setError("Connessione interrotta. Riprova.");
      })
      .finally(() => {
        if (valid) setBusy(false);
      });
    return () => {
      valid = false;
    };
  }, [open, campaignId, version]);
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        aria-describedby={undefined}
        className="regia-v2"
        onEscapeKeyDown={(e) => {
          if (document.querySelector(".regia-v2 .preview")) e.preventDefault();
        }}
      >
        {data ? (
          <Workspace
            key={data.viewerId}
            sessionId={props.sessionId}
            data={data}
            campaignId={campaignId}
            busy={busy}
            reload={reload}
            error={error}
            long={props.campaignType === "long"}
          />
        ) : (
          <div className="empty">
            <SheetTitle>Regia Immagini</SheetTitle>
            {error ? (
              <>
                <p role="alert">{error}</p>
                <button onClick={reload}>Riprova</button>
              </>
            ) : (
              <p role="status">Caricamento della Regia…</p>
            )}
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

function Workspace({
  campaignId,
  data,
  reload,
  busy,
  error,
  long,
  sessionId,
}: {
  sessionId: string | null;
  campaignId: string;
  data: RegiaData;
  reload: () => void;
  busy: boolean;
  error: string;
  long: boolean;
}) {
  const storageKey = "regia-v2:" + data.viewerId + ":" + campaignId;
  const [session, setSession] = useState(() => readSession(storageKey));
  const { tabs, active, staged, recent, previous } = session;
  const tab = tabs[active],
    v = tab.history[tab.cursor];
  const area = useRef<HTMLElement>(null),
    query = useRef<HTMLInputElement>(null);
  const [mobile, setMobile] = useState("");

  const [message, setMessage] = useState("");
  const [zoom, setZoom] = useState<GmGalleryItem>();

  const [full, setFull] = useState(false);
  const live = useProjectedImageIds(campaignId);
  const catalog = useMemo(() => buildCatalog(data), [data]);
  const { entries, all, related } = catalog;
  const archive = useExtras(campaignId, sessionId, data);
  const showingExtras = v.filter === "extras";
  const places = useMemo(() => extraPlaces(data.geo, catalog.index), [data, catalog]);
  const place = places.context(v.context);
  const media = useMemo(() => {
    const merged = new Map(catalog.media);
    for (const entry of archive.entries.values()) merged.set(entry.id, entry.media[0]);
    return merged;
  }, [catalog, archive.entries]);
  const selection = staged.filter((id) => media.has(id));
  const context = entries.get(v.context);
  const list = useMemo(() => {
    const base = v.query.trim()
      ? searchEntries(all, v.query)
      : v.mission || v.filter === "pg"
        ? all
        : related(v.context);
    return v.mission
      ? base.filter(
          (e) =>
            !["map", "pg"].includes(e.type) &&
            (v.mission === "none" ? !e.mission : e.mission === v.mission),
        )
      : base;
  }, [v.context, v.query, v.mission, v.filter, all, related]);
  const items = v.filter ? list.filter((e) => e.type === v.filter) : list;
  const selectedExtra = archive.entries.get(v.selected);
  const current = showingExtras ? selectedExtra :
    entries.get(v.selected) ??
    (v.query || v.filter || v.mission ? items[0] : (context ?? items[0]));
  const record = current && archive.data.extras.find(x =>
    current.type === "extra" ? "extra-" + x.id === current.id : x.promoted_id === current.id);
  const currentNote = showingExtras ? selectedExtra?.contextNote : list.find(entry => entry.id === current?.id)?.contextNote;
  const image =
    current?.media.find((m) => m.id === v.mediaId) ?? current?.media[0];
  const contextImage = context?.media[0];
  const quickImage = contextImage ?? image;
  const quickLabel = contextImage
    ? context?.type === "map"
      ? "mappa"
      : "contesto"
    : current?.type === "map"
      ? "mappa"
      : "";
  const scroll = useRef(v.scroll);
  const latest = useRef(session);
  useLayoutEffect(() => {
    latest.current = session;
  }, [session]);
  useLayoutEffect(() => {
    function persist() {
      const s = latest.current,
        t = s.tabs[s.active];
      const saved = {
        ...s,
        tabs: s.tabs.map((o) =>
          o !== t
            ? o
            : {
                ...t,
                history: t.history.map((w, j) =>
                  j === t.cursor ? { ...w, scroll: scroll.current } : w,
                ),
              },
        ),
      };
      try {
        sessionStorage.setItem(storageKey, JSON.stringify(saved));
      } catch {}
    }
    window.addEventListener("pagehide", persist);
    return () => {
      window.removeEventListener("pagehide", persist);
      persist();
    };
  }, [storageKey]);
  useLayoutEffect(() => {
    scroll.current = v.scroll;
    if (area.current) area.current.scrollTop = v.scroll;
  }, [
    active,
    tab.cursor,
    v.context,
    v.query,
    v.filter,
    v.mission,
    v.compact,
    v.scroll,
  ]);
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        query.current?.select();
      }
    }
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function update(patch: Partial<Session>) {
    setSession((s) => ({ ...s, ...patch }));
  }
  function storeTab() {
    return {
      ...tab,
      history: tab.history.map((w, j) =>
        j === tab.cursor ? { ...w, scroll: scroll.current } : w,
      ),
    };
  }
  function replace(t: Tab, changes: Partial<Session> = {}) {
    update({ tabs: tabs.map((o, j) => (j === active ? t : o)), ...changes });
  }
  function edit(
    patch: Partial<View>,
    reset = true,
    changes: Partial<Session> = {},
  ) {
    const t = storeTab();
    t.history[t.cursor] = {
      ...v,
      ...patch,
      scroll: reset ? 0 : scroll.current,
    };
    replace(t, changes);
  }
  function resetPanel() {
    setMobile("");

    setZoom(undefined);
  }
  function go(id: string) {
    resetPanel();
    replace(explore(storeTab(), id));
  }
  function switchTab(j: number) {
    resetPanel();
    replace(storeTab(), { active: j });
  }
  function addTab(id = "") {
    resetPanel();
    update({
      tabs: [
        ...tabs.map((o, j) => (j === active ? storeTab() : o)),
        newTab(id),
      ],
      active: tabs.length,
    });
  }
  function closeTab(j: number) {
    resetPanel();
    const remaining = tabs
      .map((o, k) => (k === active ? storeTab() : o))
      .filter((_, k) => k !== j);
    update({
      tabs: remaining,
      active: Math.min(active - Number(j < active), remaining.length - 1),
    });
  }
  function select(e: Entry) {
    setMobile("detail");

    edit({ ...(showingExtras && e.type !== "extra" ? {filter:""} : {}), selected: e.id, mediaId: "" }, false, {
      recent: e.type === "extra" ? recent : [e.id, ...recent.filter((id) => id !== e.id)].slice(0, 10),
    });
  }
  function toggle(id: string) {
    update({ staged: toggleMedia(selection, id) });
  }
  async function project(ids: string[]) {
    const valid = ids.filter((id) => media.has(id));
    if (!valid.length) return;
    setMessage("");
    try {
      const popup = await openProjectionWindow(
        "/campaigns/" +
          campaignId +
          "/gm-only/regia-immagini/proiezione?items=" +
          valid.join(",") + (archive.active ? "&session=" + encodeURIComponent(archive.active.id) : ""),
        "PlayerScreenWindow",
      );
      if (!popup) {
        setMessage("Consenti i popup per aprire lo schermo dei giocatori.");
        return;
      }
      if (live.size && Array.from(live).join(",") !== valid.join(","))
        update({ previous: Array.from(live) });
    } catch {
      setMessage("Impossibile aprire la proiezione. Riprova.");
    }
  }
  function tile(e: Entry) {
    const item = e.media[0],
      added = item && selection.includes(item.id);
    return (
      <div key={e.id} className="tile">
        <button
          className={"card " + (e.id === current?.id ? "chosen" : "")}
          title={e.name + " · " + label(e)}
          onClick={() => select(e)}
          onDoubleClick={() => e.type !== "extra" && go(e.id)}
          onMouseDown={(ev) => {
            if (ev.button === 1) ev.preventDefault();
          }}
          onAuxClick={(ev) => {
            if (ev.button === 1 && e.type !== "extra") addTab(e.id);
          }}
        >
          <Pic item={item} />
          <span className="tile-copy">
            <span className="title">{e.name}</span>
            {e.contextNote && <span className="context-note">{e.contextNote}</span>}
          </span>
          {e.media.length > 1 && (
            <span className="badge">{e.media.length} media</span>
          )}
          {item && live.has(item.id) && (
            <span className="broadcast">In onda</span>
          )}
        </button>
        {item && (
          <Tool
            label={(added ? "Rimuovi " : "Aggiungi ") + e.name}
            run={() => toggle(item.id)}
            style={"add " + (added ? "added" : "")}
          >
            {added ? <Check /> : <Plus />}
          </Tool>
        )}
      </div>
    );
  }
  const groups = categories
    .map(([id, title]) => ({
      id,
      title,
      rows: list.filter((e) => e.type === id),
    }))
    .filter((g) => g.rows.length);
  if (context && context.type !== "map")
    groups.sort((a, b) => Number(b.id === "npc") - Number(a.id === "npc"));
  const titleFor = (id: string) => entries.get(id)?.name ?? "Tutte le voci";
  const buttonFor = (id: string) => (
    <button
      key={id}
      aria-current={id === context?.id ? "location" : undefined}
      className={id === context?.id ? "on" : ""}
      onClick={() => go(id)}
    >
      <MapPin />
      <span>{titleFor(id)}</span>
    </button>
  );
  const heroImage =
    contextImage?.image_url || contextImage?.telegram_fallback_id;
  return (
    <div
      className={"workspace " + (full ? "full" : "")}
      onKeyDown={(e) => {
        if (e.key === "Escape" && (mobile || zoom)) {
          e.preventDefault();
          e.stopPropagation();
          if (zoom) setZoom(undefined);
          else setMobile("");
        }
      }}
    >
      <header>
        <SheetTitle className="brand">
          <Images />
          <span>Regia Immagini</span>
        </SheetTitle>
        <label className="row search">
          <Search />
          <input
            ref={query}
            type="search"
            aria-label="Cerca in tutta la campagna"
            placeholder="Cerca voci, luoghi, relazioni…"
            value={v.query}
            onChange={(e) =>
              edit({
                query: e.target.value,
                filter: "",
                mission: "",
                selected: "",
              })
            }
          />
          <kbd className="wide">Ctrl K</kbd>
        </label>
        <div className="wide">
          <DownloadAllImagesButton
            campaignId={campaignId}
            label="ZIP"
            compactLabel="ZIP"
          />
        </div>
        <Tool label="Aggiorna voci" run={reload} disabled={busy}>
          <RefreshCw className={busy ? "animate-spin" : ""} />
        </Tool>
        <Tool label="Espandi o riduci" run={() => setFull(!full)} style="wide">
          <Maximize2 />
        </Tool>
      </header>
      <nav aria-label="Schede Regia">
        {tabs.map((o, j) => (
          <div
            key={j}
            className={active === j ? "on" : ""}
            ref={(el) => {
              if (el && active === j && el.parentElement) {
                const p = el.parentElement;
                if (
                  el.offsetLeft + el.offsetWidth >
                    p.scrollLeft + p.clientWidth ||
                  el.offsetLeft < p.scrollLeft
                )
                  p.scrollLeft = el.offsetLeft;
              }
            }}
          >
            <button onClick={() => switchTab(j)}>
              <MapPin />
              {titleFor(o.history[o.cursor].context)}
            </button>
            {tabs.length > 1 && (
              <Tool label="Chiudi scheda" run={() => closeTab(j)}>
                <X />
              </Tool>
            )}
          </div>
        ))}
        <Tool label="Nuova scheda" run={() => addTab()}>
          <Plus />
        </Tool>
      </nav>
      <main>
        <aside className={mobile === "side" ? "show" : ""}>
          <button onClick={() => go("")}>
            <BookOpen />
            Tutte le voci
          </button>
          <button
            onClick={() => {
              resetPanel();
              edit({
                query: "",
                mission: "",
                filter: "pg",
                selected: "",
              });
            }}
          >
            <Users />
            Giocatori
          </button>
          {long && (
            <select
              aria-label="Filtra per missione"
              value={v.mission}
              onChange={(e) => {
                resetPanel();
                edit({
                  mission: e.target.value,
                  query: "",
                  filter: "",
                  selected: "",
                });
              }}
            >
              <option value="">Tutte le missioni</option>
              <option value="none">Senza missione</option>
              {data.missions.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.title}
                </option>
              ))}
            </select>
          )}
          {recent.length > 0 && (
            <>
              <small>Recenti</small>
              {recent.slice(0, 5).map((id) =>
                entries.has(id) ? (
                  <button key={id} onClick={() => select(entries.get(id)!)}>
                    <History />
                    <span>{titleFor(id)}</span>
                  </button>
                ) : null,
              )}
            </>
          )}
          <small>Territori</small>
          {catalog.territories.map(({ id, name, cities }) => (
            <details key={id} className="territory" open>
              <summary>
                <ChevronRight aria-hidden="true" />
                <span>{name}</span>
                <span className="city-count">{cities.length}</span>
              </summary>
              <div className="cities">
                {cities.map(city => buttonFor("map-" + city.id))}
              </div>
            </details>
          ))}
        </aside>
        <section
          className={v.compact ? "compact" : ""}
          ref={area}
          onScroll={(e) => (scroll.current = e.currentTarget.scrollTop)}
        >
          <div className="bar">
            <Tool
              label="Territori"
              style="mobile"
              run={() => setMobile(mobile ? "" : "side")}
            >
              <Menu />
            </Tool>
            <Tool
              label="Indietro"
              disabled={!tab.cursor}
              run={() => {
                resetPanel();
                replace({ ...storeTab(), cursor: tab.cursor - 1 });
              }}
            >
              <ArrowLeft />
            </Tool>
            <Tool
              label="Avanti"
              disabled={tab.cursor === tab.history.length - 1}
              run={() => {
                resetPanel();
                replace({ ...storeTab(), cursor: tab.cursor + 1 });
              }}
            >
              <ArrowRight />
            </Tool>
            <span className="muted">{data.geo.campaignName}</span>
            <ChevronRight />
            <span className="muted">
              {v.query ? "Ricerca" : titleFor(v.context)}
            </span>
          </div>
          {context && !v.query && !v.mission && v.filter !== "pg" && (
            <div className="hero">
              {heroImage && (
                <div className="backdrop">
                  <Pic item={contextImage} />
                </div>
              )}
              <div className="fill">
                <small>{label(context)}</small>
                <h1>{context.name}</h1>
                {!showingExtras && <span className="muted">{list.length} voci collegate</span>}
              </div>
              <Tool
                label={"Consulta " + context.name}
                style="frame"
                run={() => select(context)}
              >
                <BookOpen />
              </Tool>
            </div>
          )}
          <div className="filters">
            <button
              className={!v.filter ? "on" : ""}
              onClick={() => edit({ filter: "", selected: "" })}
            >
              Tutte
            </button>
            <button className={showingExtras ? "on" : ""} onClick={() => {
              resetPanel();
              edit({filter:"extras", query:"", mission:"", selected:""});
            }}>Comparse</button>
            {groups.map((g) => (
              <button
                key={g.id}
                className={v.filter === g.id ? "on" : ""}
                onClick={() => edit({ filter: g.id, selected: "" })}
              >
                {g.title} {g.rows.length}
              </button>
            ))}
            <span className="fill" />
            <Tool
              label="Cambia vista"
              run={() => edit({ compact: !v.compact })}
            >
              {v.compact ? <LayoutGrid /> : <List />}
            </Tool>
          </div>
          {showingExtras ? (
            <ExtraGallery key={JSON.stringify([active,v.context,sessionId])} archive={archive} places={places}
              city={place.city} venue={place.venue} select={select} tile={tile} />
          ) : !items.length ? (
            <p className="empty">
              Nessuna voce in questa selezione. Cerca in tutta la campagna.
            </p>
          ) : v.query ? (
            <div className="grid results">{items.map(tile)}</div>
          ) : (
            groups
              .filter((g) => !v.filter || v.filter === g.id)
              .map((g) => (
                <div key={g.id}>
                  <h2 className="group row">
                    {g.title} <span>{g.rows.length}</span>
                  </h2>
                  <div
                    className={
                      "grid " + (["npc", "pg"].includes(g.id) ? "people" : "")
                    }
                  >
                    {g.rows.map(tile)}
                  </div>
                </div>
              ))
          )}
        </section>

        <article className={mobile === "detail" ? "show" : ""}>
          <div className="pinned">
            <div className="row">
              <small className="fill">{showingExtras ? "Comparsa" : "Scheda Wiki"}</small>
              {current && !showingExtras && (
                <Tool
                  label="Apri in nuova scheda"
                  run={() => addTab(current.id)}
                >
                  <SquareArrowOutUpRight />
                </Tool>
              )}
              <Tool
                label="Chiudi scheda laterale"
                style="mobile"
                run={() => setMobile("")}
              >
                <X />
              </Tool>
            </div>
            {quickImage && (
              <Tool
                style="primary context"
                label={
                  ("Proietta " + quickLabel).trim() + " · " + quickImage.title
                }
                run={() => project([quickImage.id])}
              >
                <MonitorPlay />
                <span>
                  Proietta {quickLabel} · {quickImage.title}
                </span>
              </Tool>
            )}
          </div>
          {current ? (
            <div key={current.id} className="dossier">
              {image && (
                <button
                  className="zoom"
                  title="Anteprima privata"
                  onClick={() => setZoom(image)}
                >
                  <Pic item={image} alt={image.title} />
                  <Maximize2 />
                </button>
              )}
              <div className="detail">
                <small>
                  {label(current)}
                  {current.admin ? " · Solo Admin" : ""}
                </small>
                <h2>{current.name}</h2>
                {currentNote && <span className="context-note">{currentNote} · {showingExtras ? archive.active?.party ?? "Sessione" : context?.name}</span>}
                {current.media.length > 1 && (
                  <div className="tray">
                    {current.media.map((m) => (
                      <Tool
                        key={m.id}
                        style={"mini " + (m === image ? "chosen" : "")}
                        label={m.title}
                        run={() => edit({ mediaId: m.id }, false)}
                      >
                        <Pic item={m} />
                      </Tool>
                    ))}
                  </div>
                )}
                <div className="row">
                  {image && (
                    <Tool
                      style="primary fill"
                      label={
                        selection.includes(image.id)
                          ? "Rimuovi dalla scena"
                          : "Aggiungi alla scena"
                      }
                      run={() => toggle(image.id)}
                    >
                      {selection.includes(image.id) ? (
                        <>
                          <Check />
                          Aggiunta
                        </>
                      ) : (
                        <>
                          <Plus />
                          Aggiungi
                        </>
                      )}
                    </Tool>
                  )}
                  {!showingExtras && <Tool
                    label="Esplora collegamenti"
                    style="frame fill"
                    run={() => go(current.id)}
                  >
                    <Compass />
                    Esplora
                  </Tool>}
                </div>
                {image && (
                  <div className="row direct">
                    {image.id !== quickImage?.id && (
                      <Tool
                        label={"Proietta " + image.title}
                        style="frame fill gold"
                        run={() => project([image.id])}
                      >
                        <MonitorPlay />
                        Proietta
                      </Tool>
                    )}
                    {image.media_type !== "video" && (
                      <DownloadImageButton
                        driveUrl={image.image_url}
                        telegramFallbackId={image.telegram_fallback_id}
                        filename={image.title}
                        compact
                        variant="secondary"
                        size="icon"
                      />
                    )}
                  </div>
                )}
                {record && <ExtraDetail key={record.id + "-" + record.revision} archive={archive} x={record} places={places}
                  promoted={(id) => {
                    edit({selected:id,filter:"",query:"",mission:""});
                    reload();
                  }}
                />}
                {current.body.length > 250 ? (
                  <details>
                    <summary>Leggi la scheda completa</summary>
                    <p>{current.body}</p>
                  </details>
                ) : (
                  <p>{current.body}</p>
                )}
                <small>Collegamenti · {current.links.size}</small>
                {Array.from(current.links, ([id, labels]) => {
                  const target = entries.get(id)!;
                  return (
                    <div key={id} className="linkcontainer">
                      <button className="link" onClick={() => select(target)}>
                        <Pic item={target.media[0]} />
                        <span className="fill">
                          {target.name}
                          <span className="muted">{labels.join(" · ")}</span>
                        </span>
                      </button>
                      <Tool label={"Esplora " + target.name} run={() => go(id)}>
                        <ChevronRight />
                      </Tool>
                    </div>
                  );
                })}
              </div>
            </div>
          ) : (
            <p className="empty">Seleziona una voce per consultarla.</p>
          )}
        </article>
      </main>
      <footer>
        <div
          className="row live"
          title={Array.from(live, (id) => media.get(id)?.title).join(", ")}
        >
          <span className="dot" style={{ opacity: live.size ? 1 : 0.25 }} />
          <span className="narrow">In onda</span> {live.size}
          {previous.some((id) => media.has(id)) && (
            <Tool
              label="Ripristina proiezione precedente"
              run={() => project(previous)}
            >
              <Undo2 />
            </Tool>
          )}
        </div>
        <small className="narrow">In preparazione · {selection.length}</small>
        <div className="tray fill">
          {selection.length ? (
            selection.map((id) => (
              <Tool
                key={id}
                style="mini"
                label={"Rimuovi " + media.get(id)!.title}
                run={() => toggle(id)}
              >
                <Pic item={media.get(id)} />
              </Tool>
            ))
          ) : (
            <span className="muted">Usa + per comporre la scena</span>
          )}
        </div>
        <Tool
          label="Svuota selezione"
          run={() => update({ staged: [] })}
          disabled={!selection.length}
        >
          <Trash2 />
        </Tool>
        <Tool
          label="Proietta selezione"
          style="primary"
          run={() => project(selection)}
          disabled={!selection.length}
        >
          <Play />
          Proietta {selection.length || ""}
        </Tool>
      </footer>
      {(error || message) && (
        <button
          role="alert"
          className="warning"
          onClick={() => {
            setMessage("");
            if (error) reload();
          }}
        >
          {error || message}
          <X />
        </button>
      )}
      {zoom && (
        <div className="preview" onClick={() => setZoom(undefined)}>
          <button autoFocus onClick={() => setZoom(undefined)}>
            Chiudi anteprima <X />
          </button>
          {zoom.video_url ? (
            <video
              controls
              src={zoom.video_url}
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            <DualSourceImage
              preserveOriginal
              driveUrl={zoom.image_url}
              telegramFallbackId={zoom.telegram_fallback_id}
              alt={zoom.title}
            />
          )}
        </div>
      )}
    </div>
  );
}

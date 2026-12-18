"use client";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { Dices, Plus, Check } from "lucide-react";
import {
  addExtra,
  editExtra,
  getExtras,
  promoteExtra,
  setEncounter,
} from "@/app/campaigns/extra-actions";
import {
  drawExtra,
  extraMedia,
  extraPlaces,
  seenByGroup,
  type Extra,
  type ExtraData,
} from "@/lib/wiki/extras";
import { clean, type Entry } from "@/lib/wiki/regia";

type Places = ReturnType<typeof extraPlaces>;
const empty: ExtraData = { extras: [], history: [], session: null };
export function useExtras(
  campaign: string,
  session: string | null,
  refresh: unknown,
) {
  const [data, setData] = useState<ExtraData>(empty);
  const [version, setVersion] = useState(0);
  const [status, setStatus] = useState("Caricamento…");
  const [warning, setWarning] = useState("");
  const reload = () => setVersion((x) => x + 1);
  useEffect(() => {
    let active = true;
    getExtras(campaign, session)
      .then((result) => {
        if (active) {
          setData(result);
          setStatus("");
        }
      })
      .catch(() => {
        if (active)
          setStatus("Archivio non disponibile. Riprova con Aggiorna.");
      });
    return () => {
      active = false;
    };
  }, [campaign, session, refresh, version]);
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== "regia-extra:" + campaign) return;
      if (e.newValue?.startsWith("failed"))
        setWarning(
          "Storico non salvato. Riproietta con la sessione selezionata.",
        );
      else {
        setWarning("");
        reload();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, [campaign]);
  const active = data.session?.id === session ? data.session : null;
  const seen = useMemo(
    () => seenByGroup({ ...data, session: active }),
    [data, active],
  );
  const entries = useMemo(() => {
    const entries = new Map<string, Entry>();
    for (const x of data.extras) {
      const item = extraMedia(x);
      entries.set(item.id, {
        id: item.id,
        type: "extra",
        admin: false,
        name: x.name,
        body: "",
        media: [item],
        links: new Map(),
        search: clean(x.name),
        contextNote: seen.has(x.id) ? "Già mostrata" : undefined,
      });
    }
    return entries;
  }, [data, seen]);
  return { data, entries, seen, active, reload, status, warning, campaign };
}
type Archive = ReturnType<typeof useExtras>;

function LocationFields({
  places,
  city,
  venue,
}: {
  places: Places;
  city: string;
  venue: string;
}) {
  const [id, setId] = useState(city);
  const options = places.venues.filter(
    (x) => places.places.get(x.id)?.has(id) || (id === city && venue === x.id),
  );
  return (
    <>
      <label>
        Città
        <select
          name="city"
          required
          value={id}
          onChange={(e) => setId(e.target.value)}
        >
          <option value="">Scegli una città</option>
          {places.cities.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        Luogo abituale
        <select key={id} name="venue" defaultValue={id === city ? venue : ""}>
          <option value="">Nessuno · tutta la città</option>
          {options.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
      </label>
    </>
  );
}

export function ExtraGallery({
  archive,
  places,
  city,
  venue,
  select,
  tile,
}: {
  archive: Archive;
  places: Places;
  city: string;
  venue: string;
  select: (entry: Entry) => void;
  tile: (e: Entry) => ReactNode;
}) {
  const { active, seen, data, entries } = archive;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(city);
  const [drawn, setDrawn] = useState<string[]>([]);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [pending, setPending] = useState("");
  const pool = data.extras.filter(
    (x) =>
      !x.promoted_id &&
      (!filter || x.city_id === filter) &&
      clean(x.name).includes(clean(query)),
  );
  const habitual = (x: Extra) => !!venue && x.venue_id === venue;
  const exhausted = pool.length > 0 && pool.every((x) => drawn.includes(x.id));
  useEffect(() => {
    const entry = entries.get("extra-" + pending);
    if (pending && entry) {
      select(entry);
      setPending("");
    }
  }, [pending, entries, select]);
  function draw() {
    const next = drawExtra(pool, seen, drawn);
    if (!next) return;
    setDrawn([...drawn, next.id]);
    select(entries.get("extra-" + next.id)!);
  }
  if (archive.status) return <p className="empty">{archive.status}</p>;
  return (
    <div className="extra-ui">
      <div className="extra-tools">
        <button
          className="primary"
          disabled={!pool.length}
          onClick={exhausted ? () => setDrawn([]) : draw}
        >
          <Dices />
          {exhausted
            ? "Ricomincia il giro"
            : drawn.length
              ? "Estrai un’altra"
              : "Estrai comparsa"}
        </button>
        <button
          className="frame"
          onClick={() => {
            setCreating(!creating);
            setMessage("");
          }}
        >
          {!creating && <Plus />}
          {creating ? "Annulla" : "Nuova comparsa"}
        </button>
      </div>
      <p className="muted">
        {active
          ? [active.party ?? "Senza gruppo", active.title].join(" · ")
          : "Nessuna sessione selezionata. Le proiezioni non verranno registrate."}
      </p>
      {archive.warning && <p role="alert">{archive.warning}</p>}
      {creating && (
        <form
          className="extra-form"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData(e.currentTarget);
            setBusy(true);
            setMessage("");
            try {
              const result = await addExtra(archive.campaign, form);
              if (result.id) {
                setCreating(false);
                setFilter(String(form.get("city")));
                setQuery("");
                setDrawn([]);
                setPending(result.id);
                archive.reload();
              } else setMessage(result.error ?? "Creazione non riuscita.");
            } catch {
              setMessage(
                "Creazione non verificata. Aggiorna prima di riprovare.",
              );
            } finally {
              setBusy(false);
            }
          }}
        >
          <label>
            Nome
            <input name="name" required maxLength={120} autoComplete="off" />
          </label>
          <label>
            Ritratto · fino a 3 MB
            <input
              name="image"
              type="file"
              required
              accept="image/png,image/jpeg,image/webp"
            />
          </label>
          <LocationFields
            places={places}
            city={filter}
            venue={filter === city ? venue : ""}
          />
          <button className="primary" disabled={busy}>
            {busy ? "Salvataggio…" : "Salva comparsa"}
          </button>
          {message && <p role="alert">{message}</p>}
        </form>
      )}
      <div className="extra-tools">
        <select
          aria-label="Città delle comparse"
          value={filter}
          onChange={(e) => {
            setFilter(e.target.value);
            setDrawn([]);
          }}
        >
          <option value="">Tutte le città</option>
          {places.cities.map((m) => (
            <option key={m.id} value={m.id}>
              {m.name}
            </option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Cerca comparsa"
          placeholder="Cerca per nome"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setDrawn([]);
          }}
        />
      </div>
      {!pool.length ? (
        <p className="empty">Nessuna comparsa in questa selezione.</p>
      ) : (
        <>
          {active && pool.every((x) => seen.has(x.id)) && (
            <p role="status">
              Tutti i volti sono già stati mostrati a questo gruppo.
            </p>
          )}
          {exhausted && (
            <p role="status">Hai estratto tutti i volti disponibili.</p>
          )}
          {[true, false].map((dedicated) => {
            const rows = pool.filter((x) => habitual(x) === dedicated);
            return rows.length ? (
              <div key={String(dedicated)}>
                <h2 className="group row">
                  {dedicated
                    ? "Avventori abituali"
                    : venue
                      ? "Altre comparse"
                      : "Comparse"}{" "}
                  <span>{rows.length}</span>
                </h2>
                <div className="grid people">
                  {rows.map((x) => tile(entries.get("extra-" + x.id)!))}
                </div>
              </div>
            ) : null;
          })}
        </>
      )}
    </div>
  );
}

export function ExtraDetail({
  archive,
  x,
  places,
  promoted,
}: {
  archive: Archive;
  x: Extra;
  places: Places;
  promoted: (id: string) => void;
}) {
  const [message, setMessage] = useState("");
  const [dirty, setDirty] = useState(false);
  const [busy, setBusy] = useState(false);
  const history = archive.data.history.filter((h) => h.extra_id === x.id);
  const groups = Array.from(new Set(history.map((h) => h.party_id)));
  async function run(task: () => Promise<string>) {
    setBusy(true);
    setMessage("");
    try {
      setMessage(await task());
    } catch {
      setMessage("Operazione non verificata. Aggiorna e riprova.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="extra-ui">
      <form
        className="extra-form"
        onChange={() => setDirty(true)}
        onSubmit={(e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          void run(async () => {
            if (
              !(await editExtra(
                archive.campaign,
                x.id,
                x.revision,
                String(f.get("notes") ?? ""),
                String(f.get("city") ?? x.city_id),
                String(f.get("venue") ?? "") ||
                  (x.promoted_id ? x.venue_id : null),
              ))
            )
              return "Salvataggio non riuscito. Verifica eventuali modifiche di altri Master e aggiorna.";
            archive.reload();
            return "Salvato";
          });
        }}
      >
        <label>
          Appunti condivisi tra Master
          <textarea
            name="notes"
            rows={4}
            maxLength={10000}
            defaultValue={x.notes}
            placeholder="Cosa è successo al tavolo?"
          />
        </label>
        {!x.promoted_id && (
          <LocationFields
            places={places}
            city={x.city_id}
            venue={x.venue_id ?? ""}
          />
        )}
        <button className="frame" disabled={busy}>
          Salva modifiche
        </button>
      </form>
      {message && <p role="status">{message}</p>}
      <small>Storico per gruppo</small>
      {!history.length && (
        <p className="muted">Nessuna proiezione registrata.</p>
      )}
      {groups.map((group) => {
        const rows = history.filter((h) => h.party_id === group);
        return (
          <div key={group ?? "none"} className="extra-history">
            <strong>{rows[0].party_name ?? "Sessioni senza gruppo"}</strong>
            {rows.map((h) => (
              <div key={h.id}>
                <p>
                  {new Date(h.shown_at).toLocaleDateString("it-IT")} ·{" "}
                  {h.session_title}
                </p>
                <button
                  disabled={busy}
                  className={h.met ? "on" : "frame"}
                  aria-pressed={h.met}
                  onClick={() =>
                    run(async () => {
                      if (!(await setEncounter(archive.campaign, h.id, !h.met)))
                        return "Storico non aggiornato.";
                      archive.reload();
                      return "";
                    })
                  }
                >
                  {h.met ? (
                    <>
                      <Check />
                      Incontro confermato
                    </>
                  ) : (
                    "Conferma incontro"
                  )}
                </button>
              </div>
            ))}
          </div>
        );
      })}
      {!x.promoted_id && (
        <button
          className="frame gold"
          disabled={busy || dirty}
          title={dirty ? "Salva le modifiche prima di promuovere" : undefined}
          onClick={() => {
            if (
              !window.confirm(
                "Crea un PNG Wiki segreto con questo ritratto e i luoghi salvati? Appunti e storico restano privati in Regia.",
              )
            )
              return;
            void run(async () => {
              const result = await promoteExtra(
                archive.campaign,
                x.id,
                x.revision,
              );
              if (!result.id) return result.error ?? "Promozione non riuscita.";
              archive.reload();
              promoted(result.id);
              return "";
            });
          }}
        >
          Promuovi a PNG Wiki
        </button>
      )}
    </div>
  );
}

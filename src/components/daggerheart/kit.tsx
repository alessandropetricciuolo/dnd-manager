/**
 * Kit grafico Daggerheart (specifica: docs/STILE_DAGGERHEART.md).
 * Solo presentazione: niente hook, usabile da server e client component.
 * `Contatore` riceve funzioni, quindi va usato da un client component.
 *
 * Cifre: `.dh-cifra` usa la variabile `--font-dh-cifra`. I componenti del kit la
 * applicano alla propria radice; per un numero fuori dal kit (es. la Paura in
 * proiezione) usare `<Cifra>` oppure la stringa `cifraClass`.
 */
import type { HTMLAttributes, ReactNode } from "react";
import { dhCifraFont } from "./fonts";
import "./dh.css";

type Tono = "neutro" | "speranza" | "paura";

function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(" ");
}

/** Classi per un numero in Big Shoulders, valide anche fuori dagli altri componenti. */
export const cifraClass = `dh-cifra ${dhCifraFont.variable}`;

export function Cifra({ className, ...props }: HTMLAttributes<HTMLSpanElement>) {
  return <span {...props} className={cx(cifraClass, className)} />;
}

/** Angolo in alto a sinistra: due quarti di cerchio concentrici, centrati sullo spigolo. */
function Angolo({ posizione }: { posizione: "as" | "ad" | "bs" | "bd" }) {
  return (
    <svg
      className={`dh-insegna-angolo dh-insegna-angolo-${posizione}`}
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M20 0.5H12.5A12 12 0 0 1 0.5 12.5V20" />
      <path d="M20 4.5H15.992A16 16 0 0 1 4.5 15.992V20" />
    </svg>
  );
}

/** Cornice a doppio filo con angoli incavati. Una sola per schermata. */
export function Insegna({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div className={cx("dh-insegna", dhCifraFont.variable, className)}>
      <Angolo posizione="as" />
      <Angolo posizione="ad" />
      <Angolo posizione="bs" />
      <Angolo posizione="bd" />
      <span className="dh-insegna-lato dh-insegna-lato-alto" aria-hidden="true" />
      <span className="dh-insegna-lato dh-insegna-lato-basso" aria-hidden="true" />
      <span className="dh-insegna-lato dh-insegna-lato-sinistro" aria-hidden="true" />
      <span className="dh-insegna-lato dh-insegna-lato-destro" aria-hidden="true" />
      {children}
    </div>
  );
}

export function Sezione({
  titolo,
  azione,
  className,
  children,
}: {
  titolo: string;
  azione?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section className={cx("dh-sezione", dhCifraFont.variable, className)}>
      <div className="dh-sezione-testa">
        <h2 className="dh-sezione-titolo">{titolo}</h2>
        {azione}
      </div>
      {children}
    </section>
  );
}

export function Listino({ className, children }: { className?: string; children: ReactNode }) {
  return <dl className={cx("dh-listino", dhCifraFont.variable, className)}>{children}</dl>;
}

export function Voce({ etichetta, valore }: { etichetta: ReactNode; valore: ReactNode }) {
  return (
    <div className="dh-voce">
      <dt>{etichetta}</dt>
      <dd className="dh-cifra">{valore}</dd>
    </div>
  );
}

export function Tratti({
  valori,
}: {
  valori: { label: string; value: string; segnato?: boolean }[];
}) {
  return (
    <dl className={cx("dh-tratti", dhCifraFont.variable)}>
      {valori.map((tratto) => (
        <div key={tratto.label} className="dh-tratto">
          <dt>
            {tratto.label}
            {tratto.segnato ? (
              <>
                <span className="dh-tratto-segno" aria-hidden="true">
                  ◆
                </span>
                <span className="sr-only"> segnato</span>
              </>
            ) : null}
          </dt>
          <dd className="dh-cifra">{tratto.value}</dd>
        </div>
      ))}
    </dl>
  );
}

const MASSIMO_CASELLE = 14;

export function Caselle({
  value,
  max,
  tono = "neutro",
  label,
  grandezza = "normale",
}: {
  value: number;
  max: number;
  tono?: Tono;
  label: string;
  grandezza?: "normale" | "grande";
}) {
  return (
    <span
      role="img"
      aria-label={`${label}: ${value} su ${max}`}
      className={cx(
        "dh-caselle",
        `dh-tono-${tono}`,
        grandezza === "grande" && "dh-caselle-grandi",
        dhCifraFont.variable,
      )}
    >
      {max > MASSIMO_CASELLE ? (
        <span className="dh-cifra dh-caselle-conto" aria-hidden="true">
          {value}/{max}
        </span>
      ) : (
        Array.from({ length: Math.max(0, max) }, (_, i) => (
          <span key={i} className={cx("dh-casella", i < value && "dh-casella-piena")} aria-hidden="true" />
        ))
      )}
    </span>
  );
}

export function Contatore({
  label,
  value,
  max,
  tono,
  disabled = false,
  onMeno,
  onPiu,
  piuDisabled,
  menoDisabled,
}: {
  label: string;
  value: number;
  max: number;
  tono?: Tono;
  disabled?: boolean;
  onMeno: () => void;
  onPiu: () => void;
  piuDisabled?: boolean;
  menoDisabled?: boolean;
}) {
  return (
    <div className={cx("dh-contatore", dhCifraFont.variable)}>
      <span className="dh-contatore-etichetta">{label}</span>
      <button
        type="button"
        className="dh-btn dh-contatore-tasto"
        aria-label={`${label}: meno uno`}
        disabled={disabled || (menoDisabled ?? value <= 0)}
        onClick={onMeno}
      >
        <span aria-hidden="true">−</span>
      </button>
      <Caselle label={label} value={value} max={max} tono={tono} />
      <button
        type="button"
        className="dh-btn dh-contatore-tasto"
        aria-label={`${label}: più uno`}
        disabled={disabled || (piuDisabled ?? value >= max)}
        onClick={onPiu}
      >
        <span aria-hidden="true">+</span>
      </button>
    </div>
  );
}

export function Avviso({
  role,
  className,
  children,
}: {
  role?: "alert" | "status";
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role={role} className={cx("dh-avviso", className)}>
      {children}
    </div>
  );
}

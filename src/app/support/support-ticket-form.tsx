"use client";

import { useRef, useState, useTransition } from "react";
import { AlertCircle, CheckCircle2, Send } from "lucide-react";
import { toast } from "sonner";
import { sendContactEmail } from "@/app/contatti/actions";

const SUPPORT_CATEGORIES = [
  {
    id: "cat-account",
    value: "Accesso e Account",
    hint: "Login email, Google/Apple, recupero password, profilo",
  },
  {
    id: "cat-mobile",
    value: "App Mobile (iOS / Android)",
    hint: "Notifiche push, QR GM Remote, sincronizzazione Taverna o scheda",
  },
  {
    id: "cat-campaigns",
    value: "Campagne, Sessioni e Scheda PG",
    hint: "Prenotazioni tavoli, Eldaria, permessi scheda o PDF",
  },
  {
    id: "cat-moderation",
    value: "Segnalazione Abuso / Whisper",
    hint: "Moderazione sussurri, comportamenti scorretti, blocchi",
  },
  {
    id: "cat-privacy",
    value: "Privacy, Dati e GDPR",
    hint: "Diritti Artt. 15–22 GDPR, esportazione o assistenza cancellazione",
  },
] as const;

type FieldName = "name" | "email" | "subject" | "message";
type FieldErrors = Partial<Record<FieldName, string>>;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const focusRingClass =
  "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brass-light";

function validateField(field: FieldName, rawValue: string): string | undefined {
  const value = rawValue.trim();
  switch (field) {
    case "name":
      if (!value) return "Inserisci il tuo nome o nickname associato al profilo.";
      return undefined;
    case "email":
      if (!value) return "Inserisci un indirizzo email a cui possiamo risponderti.";
      if (!EMAIL_REGEX.test(value)) {
        return "Inserisci un indirizzo email valido (es. nome@dominio.it).";
      }
      return undefined;
    case "subject":
      if (!value) return "Inserisci un oggetto sintetico per la richiesta.";
      return undefined;
    case "message":
      if (!value) return "Descrivi il problema o la richiesta nel messaggio.";
      if (value.length < 10) {
        return "Aggiungi qualche dettaglio in più (almeno 10 caratteri).";
      }
      return undefined;
  }
}

export function SupportTicketForm() {
  const [isPending, startTransition] = useTransition();
  const [submittedEmail, setSubmittedEmail] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [category, setCategory] = useState<string>(SUPPORT_CATEGORIES[0].value);
  const [values, setValues] = useState<Record<FieldName, string>>({
    name: "",
    email: "",
    subject: "",
    message: "",
  });
  const [edited, setEdited] = useState<Partial<Record<FieldName, boolean>>>({});
  const [errors, setErrors] = useState<FieldErrors>({});

  const nameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const subjectRef = useRef<HTMLInputElement>(null);
  const messageRef = useRef<HTMLTextAreaElement>(null);
  const successHeadingRef = useRef<HTMLHeadingElement>(null);

  function handleChange(field: FieldName, nextValue: string) {
    setValues((prev) => ({ ...prev, [field]: nextValue }));
    setEdited((prev) => ({ ...prev, [field]: true }));
    if (serverError) setServerError(null);

    // Validation timing rule: during active typing (`input`), only clear existing errors once fixed.
    if (errors[field] && !validateField(field, nextValue)) {
      setErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  }

  function handleBlur(field: FieldName) {
    if (!edited[field]) return;
    const error = validateField(field, values[field]);
    setErrors((prev) => {
      if (!error) {
        const next = { ...prev };
        delete next[field];
        return next;
      }
      return { ...prev, [field]: error };
    });
  }

  function focusFirstInvalid(nextErrors: FieldErrors) {
    if (nextErrors.name) {
      nameRef.current?.focus();
    } else if (nextErrors.email) {
      emailRef.current?.focus();
    } else if (nextErrors.subject) {
      subjectRef.current?.focus();
    } else if (nextErrors.message) {
      messageRef.current?.focus();
    }
  }

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (isPending) return;

    const fields: FieldName[] = ["name", "email", "subject", "message"];
    const nextErrors: FieldErrors = {};
    for (const field of fields) {
      const err = validateField(field, values[field]);
      if (err) nextErrors[field] = err;
    }

    if (Object.keys(nextErrors).length > 0) {
      setEdited({ name: true, email: true, subject: true, message: true });
      setErrors(nextErrors);
      focusFirstInvalid(nextErrors);
      return;
    }

    const formData = new FormData(e.currentTarget);
    const targetEmail = values.email.trim();
    setServerError(null);

    startTransition(async () => {
      const result = await sendContactEmail(formData);
      if (result.success) {
        toast.success(result.message);
        setSubmittedEmail(targetEmail);
        setValues({ name: "", email: "", subject: "", message: "" });
        setEdited({});
        setErrors({});
        requestAnimationFrame(() => {
          successHeadingRef.current?.focus();
        });
      } else {
        setServerError(result.message);
        toast.error(result.message);
      }
    });
  }

  if (submittedEmail) {
    return (
      <div
        role="status"
        aria-live="polite"
        className="rounded-xl border border-emerald-500/40 bg-guild-void/80 p-6 sm:p-7 space-y-4"
      >
        <div className="flex items-start gap-3">
          <CheckCircle2 className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" aria-hidden="true" />
          <div className="space-y-2">
            <h3
              ref={successHeadingRef}
              tabIndex={-1}
              className="font-serif text-xl font-bold text-parchment-100 outline-none"
            >
              Richiesta presa in carico dal supporto
            </h3>
            <p className="text-sm leading-6 text-parchment-200 sm:text-base">
              Il tuo messaggio è stato recapitato a{" "}
              <span className="font-mono text-brass-light">barberanddragons@gmail.com</span>. Ti
              risponderemo direttamente all&apos;indirizzo{" "}
              <strong className="font-semibold text-parchment-100">{submittedEmail}</strong>.
            </p>
          </div>
        </div>
        <div>
          <button
            type="button"
            onClick={() => setSubmittedEmail(null)}
            className={`support-touch-control inline-flex min-h-[48px] items-center justify-center rounded-lg border border-brass-base/45 bg-guild-oak px-5 py-2.5 text-sm font-semibold text-brass-light transition hover:border-brass-base hover:bg-brass-base/15 ${focusRingClass}`}
          >
            Invia un&apos;altra richiesta
          </button>
        </div>
      </div>
    );
  }

  const messageDescribedBy = errors.message
    ? "support-message-hint support-message-error"
    : "support-message-hint";

  return (
    <form
      onSubmit={handleSubmit}
      method="post"
      action="/support"
      noValidate
      aria-labelledby="modulo-supporto-heading"
      className="space-y-6"
    >
      {/* Honeypot anti-spam nascosto alle tecnologie assistive */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -left-[9999px] h-px w-px overflow-hidden opacity-0"
      >
        <label htmlFor="support-company-website">Sito web aziendale (lascia vuoto)</label>
        <input
          id="support-company-website"
          name="company_website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
        />
      </div>

      {serverError ? (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-crimson-light/60 bg-crimson-dark/50 p-4 text-sm text-parchment-100"
        >
          <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-crimson-light" aria-hidden="true" />
          <span>{serverError}</span>
        </div>
      ) : null}

      {/* 5 opzioni esclusive -> radio buttons visibili in fieldset/legend (senza list wrapper) */}
      <fieldset className="space-y-3 border-0 p-0 m-0">
        <legend className="text-sm font-semibold text-parchment-100 mb-2">
          Ambito della richiesta <span className="text-brass-light" aria-hidden="true">*</span>
        </legend>
        <div className="grid gap-2.5 sm:grid-cols-2">
          {SUPPORT_CATEGORIES.map((item) => {
            const isSelected = category === item.value;
            return (
              <div
                key={item.id}
                className={`flex items-start gap-3 rounded-lg border p-3.5 transition ${
                  isSelected
                    ? "border-brass-base bg-guild-oak/90"
                    : "border-guild-border bg-guild-void/60 hover:border-guild-border-light"
                }`}
              >
                <input
                  id={item.id}
                  type="radio"
                  name="category"
                  value={item.value}
                  checked={isSelected}
                  onChange={() => setCategory(item.value)}
                  disabled={isPending}
                  className={`mt-1 h-4 w-4 shrink-0 accent-[#c89d49] ${focusRingClass}`}
                />
                <label htmlFor={item.id} className="cursor-pointer select-none space-y-0.5 text-sm">
                  <span className="block font-semibold text-parchment-100">{item.value}</span>
                  <span className="block text-xs leading-5 text-parchment-300">{item.hint}</span>
                </label>
              </div>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-6 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5">
          <label htmlFor="support-name" className="text-sm font-semibold text-parchment-100">
            Nome o nickname <span className="text-brass-light" aria-hidden="true">*</span>
          </label>
          <input
            ref={nameRef}
            id="support-name"
            name="name"
            type="text"
            required
            maxLength={100}
            autoComplete="name"
            enterKeyHint="next"
            placeholder="Es. Marco Rossi"
            value={values.name}
            onChange={(e) => handleChange("name", e.target.value)}
            onBlur={() => handleBlur("name")}
            aria-invalid={errors.name ? true : undefined}
            aria-describedby={errors.name ? "support-name-error" : undefined}
            disabled={isPending}
            className={`support-touch-control min-h-[48px] w-full rounded-lg border bg-guild-void/80 px-3.5 py-3 text-base text-parchment-100 placeholder:text-parchment-400/70 ${
              errors.name ? "border-crimson-light" : "border-guild-border-light"
            } ${focusRingClass}`}
          />
          {errors.name ? (
            <p
              id="support-name-error"
              className="flex items-center gap-1.5 text-xs font-medium text-crimson-light"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.name}</span>
            </p>
          ) : null}
        </div>

        <div className="flex flex-col gap-1.5">
          <label htmlFor="support-email" className="text-sm font-semibold text-parchment-100">
            Email di contatto <span className="text-brass-light" aria-hidden="true">*</span>
          </label>
          <input
            ref={emailRef}
            id="support-email"
            name="email"
            type="email"
            inputMode="email"
            required
            maxLength={160}
            autoComplete="email"
            autoCorrect="off"
            autoCapitalize="none"
            spellCheck={false}
            enterKeyHint="next"
            placeholder="tua@email.it"
            value={values.email}
            onChange={(e) => handleChange("email", e.target.value)}
            onBlur={() => handleBlur("email")}
            aria-invalid={errors.email ? true : undefined}
            aria-describedby={errors.email ? "support-email-error" : undefined}
            disabled={isPending}
            className={`support-touch-control min-h-[48px] w-full rounded-lg border bg-guild-void/80 px-3.5 py-3 text-base text-parchment-100 placeholder:text-parchment-400/70 ${
              errors.email ? "border-crimson-light" : "border-guild-border-light"
            } ${focusRingClass}`}
          />
          {errors.email ? (
            <p
              id="support-email-error"
              className="flex items-center gap-1.5 text-xs font-medium text-crimson-light"
            >
              <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              <span>{errors.email}</span>
            </p>
          ) : null}
        </div>
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="support-subject" className="text-sm font-semibold text-parchment-100">
          Oggetto <span className="text-brass-light" aria-hidden="true">*</span>
        </label>
        <input
          ref={subjectRef}
          id="support-subject"
          name="subject"
          type="text"
          required
          maxLength={140}
          enterKeyHint="next"
          placeholder="Es. Problema collegamento Apple ID su iPhone"
          value={values.subject}
          onChange={(e) => handleChange("subject", e.target.value)}
          onBlur={() => handleBlur("subject")}
          aria-invalid={errors.subject ? true : undefined}
          aria-describedby={errors.subject ? "support-subject-error" : undefined}
          disabled={isPending}
          className={`support-touch-control min-h-[48px] w-full rounded-lg border bg-guild-void/80 px-3.5 py-3 text-base text-parchment-100 placeholder:text-parchment-400/70 ${
            errors.subject ? "border-crimson-light" : "border-guild-border-light"
          } ${focusRingClass}`}
        />
        {errors.subject ? (
          <p
            id="support-subject-error"
            className="flex items-center gap-1.5 text-xs font-medium text-crimson-light"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{errors.subject}</span>
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="support-message" className="text-sm font-semibold text-parchment-100">
          Descrizione dettagliata <span className="text-brass-light" aria-hidden="true">*</span>
        </label>
        <p id="support-message-hint" className="text-xs leading-5 text-parchment-300">
          Specifica se usi Sito Web, iPhone o Android e i passaggi effettuati (minimo 10 caratteri).
          Non inserire mai password, codici temporanei o token di sessione.
        </p>
        <textarea
          ref={messageRef}
          id="support-message"
          name="message"
          required
          minLength={10}
          maxLength={3000}
          rows={5}
          placeholder="Descrivi cosa stavi facendo e l'eventuale messaggio di errore..."
          value={values.message}
          onChange={(e) => handleChange("message", e.target.value)}
          onBlur={() => handleBlur("message")}
          aria-invalid={errors.message ? true : undefined}
          aria-describedby={messageDescribedBy}
          disabled={isPending}
          className={`min-h-[140px] w-full resize-y rounded-lg border bg-guild-void/80 px-3.5 py-3 text-base leading-6 text-parchment-100 placeholder:text-parchment-400/70 ${
            errors.message ? "border-crimson-light" : "border-guild-border-light"
          } ${focusRingClass}`}
        />
        {errors.message ? (
          <p
            id="support-message-error"
            className="flex items-center gap-1.5 text-xs font-medium text-crimson-light"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{errors.message}</span>
          </p>
        ) : null}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="submit"
          disabled={isPending}
          className={`btn-wax-seal support-touch-control inline-flex min-h-[48px] items-center justify-center gap-2 rounded-lg px-6 py-3 text-sm font-semibold text-parchment-100 disabled:cursor-not-allowed disabled:opacity-60 ${focusRingClass}`}
        >
          <Send className="h-4 w-4 text-brass-light" aria-hidden="true" />
          <span>{isPending ? "Invio richiesta in corso..." : "Invia richiesta al supporto"}</span>
        </button>
        <p className="text-xs leading-5 text-parchment-400">
          Le richieste di assistenza vengono conservate fino a 12 mesi per gestire eventuali seguiti.
        </p>
      </div>
    </form>
  );
}

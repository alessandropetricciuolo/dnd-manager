# Guida di stile · schermate Daggerheart

Vale per le schermate Daggerheart Web, per la proiezione e per il PDF, comprese quelle ancora da costruire. Non riguarda i percorsi D&D.

## L'idea: l'insegna e il listino

Il logo di Barber & Dragons è un'insegna da bottega: orco barbiere, forbici, pennello, d20, lettere condensate color ocra dentro una cornice a doppio filo. Le schermate ne riprendono due oggetti:

- **l'insegna**: la cornice a doppio filo con gli angoli incavati. Segna *la cosa più importante della schermata* e compare **una volta sola** (nome del personaggio nella scheda, contatore della Paura, anteprima col nome nella creazione). Non incornicia titoli che ripetono un indice né riquadri vuoti;
- **il listino** del barbiere: righe con etichetta, puntini guida e valore. Sostituisce le griglie di riquadri.

Il resto è piatto: niente scatole dentro scatole, niente ombre, niente gradienti decorativi, niente ornamenti aggiunti.

## Colori

| Nome | Valore | Uso |
|---|---|---|
| Nero bottega | `#0b0908` (`guild.void`) | fondo |
| Quercia | `#1c1815` (`guild.oak`) | superfici sollevate: moduli, riga selezionata |
| Carta | `#f5f2eb` (`parchment`) | testo; testo secondario `#cdc5b4`, terziario `#ada28d` |
| Ottone | `#c89d49` (`brass.base`), chiaro `#f1d899` | filetti, titoli, **Speranza** |
| Cremisi | `#942121` (`crimson.base`), chiaro `#e05353` | azione principale, **Paura**, danno |
| Ambra | `#fbbf24` | solo avvisi («da completare», errori di salvataggio) |

Ocra significa Speranza e cremisi significa Paura: non usarli al contrario. Il testo cremisi su nero usa il tono chiaro (contrasto).

## Caratteri

- **Cinzel** (`font-serif`, già del sito): nomi di personaggi e titoli. In maiuscoletto naturale, mai `uppercase` aggiunto.
- **Plus Jakarta Sans** (`font-sans`): tutto il testo e i controlli.
- **Big Shoulders Display** 800 (`.dh-cifra`): solo i numeri che si leggono al tavolo (tratti, difese, Paura, conti). Riprende le lettere condensate dell'insegna. Cifre tabellari.

Scala: 12 · 14 (base) · 16 · 20 · 28 · 40 · 72+ (proiezione). Testo non più largo di ~70 caratteri.

Vietati: etichette in maiuscolo spaziato, occhielli sopra i titoli, una sola parola del titolo colorata o in corsivo.

## Componenti (`src/components/daggerheart/kit.tsx`, stili in `dh.css`)

| Componente | Cosa fa |
|---|---|
| `Insegna` | cornice a doppio filo, angoli incavati. Una per schermata. |
| `Sezione` | titolo Cinzel con filetto sotto, contenuto senza scatola, azione opzionale a destra. |
| `Listino` / `Voce` | `<dl>` con etichetta, puntini guida, valore in `.dh-cifra`. |
| `Tratti` | sei tratti in un'unica fascia divisa da filetti, cifra grande; segno ◆ sui tratti segnati. |
| `Caselle` | `value` su `max` come rombi pieni/vuoti (`tono`: `neutro`, `speranza`, `paura`). Oltre 14 caselle mostra `value/max` in cifre. Sempre con testo per lettori di schermo. |
| `Contatore` | etichetta, −, `Caselle`, +. Bersagli di almeno 40×40 px. |
| `Avviso` | riga ambra con filetto a sinistra. |

Classi per i controlli: `.dh-btn` (contorno ottone), `.dh-btn-primario` (cremisi pieno), `.dh-btn-quieto` (solo testo sottolineato), `.dh-campo` (input, select, textarea).

Angoli: 2 px per controlli e superfici. Il cerchio è riservato al ritratto.

## Per schermata

- **Scheda** (si consulta al tavolo, da telefono): insegna con ritratto, nome, classe e origine; poi la fascia dei Tratti; poi il listino Difesa accanto alle risorse «In partita» a caselle; poi armi, Esperienze, privilegi, carte. Da 900 px due colonne: a sinistra i numeri, a destra i testi.
- **Elenco**: un registro di gilda, righe separate da filetti (nome in Cinzel, classe e livello sotto, assegnazione, azioni). Non una griglia di schede.
- **Creazione guidata**: è una vera sequenza, quindi i passi sono numerati. Da 900 px indice a sinistra e, a destra, l'anteprima dentro l'insegna: nome del personaggio («Senza nome» se vuoto), classe e livello, listino. È l'unica insegna della schermata; il titolo del passo è un semplice titolo di sezione. La colonna resta fissa e scorre da sola se è più alta della finestra; su telefono «Passo 3 di 7», barra a tacche e indice richiudibile. Barra Indietro/Avanti fissa in basso.
- **Regia** (si usa con una mano mentre si narra): la Paura è l'insegna, 12 caselle cremisi e cifra grande. Gli esiti dell'azione sono una tabella 2×2 (Successo/Fallimento × Speranza/Paura) più Critico. Gruppo e avversari usano `Contatore`; i conti usano `Caselle`. Le azioni distruttive sono `.dh-btn-quieto`.
- **Proiezione** (si legge da 3 metri): solo Paura (cifra ≥ 72 px e caselle) e conti pubblici, su nero pieno con cornice a insegna. Nient'altro.
- **PDF** (stampa in bianco e nero, da compilare a matita): solo nero e grigi, caratteri standard PDF (Times Bold per nome e titoli, Helvetica per il testo). Intestazione a insegna, listino a puntini per le difese, caselle a rombo per le risorse.

## Testi

Frasi semplici, maiuscola solo iniziale, verbi che dicono cosa succede («Conferma danno», «Apri la scena»). Le etichette e i messaggi esistenti restano invariati se non per chiarezza grafica.

## Qualità minima

Funziona a 375 px senza scorrimento orizzontale; focus da tastiera visibile (contorno ottone chiaro 2 px); `prefers-reduced-motion` rispettato; l'informazione non passa solo dal colore. L'unico movimento ammesso risponde a un gesto (casella che si riempie).

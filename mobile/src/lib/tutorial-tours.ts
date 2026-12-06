export type TutorialTourId =
  | 'player_home'
  | 'player_tavern'
  | 'player_sheet'
  | 'player_lore'
  | 'gm_home'
  | 'gm_regia';

export interface SpotlightRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface SpotlightHole extends SpotlightRect {
  radius: number;
}

export interface TutorialTourContextFlags {
  hasJoinedLongCampaign?: boolean;
  canAccessCharacterSheet?: boolean;
  isGmOrAdmin?: boolean;
}

export interface TutorialStepDef {
  id: string;
  targetId: string | null;
  badge: string;
  title: string;
  body: string | ((flags: TutorialTourContextFlags) => string);
  nextLabel?: string;
  padding?: number;
  borderRadius?: number;
  preferredPlacement?: 'auto' | 'top' | 'bottom';
  skipIfMissing?: boolean;
}

export interface ResolvedTutorialStep {
  id: string;
  targetId: string | null;
  badge: string;
  title: string;
  body: string;
  nextLabel?: string;
  padding: number;
  borderRadius: number;
  preferredPlacement: 'auto' | 'top' | 'bottom';
  skipIfMissing: boolean;
}

export interface TutorialPersistedState {
  version: number;
  completed: Partial<Record<TutorialTourId, string>>;
}

export interface TutorialStorageAdapter {
  getItem(key: string): Promise<string | null>;
  setItem(key: string, value: string): Promise<void>;
  removeItem(key: string): Promise<void>;
}

export const TUTORIAL_STORAGE_VERSION = 1;

export const ALL_TUTORIAL_TOUR_IDS: readonly TutorialTourId[] = [
  'player_home',
  'player_tavern',
  'player_sheet',
  'player_lore',
  'gm_home',
  'gm_regia',
];

export function tutorialStorageKeyFor(userId: string): string {
  const safeUserId = String(userId || 'anonymous').replace(/[^a-zA-Z0-9._-]/g, '_');
  return `bd_mobile_tutorial_v${TUTORIAL_STORAGE_VERSION}_${safeUserId}`;
}

export function createEmptyTutorialState(): TutorialPersistedState {
  return {
    version: TUTORIAL_STORAGE_VERSION,
    completed: {},
  };
}

export function parseTutorialState(raw: string | null): TutorialPersistedState {
  if (!raw) return createEmptyTutorialState();
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return createEmptyTutorialState();
    }
    const obj = parsed as { version?: unknown; completed?: unknown };
    if (obj.version !== TUTORIAL_STORAGE_VERSION) {
      return createEmptyTutorialState();
    }
    const completed: Partial<Record<TutorialTourId, string>> = {};
    if (obj.completed && typeof obj.completed === 'object') {
      const record = obj.completed as Record<string, unknown>;
      for (const tourId of ALL_TUTORIAL_TOUR_IDS) {
        const val = record[tourId];
        if (typeof val === 'string' && val.length > 0) {
          completed[tourId] = val;
        }
      }
    }
    return {
      version: TUTORIAL_STORAGE_VERSION,
      completed,
    };
  } catch {
    return createEmptyTutorialState();
  }
}

export async function loadTutorialState(
  storage: TutorialStorageAdapter,
  userId: string
): Promise<TutorialPersistedState> {
  try {
    const raw = await storage.getItem(tutorialStorageKeyFor(userId));
    return parseTutorialState(raw);
  } catch {
    return createEmptyTutorialState();
  }
}

export async function markTourCompleted(
  storage: TutorialStorageAdapter,
  userId: string,
  tourId: TutorialTourId,
  nowIso: string = new Date().toISOString()
): Promise<TutorialPersistedState> {
  const current = await loadTutorialState(storage, userId);
  const next: TutorialPersistedState = {
    version: TUTORIAL_STORAGE_VERSION,
    completed: {
      ...current.completed,
      [tourId]: nowIso,
    },
  };
  await storage.setItem(tutorialStorageKeyFor(userId), JSON.stringify(next));
  return next;
}

export async function resetTutorialState(
  storage: TutorialStorageAdapter,
  userId: string
): Promise<TutorialPersistedState> {
  await storage.removeItem(tutorialStorageKeyFor(userId));
  return createEmptyTutorialState();
}

export function shouldAutoStartTour(params: {
  tourId: TutorialTourId;
  state: TutorialPersistedState;
  stateLoaded: boolean;
  hasActiveTour: boolean;
  isScreenFocused: boolean;
  isReviewAccount: boolean;
  hasPendingNotification: boolean;
  hasOpenModal: boolean;
  isReady: boolean;
}): boolean {
  if (!params.stateLoaded) return false;
  if (params.hasActiveTour) return false;
  if (!params.isScreenFocused) return false;
  if (params.isReviewAccount) return false;
  if (params.hasPendingNotification) return false;
  if (params.hasOpenModal) return false;
  if (!params.isReady) return false;
  if (params.state.completed[params.tourId]) return false;
  return true;
}

export const TUTORIAL_TOURS: Record<TutorialTourId, TutorialStepDef[]> = {
  player_home: [
    {
      id: 'welcome',
      targetId: null,
      badge: 'BENVENUTO',
      title: 'Benvenuto su Barber & Dragons',
      body: 'Ti mostriamo in 30 secondi dove prenotare i tavoli, consultare il tuo PG e usare gli strumenti della Gilda. Puoi saltare in qualsiasi momento.',
      nextLabel: 'Inizia il tour',
    },
    {
      id: 'next_session',
      targetId: 'player_home.next_session',
      badge: 'SESSIONI',
      title: 'La tua prossima serata al tavolo',
      body: 'Qui vedi subito la prossima sessione confermata, il Master assegnato e il conto alla rovescia. Tocca «Tutti i Tavoli» o il calendario per prenotare o disdire.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'campaigns',
      targetId: 'player_home.campaigns',
      badge: 'CAMPAGNE',
      title: 'Cambia campagna e leggi la Guida',
      body: (flags) =>
        flags.hasJoinedLongCampaign
          ? 'Tocca una card per selezionare la campagna attiva. Nelle campagne Long come Eldaria si sbloccano anche Diario & Lore, Mappe e la Taverna del tuo eroe.'
          : 'Tocca una card per esplorare One Shot, Quest, Tornei o campagne Long. Quando entri in una campagna Long si sbloccano anche Diario & Lore e la Taverna.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'tabs',
      targetId: 'player_tab_bar',
      badge: 'NAVIGAZIONE',
      title: 'Tutto a portata di pollice',
      body: (flags) => {
        if (flags.hasJoinedLongCampaign) {
          return 'Dalla barra in basso accedi a Scheda PG, Diario & Lore, Taverna e Sussurri segreti col GM. I tab visibili si adattano automaticamente alle tue campagne.';
        }
        if (flags.canAccessCharacterSheet) {
          return 'Nelle One Shot e Quest la barra mostra Home, Scheda PG e Whisper per scrivere in privato al GM.';
        }
        return 'Da qui ti sposti tra la Plancia Home e Whisper per scrivere in privato al Game Master. Quando ti iscrivi a un tavolo si sblocca anche la Scheda PG.';
      },
      padding: 4,
      borderRadius: 12,
      preferredPlacement: 'top',
    },
    {
      id: 'profile',
      targetId: 'player_home.header_profile',
      badge: 'PROFILO & AIUTO',
      title: 'Notifiche, profilo e rilancio guida',
      body: 'Da «Profilo» gestisci le notifiche push (Sessioni, Whisper e Bisogni del PG), cambi vista se sei anche GM e puoi ripetere questa guida quando vuoi.',
      padding: 6,
      borderRadius: 11,
      nextLabel: 'Ho capito!',
      preferredPlacement: 'bottom',
    },
  ],

  player_tavern: [
    {
      id: 'bars',
      targetId: 'player_tavern.bars',
      badge: 'TAVERNA · 1',
      title: 'Tocca le barre per i minigiochi',
      body: 'Ogni barra apre un minigioco dedicato (pentola, dadi 2d6, fuoco e pulizia) per ottenere bonus più alti e sbloccare trofei. Il simbolo ▶ indica che il premio è pronto.',
      padding: 6,
      borderRadius: 14,
      preferredPlacement: 'bottom',
    },
    {
      id: 'fame',
      targetId: 'player_tavern.fame',
      badge: 'TAVERNA · 2',
      title: 'Scala la Fama della Taverna',
      body: 'Ogni azione di cura accumula punti nella classifica permanente della campagna e sblocca cosmetici e trofei da esporre in stanza.',
      padding: 6,
      borderRadius: 14,
      preferredPlacement: 'bottom',
    },
    {
      id: 'stage',
      targetId: 'player_tavern.stage',
      badge: 'TAVERNA · 3',
      title: 'Personalizza eroe con Specchio e Baule',
      body: 'Tocca lo Specchio per volto e capelli, il Baule per abiti e oggetti sbloccati, oppure tocca il tuo eroe per fargli un saluto rapido.',
      padding: 5,
      borderRadius: 16,
    },
    {
      id: 'deck',
      targetId: 'player_tavern.deck',
      badge: 'TAVERNA · 4',
      title: 'Azioni rapide e sfida al Locandiere',
      body: 'Usa questi tasti per cure veloci quotidiane oppure sfida il Locandiere a dadi 2d6 con «Gioca» per conquistare il Dado d’Ottone.',
      padding: 6,
      borderRadius: 14,
      nextLabel: 'Inizia a giocare!',
      preferredPlacement: 'top',
    },
  ],

  player_sheet: [
    {
      id: 'header',
      targetId: 'player_sheet.header',
      badge: 'SCHEDA PG · 1',
      title: 'Ritratto e regole rapide D&D 5e',
      body: 'Tocca il ritratto per il dossier completo e tocca i badge con ⓘ (razza, classe, sottoclasse) per leggere subito privilegi e tratti regolistici.',
      padding: 6,
      borderRadius: 14,
      preferredPlacement: 'bottom',
    },
    {
      id: 'subtabs',
      targetId: 'player_sheet.subtabs',
      badge: 'SCHEDA PG · 2',
      title: 'Cinque sezioni sempre in ordine',
      body: 'Spostati tra Combattimento, Statistiche, Incantesimi, Privilegi e Inventario senza perdere mai l’intestazione del tuo eroe.',
      padding: 5,
      borderRadius: 14,
    },
    {
      id: 'vitals',
      targetId: 'player_sheet.vitals',
      badge: 'SCHEDA PG · 3',
      title: 'Aggiorna PF e risorse al tavolo',
      body: 'Nelle campagne Long puoi modificare PF, slot, riposi e zaino direttamente qui. Durante una Sessione Live i vitali si sincronizzano in tempo reale dal GM Screen.',
      padding: 6,
      borderRadius: 14,
      nextLabel: 'Perfetto!',
    },
  ],

  player_lore: [
    {
      id: 'subtabs',
      targetId: 'player_lore.subtabs',
      badge: 'DIARIO & LORE · 1',
      title: 'Wiki, Mappe, Missioni e Party',
      body: 'Passa rapidamente tra le schede Wiki, le mappe navigabili con zoom, la Bacheca Missioni con Classifica Gilde e i compagni del tuo Party.',
      padding: 5,
      borderRadius: 14,
      preferredPlacement: 'bottom',
    },
    {
      id: 'search',
      targetId: 'player_lore.search',
      badge: 'DIARIO & LORE · 2',
      title: 'Cerca e filtra per categoria',
      body: 'Cerca PNG, luoghi, mostri o cronaca per nome e filtra per tipologia o missione collegata.',
      padding: 6,
      borderRadius: 12,
      skipIfMissing: true,
    },
    {
      id: 'campaign',
      targetId: 'player_lore.campaign',
      badge: 'DIARIO & LORE · 3',
      title: 'Cambia campagna Long e note locali',
      body: 'Da qui cambi campagna Long attiva. Nella tab Party puoi inoltre salvare appunti privati locali sui tuoi compagni d’avventura.',
      padding: 6,
      borderRadius: 12,
      nextLabel: 'Ho capito!',
      preferredPlacement: 'bottom',
    },
  ],

  gm_home: [
    {
      id: 'welcome',
      targetId: null,
      badge: 'BENVENUTO MASTER',
      title: 'Benvenuto nella Plancia Master',
      body: 'Una panoramica rapida di 30 secondi sugli strumenti GM dell’app: gestione campagne, calendario tavoli, Regia Live, Wiki anti-spoiler e Sussurri.',
      nextLabel: 'Inizia il tour',
    },
    {
      id: 'mode',
      targetId: 'gm_home.mode_switcher',
      badge: 'MODALITÀ',
      title: 'Passa tra Regia GM e Vista Giocatore',
      body: 'Usa questo selettore (anche dal Profilo) per passare subito tra gli strumenti Master e la vista Giocatore.',
      padding: 6,
      borderRadius: 12,
      skipIfMissing: true,
    },
    {
      id: 'calendar',
      targetId: 'gm_home.calendar',
      badge: 'TAVOLI',
      title: 'Calendario e gestione sessioni',
      body: 'Consulta tutte le sessioni della Gilda, apri l’elenco iscritti di ogni tavolo o crea nuove sessioni direttamente dal calendario.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'tabs',
      targetId: 'gm_tab_bar',
      badge: 'NAVIGAZIONE GM',
      title: 'Cinque console sempre pronte',
      body: 'Home, Campagna (membri, PG e sblocchi), Regia (iniziativa, QR PC e audio), Wiki multi-campagna anti-spoiler e Whispers filtrati per tavolo.',
      padding: 4,
      borderRadius: 12,
      preferredPlacement: 'top',
    },
    {
      id: 'profile',
      targetId: 'gm_home.header_profile',
      badge: 'PROFILO MASTER',
      title: 'Presenze, XP e rilancio guida',
      body: 'Dal Profilo accedi al Registro Presenze & XP, gestisci le notifiche push e puoi ripetere questa guida interattiva in qualsiasi momento.',
      padding: 6,
      borderRadius: 11,
      nextLabel: 'Pronto!',
      preferredPlacement: 'bottom',
    },
  ],

  gm_regia: [
    {
      id: 'qr',
      targetId: 'gm_regia.qr',
      badge: 'REGIA GM · 1',
      title: 'Abbina il telefono al GM Screen PC',
      body: 'Scansiona il QR dal GM Screen 2.0 per trasformare il telefono in telecomando live. Senza QR puoi comunque gestire l’iniziativa in locale.',
      padding: 6,
      borderRadius: 14,
      preferredPlacement: 'bottom',
    },
    {
      id: 'submode',
      targetId: 'gm_regia.submode',
      badge: 'REGIA GM · 2',
      title: 'Passa da Iniziativa a Tavolo & Party',
      body: 'In «Iniziativa» gestisci scontri e turni; in «Tavolo & Party» controlli gli iscritti della sessione attiva, i dossier dei PG e apri Presenze & XP.',
      padding: 5,
      borderRadius: 14,
      preferredPlacement: 'bottom',
    },
    {
      id: 'round',
      targetId: 'gm_regia.round',
      badge: 'REGIA GM · 3',
      title: 'Avanza i turni sopra la piega',
      body: 'I comandi Round e Turno restano sempre in alto. Tocca un combattente per modificare PF, condizioni o concentrazione.',
      padding: 6,
      borderRadius: 14,
    },
    {
      id: 'dock',
      targetId: 'gm_regia.dock',
      badge: 'REGIA GM · 4',
      title: 'Dettatura vocale, SFX e mostri Wiki',
      body: 'Dal dock inferiore detti comandi al GM Screen (con anteprima e conferma), lanci suoni da Audio Forge o aggiungi mostri dalla Wiki.',
      padding: 6,
      borderRadius: 14,
      nextLabel: 'Pronto a masterare!',
      preferredPlacement: 'top',
    },
  ],
};

export function resolveStepBody(
  step: TutorialStepDef,
  flags: TutorialTourContextFlags = {}
): string {
  return typeof step.body === 'function' ? step.body(flags) : step.body;
}

export function resolveTourSteps(
  tourId: TutorialTourId,
  registeredTargetIds: ReadonlySet<string>,
  flags: TutorialTourContextFlags = {}
): ResolvedTutorialStep[] {
  const defs = TUTORIAL_TOURS[tourId] ?? [];
  return defs
    .filter((step) => {
      if (step.skipIfMissing && step.targetId && !registeredTargetIds.has(step.targetId)) {
        return false;
      }
      return true;
    })
    .map((step) => ({
      id: step.id,
      targetId: step.targetId,
      badge: step.badge,
      title: step.title,
      body: resolveStepBody(step, flags),
      nextLabel: step.nextLabel,
      padding: step.padding ?? 6,
      borderRadius: step.borderRadius ?? 14,
      preferredPlacement: step.preferredPlacement ?? 'auto',
      skipIfMissing: Boolean(step.skipIfMissing),
    }));
}

export function buildSpotlightSvgPath(
  viewportWidth: number,
  viewportHeight: number,
  hole: SpotlightHole | null
): string {
  const W = Math.max(1, Math.round(viewportWidth));
  const H = Math.max(1, Math.round(viewportHeight));
  const outer = `M0 0 H${W} V${H} H0 Z`;
  if (!hole || hole.width <= 0 || hole.height <= 0) {
    return outer;
  }

  const x = Math.max(0, Math.min(W - 1, hole.x));
  const y = Math.max(0, Math.min(H - 1, hole.y));
  const w = Math.max(1, Math.min(W - x, hole.width));
  const h = Math.max(1, Math.min(H - y, hole.height));
  const rr = Math.max(0, Math.min(hole.radius, w / 2, h / 2));

  if (rr <= 0.5) {
    return `${outer} M${x} ${y} H${x + w} V${y + h} H${x} Z`;
  }

  const inner = [
    `M${x + rr} ${y}`,
    `H${x + w - rr}`,
    `A${rr} ${rr} 0 0 1 ${x + w} ${y + rr}`,
    `V${y + h - rr}`,
    `A${rr} ${rr} 0 0 1 ${x + w - rr} ${y + h}`,
    `H${x + rr}`,
    `A${rr} ${rr} 0 0 1 ${x} ${y + h - rr}`,
    `V${y + rr}`,
    `A${rr} ${rr} 0 0 1 ${x + rr} ${y}`,
    'Z',
  ].join(' ');

  return `${outer} ${inner}`;
}

export function computeTooltipPlacement(params: {
  viewportWidth: number;
  viewportHeight: number;
  safeTop: number;
  safeBottom: number;
  hole: SpotlightHole | null;
  cardHeight: number;
  horizontalMargin?: number;
  gap?: number;
  preferredPlacement?: 'auto' | 'top' | 'bottom';
}): {
  top: number;
  placement: 'center' | 'top' | 'bottom';
  arrowLeft: number | null;
} {
  const {
    viewportWidth,
    viewportHeight,
    safeTop,
    safeBottom,
    hole,
    cardHeight,
    horizontalMargin = 14,
    gap = 14,
    preferredPlacement = 'auto',
  } = params;

  const minTop = safeTop + 12;
  const maxTop = Math.max(minTop, viewportHeight - safeBottom - cardHeight - 14);

  if (!hole || hole.width <= 0 || hole.height <= 0) {
    const centered = Math.round((viewportHeight - cardHeight) / 2);
    return {
      top: Math.max(minTop, Math.min(maxTop, centered)),
      placement: 'center',
      arrowLeft: null,
    };
  }

  const spaceAbove = hole.y - minTop - gap;
  const spaceBelow = viewportHeight - safeBottom - 14 - (hole.y + hole.height + gap);

  let useTop: boolean;
  if (preferredPlacement === 'top') {
    useTop = spaceAbove >= Math.min(cardHeight, 130) || spaceAbove > spaceBelow;
  } else if (preferredPlacement === 'bottom') {
    useTop = !(spaceBelow >= Math.min(cardHeight, 130) || spaceBelow >= spaceAbove);
  } else {
    const centerY = hole.y + hole.height / 2;
    const prefersTop = centerY > viewportHeight * 0.52;
    if (prefersTop) {
      useTop = spaceAbove >= cardHeight || spaceAbove >= spaceBelow;
    } else {
      useTop = !(spaceBelow >= cardHeight || spaceBelow >= spaceAbove);
    }
  }

  const rawTop = useTop ? hole.y - cardHeight - gap : hole.y + hole.height + gap;
  const clampedTop = Math.round(Math.max(minTop, Math.min(maxTop, rawTop)));

  const cardWidth = Math.max(120, viewportWidth - horizontalMargin * 2);
  const targetCenterX = hole.x + hole.width / 2;
  const rawArrowLeft = targetCenterX - horizontalMargin - 7;
  const arrowLeft = Math.round(Math.max(18, Math.min(cardWidth - 32, rawArrowLeft)));

  return {
    top: clampedTop,
    placement: useTop ? 'top' : 'bottom',
    arrowLeft,
  };
}

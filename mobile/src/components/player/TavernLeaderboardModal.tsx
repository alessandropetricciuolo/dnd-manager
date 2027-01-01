import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { RefreshCw, X } from 'lucide-react-native';
import { supabase } from '../../api/supabase';
import { formatPoints, parseLeaderboardEntries, type LeaderboardEntry } from '../../lib/tavern-leaderboard';
import { getDragonBannerStars } from '../../lib/tavern-rewards';
import { colors } from '../../theme/colors';
import { TavernPodium } from './TavernPodium';

const POLL_MS = 15000;
const TIMEOUT_MS = 10000;
const UNAVAILABLE = 'La classifica non è disponibile per questa campagna.';
const LOAD_FAILED = 'Impossibile caricare la classifica. Riprova.';
const SIGNED_OUT = 'Accedi di nuovo per vedere la classifica.';

type Board = {
  campaignId: string;
  /** `null` until the first successful response. */
  entries: LeaderboardEntry[] | null;
  /** Why the latest request failed, if it did. */
  error: string | null;
};

class LeaderboardError extends Error {
  constructor(message: string, readonly unavailable = false) {
    super(message);
  }
}

async function requestLeaderboard(campaignId: string, signal: AbortSignal): Promise<LeaderboardEntry[]> {
  const { data } = await supabase.auth.getSession();
  const token = data.session?.access_token;
  if (!token) throw new LeaderboardError(SIGNED_OUT);
  const baseUrl = (process.env.EXPO_PUBLIC_WEB_APP_URL || 'https://barberanddragons.com').replace(/\/$/, '');
  const response = await fetch(
    `${baseUrl}/api/mobile/campaigns/${encodeURIComponent(campaignId)}/tavern-leaderboard`,
    { headers: { Authorization: `Bearer ${token}` }, signal }
  );
  if (response.status === 403 || response.status === 404) throw new LeaderboardError(UNAVAILABLE, true);
  const payload = await response.json().catch(() => null);
  if (!response.ok || !Array.isArray(payload?.entries)) throw new LeaderboardError(LOAD_FAILED);
  return parseLeaderboardEntries(payload);
}

/** Loads on open, then every 15 seconds while the app is active, one request at a time. */
function useLiveLeaderboard(visible: boolean, campaignId: string) {
  const [board, setBoard] = useState<Board>({ campaignId, entries: null, error: null });
  const [refreshing, setRefreshing] = useState(false);
  const requestVersion = useRef(0);
  const refreshRef = useRef<() => void>(() => {});

  useEffect(() => {
    if (!visible || !campaignId) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let controller: AbortController | undefined;
    let unavailable = false;
    const paused = () => AppState.currentState === 'background' || AppState.currentState === 'inactive';

    const stop = () => {
      requestVersion.current += 1;
      if (timer) clearTimeout(timer);
      controller?.abort();
      setRefreshing(false);
    };

    const load = async () => {
      stop();
      const version = requestVersion.current;
      const request = new AbortController();
      controller = request;
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        // The race also covers a session lookup that never settles.
        const entries = await Promise.race([
          requestLeaderboard(campaignId, request.signal),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => {
              request.abort();
              reject(new LeaderboardError(LOAD_FAILED));
            }, TIMEOUT_MS);
          }),
        ]);
        if (version !== requestVersion.current) return;
        setBoard({ campaignId, entries, error: null });
      } catch (err) {
        if (version !== requestVersion.current) return;
        const failure = err instanceof LeaderboardError ? err : new LeaderboardError(LOAD_FAILED);
        unavailable = failure.unavailable;
        setBoard((previous) => ({
          campaignId,
          entries: failure.unavailable || previous.campaignId !== campaignId ? null : previous.entries,
          error: failure.message,
        }));
      } finally {
        if (timeout) clearTimeout(timeout);
      }
      if (version !== requestVersion.current) return;
      setRefreshing(false);
      if (!unavailable && !paused()) timer = setTimeout(() => void load(), POLL_MS);
    };

    refreshRef.current = () => {
      unavailable = false;
      setBoard((previous) => (previous.entries ? previous : { campaignId, entries: null, error: null }));
      void load();
      setRefreshing(true);
    };

    setBoard({ campaignId, entries: null, error: null });
    if (!paused()) void load();
    const subscription = AppState.addEventListener('change', (state) => {
      if (state !== 'active') stop();
      else if (!unavailable) void load();
    });

    return () => {
      subscription.remove();
      stop();
      refreshRef.current = () => {};
    };
  }, [visible, campaignId]);

  const current: Board = board.campaignId === campaignId ? board : { campaignId, entries: null, error: null };
  const refresh = useCallback(() => refreshRef.current(), []);
  return { ...current, refreshing, refresh };
}

type Props = {
  visible: boolean;
  campaignId: string;
  campaignName: string;
  myCharacterId: string | null;
  onRequestClose: () => void;
};

export const TavernLeaderboardModal: React.FC<Props> = ({
  visible,
  campaignId,
  campaignName,
  myCharacterId,
  onRequestClose,
}) => {
  const insets = useSafeAreaInsets();
  // Keeps the content in place while the sheet slides away.
  const shown = useRef({ campaignId, campaignName, myCharacterId });
  if (visible) shown.current = { campaignId, campaignName, myCharacterId };

  const { entries, error, refreshing, refresh } = useLiveLeaderboard(visible, shown.current.campaignId);

  const myEntry =
    entries?.find((entry) => entry.characterId === shown.current.myCharacterId) ??
    entries?.find((entry) => entry.isMe);
  const myId = myEntry?.characterId ?? null;
  const rest = entries?.slice(3) ?? [];
  const myRow = rest.find((entry) => entry.characterId === myId);

  // The own row is pinned to the bottom while it is not fully inside the list.
  const viewport = useRef({ offset: 0, height: 0 });
  const rows = useRef(new Map<string, { y: number; height: number }>());
  const myRowId = useRef<string | null>(null);
  myRowId.current = myRow?.characterId ?? null;
  const [pinned, setPinned] = useState(false);
  const updatePinned = useCallback(() => {
    const row = myRowId.current ? rows.current.get(myRowId.current) : undefined;
    const { offset, height } = viewport.current;
    setPinned(!!row && height > 0 && (row.y < offset - 4 || row.y + row.height > offset + height + 4));
  }, []);
  useEffect(updatePinned, [entries, myId, updatePinned]);
  const hasList = !!entries?.length;
  useEffect(() => {
    if (hasList) return;
    viewport.current = { offset: 0, height: 0 };
    rows.current.clear();
  }, [hasList]);

  return (
    <Modal
      visible={visible}
      transparent
      statusBarTranslucent
      navigationBarTranslucent
      animationType="slide"
      onRequestClose={onRequestClose}
    >
      <View style={[styles.backdrop, { paddingTop: insets.top + 8 }]}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.titleBox}>
              <Text style={styles.title} accessibilityRole="header">Classifica della Taverna</Text>
              {!!shown.current.campaignName && (
                <Text style={styles.campaign} numberOfLines={1}>{shown.current.campaignName}</Text>
              )}
            </View>
            <TouchableOpacity onPress={refresh} accessibilityRole="button" accessibilityLabel="Aggiorna classifica" style={styles.iconButton}>
              {refreshing ? (
                <ActivityIndicator size="small" color={colors.brassLight} />
              ) : (
                <RefreshCw size={18} color={colors.brassLight} />
              )}
            </TouchableOpacity>
            <TouchableOpacity onPress={onRequestClose} accessibilityRole="button" accessibilityLabel="Chiudi classifica" style={styles.iconButton}>
              <X size={20} color={colors.brassLight} />
            </TouchableOpacity>
          </View>

          {entries && error && (
            <Text style={styles.notice} accessibilityLiveRegion="polite">
              Aggiornamento non riuscito. Riproviamo tra poco.
            </Text>
          )}

          {!entries && !error ? (
            <View style={styles.stateBox} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.brassLight} accessibilityLabel="Caricamento classifica" />
              <Text style={styles.stateText}>La sala si sta riempiendo…</Text>
            </View>
          ) : !entries ? (
            <View style={styles.stateBox} accessibilityLiveRegion="polite">
              <Text style={styles.errorText}>{error}</Text>
              <TouchableOpacity onPress={refresh} accessibilityRole="button" style={styles.retryButton}>
                <Text style={styles.retry}>Riprova</Text>
              </TouchableOpacity>
            </View>
          ) : entries.length === 0 ? (
            <View style={styles.stateBox}>
              <Text style={styles.stateText}>Nessun punteggio ancora. La prima visita può iniziare la classifica.</Text>
            </View>
          ) : (
            <>
              <TavernPodium entries={entries.slice(0, 3)} myCharacterId={myId} />
              <View style={styles.listArea}>
                <ScrollView
                  contentContainerStyle={[styles.listContents, { paddingBottom: 12 + (myRow ? 72 + insets.bottom : insets.bottom) }]}
                  scrollEventThrottle={32}
                  onScroll={(event) => {
                    viewport.current.offset = event.nativeEvent.contentOffset.y;
                    updatePinned();
                  }}
                  onLayout={(event) => {
                    viewport.current.height = event.nativeEvent.layout.height;
                    updatePinned();
                  }}
                >
                  {rest.map((entry) => {
                    const stars = getDragonBannerStars(entry.score);
                    const mine = entry.characterId === myId;
                    const starsLabel = !stars ? '' : stars === 1 ? ', Una stella sullo stendardo' : `, ${stars} stelle sullo stendardo`;
                    return (
                      <View
                        key={entry.characterId}
                        style={styles.row}
                        accessible
                        accessibilityLabel={`Posizione ${entry.rank}, ${entry.characterName}${mine ? ', il tuo PG' : ''}, ${formatPoints(entry.score)} punti${starsLabel}`}
                        onLayout={(event) => {
                          const { y, height } = event.nativeEvent.layout;
                          rows.current.set(entry.characterId, { y, height });
                          updatePinned();
                        }}
                      >
                        <Text style={[styles.rank, mine && styles.mine]}>{entry.rank}</Text>
                        <Text style={[styles.name, mine && styles.mine]} numberOfLines={1}>{entry.characterName}</Text>
                        {!!stars && <Text style={styles.stars}>★ {formatPoints(stars)}</Text>}
                        <Text style={styles.score}>{formatPoints(entry.score)}</Text>
                      </View>
                    );
                  })}
                </ScrollView>
              </View>
              {pinned && myRow && (
                <View
                  style={[styles.pinned, { paddingBottom: Math.max(18, insets.bottom) }]}
                  accessible
                  accessibilityLabel={`Il tuo PG: posizione ${myRow.rank}, ${myRow.characterName}, ${formatPoints(myRow.score)} punti`}
                >
                  <Text style={styles.pinnedRank}>{myRow.rank}</Text>
                  <View style={styles.pinnedCopy}>
                    <Text style={styles.pinnedName} numberOfLines={1}>{myRow.characterName}</Text>
                    <Text style={styles.pinnedHint}>Il tuo PG</Text>
                  </View>
                  <Text style={styles.pinnedScore}>{formatPoints(myRow.score)}</Text>
                </View>
              )}
            </>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.72)' },
  sheet: { flex: 1, backgroundColor: colors.stone, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingTop: 16, paddingBottom: 12, paddingLeft: 20, paddingRight: 16 },
  titleBox: { flex: 1, minWidth: 0 },
  title: { color: colors.parchmentLight, fontSize: 20, lineHeight: 24, fontWeight: '700' },
  campaign: { color: colors.parchmentMuted, fontSize: 13 },
  iconButton: { width: 44, height: 44, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.stoneHighlight },
  notice: { color: colors.brassLight, fontSize: 13, paddingHorizontal: 20, paddingBottom: 8 },
  stateBox: { minHeight: 180, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 12 },
  stateText: { color: colors.parchmentMuted, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  errorText: { color: colors.parchmentLight, fontSize: 14, lineHeight: 20, textAlign: 'center' },
  retryButton: { minHeight: 44, minWidth: 88, alignItems: 'center', justifyContent: 'center' },
  retry: { color: colors.brassLight, fontSize: 15, fontWeight: '700' },
  listArea: { flex: 1 },
  listContents: { paddingHorizontal: 16, paddingTop: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 48, borderBottomWidth: 1, borderBottomColor: colors.stoneHighlight },
  rank: { width: 28, color: colors.parchmentMuted, fontSize: 15, fontWeight: '600', fontVariant: ['tabular-nums'] },
  name: { flex: 1, color: colors.parchmentLight, fontSize: 15, fontWeight: '500' },
  mine: { color: colors.brassLight, fontWeight: '700' },
  stars: { color: colors.brassLight, fontSize: 12 },
  score: { color: colors.parchmentLight, fontSize: 15, fontVariant: ['tabular-nums'] },
  pinned: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 8,
    paddingHorizontal: 20,
    backgroundColor: '#2C2114',
    borderTopWidth: 2,
    borderTopColor: colors.brassBase,
  },
  pinnedRank: { width: 28, color: colors.brassLight, fontSize: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  pinnedCopy: { flex: 1, minWidth: 0 },
  pinnedName: { color: colors.parchmentLight, fontSize: 15, fontWeight: '700' },
  pinnedHint: { color: colors.parchmentMuted, fontSize: 12 },
  pinnedScore: { color: colors.parchmentLight, fontSize: 15, fontWeight: '700', fontVariant: ['tabular-nums'] },
});

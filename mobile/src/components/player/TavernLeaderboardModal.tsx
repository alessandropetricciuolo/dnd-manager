import { getDragonBannerStars } from '../../lib/tavern-rewards';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Modal, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Medal, RefreshCw, X } from 'lucide-react-native';
import { supabase } from '../../api/supabase';
import { colors } from '../../theme/colors';

type LeaderboardEntry = {
  rank: number;
  characterId: string;
  characterName: string;
  score: number;
  isMe: boolean;
};

type Props = {
  visible: boolean;
  campaignId: string;
  myCharacterId: string;
  onRequestClose: () => void;
};

export const TavernLeaderboardModal: React.FC<Props> = ({ visible, campaignId, myCharacterId, onRequestClose }) => {
  const [entries, setEntries] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestVersion = useRef(0);

  const loadLeaderboard = useCallback(async () => {
    const requestId = ++requestVersion.current;
    setLoading(true);
    setError(null);
    try {
      const { data } = await supabase.auth.getSession();
      if (requestId !== requestVersion.current) return;
      const token = data.session?.access_token;
      if (!token) throw new Error('Accedi di nuovo per vedere la classifica.');
      const baseUrl = (process.env.EXPO_PUBLIC_WEB_APP_URL || 'https://barberanddragons.com').replace(/\/$/, '');
      const response = await fetch(
        `${baseUrl}/api/mobile/campaigns/${encodeURIComponent(campaignId)}/tavern-leaderboard`,
        { headers: { Authorization: `Bearer ${token}` } }
      );
      const payload = await response.json().catch(() => null);
      if (requestId !== requestVersion.current) return;
      if (!response.ok || !Array.isArray(payload?.entries)) {
        throw new Error(response.status === 403 ? 'La classifica non è disponibile per questa campagna.' : 'Impossibile caricare la classifica. Riprova.');
      }
      setEntries(payload.entries.filter((entry: unknown): entry is LeaderboardEntry => {
        if (!entry || typeof entry !== 'object') return false;
        const row = entry as Record<string, unknown>;
        return Number.isInteger(row.rank) && typeof row.characterId === 'string' && typeof row.characterName === 'string' && Number.isInteger(row.score) && typeof row.isMe === 'boolean';
      }));
    } catch (err) {
      if (requestId === requestVersion.current) {
        setError(err instanceof Error ? err.message : 'Impossibile caricare la classifica.');
      }
    } finally {
      if (requestId === requestVersion.current) setLoading(false);
    }
  }, [campaignId]);

  useEffect(() => {
    setEntries([]);
    setError(null);
    if (visible && campaignId) void loadLeaderboard();
    return () => { requestVersion.current += 1; };
  }, [visible, campaignId, myCharacterId, loadLeaderboard]);

  const myEntry = entries.find((entry) => entry.characterId === myCharacterId) ?? entries.find((entry) => entry.isMe);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onRequestClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheet}>
          <View style={styles.header}>
            <View style={styles.titleRow}>
              <Medal size={19} color={colors.brassLight} />
              <Text style={styles.title} numberOfLines={1}>CLASSIFICA DELLA TAVERNA</Text>
            </View>
            <View style={styles.actions}>
              <TouchableOpacity onPress={() => void loadLeaderboard()} accessibilityRole="button" accessibilityLabel="Aggiorna classifica" style={styles.iconButton}>
                <RefreshCw size={16} color={colors.brassLight} />
              </TouchableOpacity>
              <TouchableOpacity onPress={onRequestClose} accessibilityRole="button" accessibilityLabel="Chiudi classifica" style={styles.iconButton}>
                <X size={18} color={colors.parchmentMuted} />
              </TouchableOpacity>
            </View>
          </View>

          {myEntry && (
            <View style={styles.myRank} accessibilityLiveRegion="polite">
              <Text style={styles.myRankLabel}>IL TUO PG</Text>
              <Text style={styles.myRankValue}>#{myEntry.rank} · {myEntry.score.toLocaleString('it-IT')} punti</Text>
            </View>
          )}

          {loading && entries.length === 0 ? (
            <View style={styles.stateBox} accessibilityLiveRegion="polite">
              <ActivityIndicator color={colors.brassLight} accessibilityLabel="Caricamento classifica" />
              <Text style={styles.stateText}>La sala si sta riempiendo…</Text>
            </View>
          ) : error ? (
            <View style={styles.stateBox}><Text style={styles.errorText}>{error}</Text><TouchableOpacity onPress={() => void loadLeaderboard()} accessibilityRole="button"><Text style={styles.retry}>Riprova</Text></TouchableOpacity></View>
          ) : entries.length === 0 ? (
            <View style={styles.stateBox}><Text style={styles.stateText}>Nessun punteggio ancora. La prima visita può iniziare la classifica.</Text></View>
          ) : (
            <ScrollView style={styles.list} contentContainerStyle={styles.listContents}>
              {entries.map((entry) => {
                const stars = getDragonBannerStars(entry.score);
                return (
                  <View key={entry.characterId} style={[styles.row, entry.characterId === myCharacterId && styles.myRow]}>
                    <Text style={[styles.rank, entry.rank <= 3 && styles.podium]}>#{entry.rank}</Text>
                    <Text style={[styles.name, entry.characterId === myCharacterId && styles.myName]} numberOfLines={1}>{entry.characterName}{entry.characterId === myCharacterId ? ' · Tu' : ''}</Text>
                    {stars !== null && (
                      <Text
                        style={styles.podium}
                        accessibilityLabel={stars === 1 ? 'Una stella sullo stendardo' : stars + ' stelle sullo stendardo'}
                      >
                        ★ {stars.toLocaleString('it-IT')}
                      </Text>
                    )}
                    <Text style={styles.score}>{entry.score.toLocaleString('it-IT')}</Text>
                  </View>
                );
              })}
            </ScrollView>
          )}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.72)' },
  sheet: { maxHeight: '82%', backgroundColor: '#17110D', borderTopLeftRadius: 18, borderTopRightRadius: 18, borderWidth: 1, borderColor: 'rgba(197,155,39,0.36)', paddingBottom: 28 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingTop: 18, paddingBottom: 12, borderBottomWidth: 1, borderBottomColor: 'rgba(197,155,39,0.18)' },
  titleRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, minWidth: 0 },
  title: { flexShrink: 1, color: colors.parchmentLight, fontSize: 12, fontWeight: '800', letterSpacing: 0.5 },
  actions: { flexDirection: 'row', gap: 8 },
  iconButton: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center', borderRadius: 8, backgroundColor: '#251B13' },
  myRank: { marginHorizontal: 16, marginTop: 12, marginBottom: 6, padding: 12, backgroundColor: 'rgba(197,155,39,0.12)', borderColor: 'rgba(197,155,39,0.34)', borderWidth: 1, borderRadius: 10 },
  myRankLabel: { color: colors.brassLight, fontSize: 10, fontWeight: '800', letterSpacing: 0.9 },
  myRankValue: { color: colors.parchmentLight, fontSize: 16, fontWeight: '800', marginTop: 4 },
  list: { flexGrow: 0 },
  listContents: { paddingHorizontal: 16, paddingTop: 6, paddingBottom: 12 },
  row: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 10, borderBottomWidth: 1, borderBottomColor: 'rgba(255,255,255,0.06)' },
  myRow: { backgroundColor: 'rgba(197,155,39,0.08)', borderRadius: 8 },
  rank: { width: 34, color: colors.parchmentMuted, fontSize: 13, fontWeight: '800' },
  podium: { color: colors.brassLight },
  name: { flex: 1, color: colors.parchmentLight, fontSize: 14 },
  myName: { fontWeight: '800' },
  score: { color: colors.parchmentLight, fontVariant: ['tabular-nums'], fontSize: 13, fontWeight: '700' },
  stateBox: { minHeight: 150, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 24, gap: 10 },
  stateText: { color: colors.parchmentMuted, fontSize: 13, textAlign: 'center', lineHeight: 19 },
  errorText: { color: colors.crimsonLight, fontSize: 13, textAlign: 'center' },
  retry: { color: colors.brassLight, fontSize: 13, fontWeight: '800', padding: 8 },
});

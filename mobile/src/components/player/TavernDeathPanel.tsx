import React from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { HeartPulse, Skull } from 'lucide-react-native';
import { colors } from '../../theme/colors';

/** Warning shown while the PG is dying; care stays available. */
export function TavernDyingBanner({
  characterName,
  diesAt,
  nowMs,
}: {
  characterName: string;
  diesAt: string;
  /** Phone time corrected by the server offset. */
  nowMs: number;
}) {
  const hours = Math.max(1, Math.ceil((Date.parse(diesAt) - nowMs) / 3_600_000));
  return (
    <View style={styles.banner} accessibilityRole="alert">
      <HeartPulse size={18} color={colors.crimsonLight} />
      <Text style={styles.bannerText}>
        {characterName} è in fin di vita: {hours === 1 ? 'resta 1 ora' : `restano ${hours} ore`}. Una cura qualsiasi
        ferma il conto.
      </Text>
    </View>
  );
}

/** Memory of past lives, shown only once the PG has died at least once. */
export function TavernLifeMemory({ bestScore, deaths }: { bestScore: number; deaths: number }) {
  if (deaths <= 0) return null;
  return (
    <View style={styles.memory}>
      <Text style={styles.memoryText}>Vita migliore: {bestScore.toLocaleString('it-IT')} pt</Text>
      <Text style={styles.memoryText}>Morti: {deaths}</Text>
    </View>
  );
}

/** Takes the place of the stage while the PG is dead. */
export function TavernGrave({
  characterName,
  busy,
  onResurrect,
}: {
  characterName: string;
  busy: boolean;
  onResurrect: () => void;
}) {
  const confirmRite = () => {
    Alert.alert('Compi il rito', 'Perderai punteggio, trofei e oggetti sbloccati. L’aspetto resta.', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Compi il rito', style: 'destructive', onPress: onResurrect },
    ]);
  };

  return (
    <ScrollView style={styles.graveScroll} contentContainerStyle={styles.graveContents}>
      <View style={styles.tombstone}>
        <Skull size={40} color={colors.parchmentMuted} />
        <Text style={styles.graveKicker}>QUI RIPOSA</Text>
        <Text style={styles.graveName}>{characterName}</Text>
      </View>
      <Text style={styles.graveText}>
        La Taverna tace. Solo un rito può riportare in vita {characterName}.
      </Text>
      <TouchableOpacity
        style={[styles.riteBtn, busy && styles.riteBtnBusy]}
        onPress={confirmRite}
        disabled={busy}
        accessibilityRole="button"
        accessibilityLabel={`Compi il rito di resurrezione per ${characterName}`}
        accessibilityState={{ disabled: busy, busy }}
      >
        {busy ? (
          <ActivityIndicator size="small" color={colors.void} />
        ) : (
          <Text style={styles.riteBtnText}>Compi il rito</Text>
        )}
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 13,
    paddingVertical: 8,
    backgroundColor: 'rgba(148, 33, 33, 0.28)',
    borderBottomWidth: 1,
    borderBottomColor: colors.crimsonLight,
  },
  bannerText: { flex: 1, color: colors.parchmentLight, fontSize: 12, fontWeight: '700', lineHeight: 16 },
  memory: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 13,
    paddingVertical: 6,
    backgroundColor: '#130F0C',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(197, 155, 39, 0.14)',
  },
  memoryText: { color: colors.parchmentMuted, fontSize: 11, fontWeight: '700' },
  graveScroll: { flex: 1 },
  graveContents: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: 24, gap: 14 },
  tombstone: {
    width: 200,
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingTop: 36,
    paddingBottom: 22,
    backgroundColor: colors.stoneHighlight,
    borderWidth: 2,
    borderColor: colors.stoneBorderLight,
    borderTopLeftRadius: 100,
    borderTopRightRadius: 100,
    borderBottomLeftRadius: 6,
    borderBottomRightRadius: 6,
  },
  graveKicker: { color: colors.parchmentMuted, fontSize: 10, fontWeight: '900', letterSpacing: 1.2 },
  graveName: { color: colors.parchmentLight, fontSize: 18, fontWeight: '800', textAlign: 'center' },
  graveText: { color: colors.parchmentMuted, fontSize: 13, lineHeight: 19, textAlign: 'center' },
  riteBtn: {
    minWidth: 180,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    backgroundColor: colors.brassBase,
    borderRadius: 10,
  },
  riteBtnBusy: { opacity: 0.6 },
  riteBtnText: { color: colors.void, fontSize: 13, fontWeight: '800' },
});

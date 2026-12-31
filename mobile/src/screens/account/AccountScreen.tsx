import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Mail,
  Shield,
  Trash2,
  Bell,
  Crown,
  Award,
  ChevronRight,
  HelpCircle,
  LogOut,
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { AppleAuthenticationButton, AppleAuthenticationButtonStyle, AppleAuthenticationButtonType } from 'expo-apple-authentication';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../../contexts/AuthContext';
import { useCampaign } from '../../contexts/CampaignContext';
import { usePushNotifications } from '../../contexts/PushNotificationsContext';
import { useTutorial } from '../../contexts/TutorialContext';
import { supabase } from '../../api/supabase';
import { listBlockedWhisperUsers, unblockWhisperUser } from '../../api/whisperSafety';
import { colors } from '../../theme/colors';
import { linkAppleIdentity, useAppleSignInAvailability } from '../../auth/apple';
import { RoleModeSwitcher } from '../../components/common/RoleModeSwitcher';

const SITE = 'https://barberanddragons.com';

export const AccountScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { user, profile, role, activeMode, signOut } = useAuth();
  const { hasJoinedLongCampaign, canAccessCharacterSheet } = useCampaign();
  const { resetAllTours, startTour } = useTutorial();
  const appleAvailable = useAppleSignInAvailability();
  const [appleLinkBusy, setAppleLinkBusy] = useState(false);
  const isGmOrAdmin = role === 'gm' || role === 'admin';
  const isGmActiveView = isGmOrAdmin && activeMode === 'gm';

  const {
    enabled,
    whispers,
    sessions,
    needs,
    preferences,
    enableNotifications,
    updatePreferences,
    disableNotifications,
    error: pushError,
    loading: pushLoading,
  } = usePushNotifications();
  const [deletionBusy, setDeletionBusy] = useState(false);
  const [deletionRequest, setDeletionRequest] = useState<{ status: string; created_at: string } | null>(null);
  const [blockedUsers, setBlockedUsers] = useState<Array<{ blocked_id: string; created_at: string; blocked_name?: string | null }>>([]);
  const [blocksError, setBlocksError] = useState<string | null>(null);

  const handleAppleLink = async () => {
    if (appleLinkBusy) return;
    setAppleLinkBusy(true);
    try {
      const result = await linkAppleIdentity();
      if (result.linked) Alert.alert('Account Apple collegato', 'Puoi usare Apple per accedere a questo profilo.');
      else if (result.error) Alert.alert('Collegamento non riuscito', result.error);
    } finally {
      setAppleLinkBusy(false);
    }
  };

  const refreshDeletionStatus = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return;
      const response = await fetch(`${SITE}/api/mobile/account-deletion`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!response.ok) return;
      const payload = await response.json().catch(() => null);
      setDeletionRequest(payload?.request ?? null);
    } catch {
      // Non-blocking status check
    }
  }, []);

  const refreshBlockedUsers = useCallback(async () => {
    if (!user?.id) return;
    try {
      setBlockedUsers(await listBlockedWhisperUsers(user.id));
      setBlocksError(null);
    } catch {
      setBlocksError('Non siamo riusciti a caricare i blocchi. Riprova tra poco.');
    }
  }, [user?.id]);

  useEffect(() => {
    void refreshBlockedUsers();
    void refreshDeletionStatus();
  }, [refreshBlockedUsers, refreshDeletionStatus]);

  const removeBlock = (blockedId: string) => Alert.alert(
    'Rimuovere il blocco?',
    'Potrai inviare e ricevere nuovi sussurri da questo account.',
    [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Rimuovi blocco', onPress: () => {
        if (!user?.id) return;
        void unblockWhisperUser(user.id, blockedId).then(refreshBlockedUsers)
          .catch(() => setBlocksError('Non siamo riusciti a rimuovere il blocco. Riprova.'));
      } },
    ],
  );

  const requestDeletion = async () => {
    setDeletionBusy(true);
    try {
      const { data, error } = await supabase.auth.getSession();
      if (error || !data.session?.access_token) throw new Error('Sessione non disponibile');
      const response = await fetch(`${SITE}/api/mobile/account-deletion`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${data.session.access_token}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({}),
      });
      if (!response.ok) throw new Error('Richiesta non inviata');
      await refreshDeletionStatus();
      Alert.alert(
        'Richiesta registrata',
        'L’admin completerà la cancellazione entro 30 giorni dall’invio. Riceverai una conferma all’indirizzo email associato.'
      );
    } catch {
      Alert.alert('Invio non riuscito', 'Non siamo riusciti a inviare la richiesta. Riprova o contatta il supporto.');
    } finally {
      setDeletionBusy(false);
    }
  };

  const confirmDeletion = () => Alert.alert(
    'Richiedere la cancellazione?',
    'Invieremo una richiesta al team per la gestione manuale. L’account non verrà eliminato automaticamente.',
    [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Invia richiesta', style: 'destructive', onPress: () => { void requestDeletion(); } },
    ],
  );

  const togglePush = async (value: boolean) => {
    try {
      if (value) await enableNotifications();
      else await disableNotifications();
    } catch {
      Alert.alert('Notifiche non aggiornate', pushError || 'Riprova tra poco.');
    }
  };

  const togglePreference = async (key: 'whispers' | 'sessions' | 'needs', value: boolean) => {
    try {
      await updatePreferences({ [key]: value });
    } catch {
      Alert.alert('Preferenza non aggiornata', pushError || 'Riprova tra poco.');
    }
  };

  const handleSignOut = async () => {
    const result = await signOut();
    if (result.error) Alert.alert('Impossibile uscire', result.error);
  };

  return (
    <SafeAreaView style={styles.screen} edges={['left', 'right']}>
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* HEADING ARALDICO */}
      <View style={styles.heading}>
        <View style={styles.iconBadge}>
          {isGmActiveView ? (
            <Crown size={24} color={colors.brassLight} />
          ) : (
            <Shield size={24} color={colors.brassLight} />
          )}
        </View>
        <Text style={styles.title}>
          {isGmActiveView ? 'Profilo Game Master' : 'Profilo Giocatore'}
        </Text>
        <Text style={styles.subtitle}>
          {isGmActiveView
            ? 'Gestione identità Master, presenze di gilda e impostazioni.'
            : 'Passaporto dell’Avventuriero, preferenze e dati personali.'}
        </Text>
      </View>

      {/* SCHEDA UTENTE & STATISTICHE */}
      <View style={styles.card}>
        <View style={styles.profileHeaderRow}>
          <View>
            <Text style={styles.name}>
              {profile?.display_name || profile?.nickname || 'Avventuriero'}
            </Text>
            <Text style={styles.email}>{user?.email || 'Email non disponibile'}</Text>
          </View>
          <View style={styles.roleBadgePill}>
            <Text style={styles.roleBadgePillText}>
              {role === 'admin' ? 'ADMIN' : role === 'gm' ? 'MASTER' : 'PLAYER'}
            </Text>
          </View>
        </View>

        {/* Statistiche di Gilda */}
        <View style={styles.statsRow}>
          <View style={styles.statItem}>
            <Text style={styles.statVal}>{profile?.fame_score ?? 10}</Text>
            <Text style={styles.statLabel}>Punti Fama</Text>
          </View>
          <View style={styles.statDivider} />
          <View style={styles.statItem}>
            <Text style={styles.statVal}>{profile?.sessions_attended_count ?? 1}</Text>
            <Text style={styles.statLabel}>Sessioni Giocate</Text>
          </View>
        </View>

        {/* Switcher GM/Admin tra Giocatore e Regia GM */}
        <RoleModeSwitcher />

        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL(`${SITE}/profile`)}
          accessibilityRole="link"
        >
          <Text style={styles.linkText}>Modifica i dati del profilo sul sito web</Text>
          <Mail size={16} color={colors.brassLight} />
        </TouchableOpacity>
      </View>

      {/* STRUMENTI GM (PRESENZE & XP) - Solo in modalità Regia GM */}
      {isGmActiveView && (
        <View style={styles.card}>
          <View style={styles.sectionHeadingRow}>
            <Award size={18} color={colors.brassLight} />
            <Text style={styles.sectionTitle}>Strumenti Direzione Tavoli</Text>
          </View>

          <TouchableOpacity
            style={styles.toolActionRow}
            onPress={() => {
              try {
                navigation.navigate('GmXpAttendance');
              } catch {
                Alert.alert('Registro', 'Apri la schermata dal menu di navigazione.');
              }
            }}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Apri Registro Presenze e Assegnazione XP"
          >
            <View style={styles.toolActionLeft}>
              <Award size={18} color={colors.brassBase} />
              <View style={{ flex: 1 }}>
                <Text style={styles.toolActionTitle}>Registro Presenze & Assegnazione XP</Text>
                <Text style={styles.toolActionSubtitle}>
                  Verifica i partecipanti e distribuisci l’esperienza di fine giocata
                </Text>
              </View>
            </View>
            <ChevronRight size={16} color={colors.brassLight} />
          </TouchableOpacity>
        </View>
      )}

      {/* NOTIFICHE */}
      <View style={styles.card}>
        <View style={styles.sectionHeadingRow}>
          <Bell size={18} color={colors.brassLight} />
          <Text style={styles.sectionTitle}>Notifiche Push</Text>
        </View>
        <View style={styles.preferenceRow}>
          <View style={styles.preferenceCopy}>
            <Text style={styles.preferenceTitle}>Notifiche push su dispositivo</Text>
            <Text style={styles.preferenceDescription}>
              {enabled ? 'Dispositivo registrato per le notifiche.' : 'Attiva gli avvisi per questo account sul telefono.'}
            </Text>
          </View>
          {pushLoading ? (
            <ActivityIndicator color={colors.brassLight} />
          ) : (
            <Switch
              value={enabled}
              disabled={pushLoading}
              onValueChange={togglePush}
              trackColor={{ true: colors.brassDark, false: colors.stoneBorder }}
            />
          )}
        </View>
        {enabled && (
          <>
            <View style={styles.preferenceRow}>
              <View style={styles.preferenceCopy}>
                <Text style={styles.preferenceTitle}>Nuovi sussurri segreti</Text>
                <Text style={styles.preferenceDescription}>Avvisi e badge per i Whisper non letti in tutte le campagne.</Text>
              </View>
              <Switch
                value={preferences.whispers ?? whispers}
                disabled={pushLoading}
                onValueChange={(value: boolean) => { void togglePreference('whispers', value); }}
                trackColor={{ true: colors.brassDark, false: colors.stoneBorder }}
              />
            </View>
            <View style={styles.preferenceRow}>
              <Text style={styles.preferenceTitle}>Aggiornamenti convocazioni sessioni</Text>
              <Switch
                value={preferences.sessions ?? sessions}
                disabled={pushLoading}
                onValueChange={(value: boolean) => { void togglePreference('sessions', value); }}
                trackColor={{ true: colors.brassDark, false: colors.stoneBorder }}
              />
            </View>
            <View style={styles.preferenceRow}>
              <View style={styles.preferenceCopy}>
                <Text style={styles.preferenceTitle}>Bisogni del PG</Text>
                <Text style={styles.preferenceDescription}>
                  Ricevi un avviso quando una condizione del personaggio scende a un livello critico.
                </Text>
              </View>
              <Switch
                value={preferences.needs ?? needs}
                disabled={pushLoading}
                onValueChange={(value: boolean) => { void togglePreference('needs', value); }}
                trackColor={{ true: colors.brassDark, false: colors.stoneBorder }}
              />
            </View>
          </>
        )}
        {pushError ? <Text accessibilityRole="alert" style={styles.errorText}>{pushError}</Text> : null}
        {(enabled || pushError) && (
          <TouchableOpacity accessibilityRole="button" onPress={() => void Linking.openSettings()}>
            <Text style={styles.preferenceTitle}>Impostazioni notifiche del dispositivo</Text>
          </TouchableOpacity>
        )}
        {profile?.notifications_disabled ? (
          <Text style={styles.bodyText}>
            Gli avvisi generali del tuo account sono disattivati sul sito. Riattivali nelle preferenze per ricevere le push.
          </Text>
        ) : null}
      </View>

      {appleAvailable && user ? (
        <View style={styles.card} pointerEvents={appleLinkBusy ? 'none' : 'auto'}>
          <Text style={styles.sectionTitle}>Collega account Apple</Text>
          <Text style={styles.bodyText}>Puoi usare anche «Nascondi la mia email».</Text>
          <AppleAuthenticationButton
            buttonType={AppleAuthenticationButtonType.CONTINUE}
            buttonStyle={AppleAuthenticationButtonStyle.WHITE}
            cornerRadius={8}
            style={{ width: '100%', height: 48 }}
            onPress={() => { void handleAppleLink(); }}
          />
        </View>
      ) : null}

      {/* AIUTO & ASSISTENZA */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Aiuto e Condizioni</Text>
        <TouchableOpacity
          style={styles.toolActionRow}
          onPress={() => {
            void resetAllTours().then(() => {
              const targetScreen = isGmActiveView ? 'GmHome' : 'PlayerHome';
              const targetTab = isGmActiveView ? 'GmTabs' : 'PlayerTabs';
              navigation.navigate(targetTab, { screen: targetScreen });
              setTimeout(() => {
                startTour(isGmActiveView ? 'gm_home' : 'player_home', {
                  force: true,
                  flags: {
                    hasJoinedLongCampaign,
                    canAccessCharacterSheet,
                    isGmOrAdmin,
                  },
                });
              }, 350);
            });
          }}
          activeOpacity={0.8}
          accessibilityRole="button"
          accessibilityLabel="Ripeti guida interattiva dell'app"
        >
          <View style={styles.toolActionLeft}>
            <HelpCircle size={18} color={colors.brassBase} />
            <View style={{ flex: 1 }}>
              <Text style={styles.toolActionTitle}>Ripeti guida interattiva dell’app</Text>
              <Text style={styles.toolActionSubtitle}>
                Riavvia il tour e i suggerimenti delle schermate
              </Text>
            </View>
          </View>
          <ChevronRight size={16} color={colors.brassLight} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL(`${SITE}/privacy`)}
          accessibilityRole="link"
        >
          <Text style={styles.linkText}>Informativa privacy</Text>
          <Shield size={16} color={colors.brassLight} />
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL(`${SITE}/support`)}
          accessibilityRole="link"
        >
          <Text style={styles.linkText}>Contatta il supporto di Gilda</Text>
          <Mail size={16} color={colors.brassLight} />
        </TouchableOpacity>
      </View>

      {/* BLOCCHI SUSSURRI */}
      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Account bloccati nei sussurri</Text>
        {blocksError ? <Text accessibilityRole="alert" style={styles.errorText}>{blocksError}</Text> : null}
        {!blocksError && blockedUsers.length === 0 ? (
          <Text style={styles.bodyText}>Non hai account bloccati.</Text>
        ) : null}
        {blockedUsers.map((item) => (
          <View key={item.blocked_id} style={styles.blockRow}>
            <Text style={styles.blockLabel}>
              {item.blocked_name
                ? `${item.blocked_name} (${item.blocked_id.slice(0, 6)})`
                : `Account · ${item.blocked_id.slice(0, 8)}`}
            </Text>
            <TouchableOpacity
              onPress={() => removeBlock(item.blocked_id)}
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              accessibilityRole="button"
              accessibilityLabel={`Rimuovi blocco per ${item.blocked_name || item.blocked_id.slice(0, 8)}`}
            >
              <Text style={styles.unblockText}>Rimuovi blocco</Text>
            </TouchableOpacity>
          </View>
        ))}
      </View>

      {/* DANGER ZONE - ELIMINAZIONE */}
      <View style={[styles.card, styles.dangerCard]}>
        <Text style={styles.sectionTitle}>Eliminazione Account</Text>
        <Text style={styles.bodyText}>
          Puoi chiedere la cancellazione dell’account. L’admin la completerà entro 30 giorni dall’invio e ti invierà una conferma via email.
        </Text>
        {deletionRequest ? (
          <View style={{ backgroundColor: 'rgba(212, 175, 55, 0.12)', borderRadius: 8, padding: 10, borderWidth: 1, borderColor: colors.brassDark }}>
            <Text style={{ color: colors.brassLight, fontSize: 12, fontWeight: '700' }}>
              Richiesta già in corso ({deletionRequest.status})
            </Text>
            <Text style={{ color: colors.parchmentMuted, fontSize: 11, marginTop: 2 }}>
              Inviata il {new Date(deletionRequest.created_at).toLocaleDateString('it-IT')}. Riceverai conferma via email a lavorazione completata.
            </Text>
          </View>
        ) : (
          <TouchableOpacity
            style={styles.deleteButton}
            onPress={confirmDeletion}
            disabled={deletionBusy}
            accessibilityRole="button"
          >
            {deletionBusy ? (
              <ActivityIndicator color={colors.parchmentLight} />
            ) : (
              <Trash2 size={16} color={colors.parchmentLight} />
            )}
            <Text style={styles.deleteButtonText}>Richiedi la cancellazione</Text>
          </TouchableOpacity>
        )}
        <TouchableOpacity
          style={styles.linkRow}
          onPress={() => Linking.openURL(`${SITE}/delete-account`)}
          accessibilityRole="link"
        >
          <Text style={styles.linkText}>Leggi come viene gestita la richiesta</Text>
        </TouchableOpacity>
      </View>

      {/* SIGNOUT BUTTON */}
      <TouchableOpacity
        style={styles.signOutButton}
        onPress={() => { void handleSignOut(); }}
        accessibilityRole="button"
      >
        <LogOut size={16} color={colors.crimsonLight} />
        <Text style={styles.signOutText}>Esci dall’account</Text>
      </TouchableOpacity>
    </ScrollView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.void },
  content: { padding: 18, paddingBottom: 50, gap: 14 },
  heading: { alignItems: 'center', paddingVertical: 12, marginBottom: 2 },
  iconBadge: {
    width: 52,
    height: 52,
    borderRadius: 26,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.stoneSurface,
    borderColor: colors.brassDark,
    borderWidth: 1.5,
    marginBottom: 10,
  },
  title: { color: colors.parchmentLight, fontSize: 22, fontWeight: '800' },
  subtitle: { color: colors.parchmentMuted, fontSize: 13, marginTop: 4, textAlign: 'center' },
  card: {
    backgroundColor: colors.stoneSurface,
    borderColor: colors.stoneBorder,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    gap: 12,
  },
  dangerCard: { borderColor: '#6F3034' },
  profileHeaderRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  sectionTitle: { color: colors.brassLight, fontSize: 15, fontWeight: '800' },
  sectionHeadingRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  name: { color: colors.parchmentLight, fontSize: 19, fontWeight: '800' },
  email: { color: colors.parchmentMuted, fontSize: 13, marginTop: 2 },
  roleBadgePill: {
    backgroundColor: 'rgba(197, 155, 39, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: colors.brassBase,
  },
  roleBadgePillText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.5,
  },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: colors.stone,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingVertical: 10,
    marginTop: 4,
  },
  statItem: {
    alignItems: 'center',
    flex: 1,
  },
  statVal: {
    fontSize: 17,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  statLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.parchmentMuted,
    marginTop: 2,
  },
  statDivider: {
    width: 1,
    height: 24,
    backgroundColor: colors.stoneBorder,
  },
  toolActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: colors.stone,
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
  },
  toolActionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  toolActionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  toolActionSubtitle: {
    fontSize: 11,
    color: colors.parchmentMuted,
    marginTop: 2,
  },
  linkRow: {
    minHeight: 40,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  linkText: { color: colors.brassLight, fontSize: 13, textDecorationLine: 'underline', flexShrink: 1 },
  preferenceRow: {
    minHeight: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 14,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingTop: 8,
  },
  preferenceCopy: { flex: 1 },
  preferenceTitle: { color: colors.parchmentLight, fontSize: 14, fontWeight: '600' },
  preferenceDescription: { color: colors.parchmentMuted, fontSize: 12, marginTop: 3 },
  errorText: { color: colors.crimsonLight, fontSize: 12 },
  blockRow: {
    minHeight: 40,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingTop: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  blockLabel: { color: colors.parchmentLight, fontSize: 13 },
  unblockText: { color: colors.brassLight, fontSize: 13, fontWeight: '700', textDecorationLine: 'underline' },
  bodyText: { color: colors.parchmentMuted, fontSize: 13, lineHeight: 19 },
  deleteButton: {
    minHeight: 44,
    backgroundColor: '#6F3034',
    borderRadius: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  deleteButtonText: { color: colors.parchmentLight, fontWeight: '800', fontSize: 13 },
  signOutButton: {
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  signOutText: { color: colors.crimsonLight, fontWeight: '700' },
});

export default AccountScreen;

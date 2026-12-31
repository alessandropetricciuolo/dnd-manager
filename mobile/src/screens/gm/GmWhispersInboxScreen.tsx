import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import {
  StyleSheet,
  Text,
  View,
  ScrollView,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
  Modal,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Lock,
  Send,
  Users,
  Radio,
  Eye,
  CheckCheck,
  Shield,
  Sparkles,
  RefreshCw,
  Volume2,
  Crown,
  Flag,
  ChevronDown,
  ChevronLeft,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { useAuth } from '../../contexts/AuthContext';
import { useGmCampaigns } from '../../hooks/useGmCampaigns';
import { useGmLive } from '../../contexts/GmLiveContext';
import { useRealtimeWhispers } from '../../hooks/useRealtimeWhispers';
import { Session, SessionSignupDetail, WhisperMessage } from '../../types';
import { fetchMobileSessionAttendance, fetchMobileSessionSignups } from '../../api/campaignManage';
import { getWhisperSessionRoster } from '../../lib/whisper-session-roster';
import { blockWhisperUser, reportWhisper } from '../../api/whisperSafety';
import { showWhisperRules } from '../../lib/whisper-rules-prompt';
import { useIsFocused, useNavigation, useRoute, type NavigationProp, type RouteProp } from '@react-navigation/native';
import type { GmTabParamList } from '../../navigation/GmTabNavigator';

interface PlayerTarget {
  id: string;
  charName: string;
  playerName: string;
  isBroadcast?: boolean;
}

const TABLE_TARGET: PlayerTarget = { id: 'all-party', charName: '', playerName: 'Invia al tavolo', isBroadcast: true };

function sessionLabel(session: Session) {
  const date = new Date(session.scheduled_at).toLocaleString('it-IT', {
    day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit',
  });
  const party = Array.isArray(session.campaign_parties) ? session.campaign_parties[0] : session.campaign_parties;
  return [session.title || 'Sessione', date, party?.name].filter(Boolean).join(' · ');
}

async function loadTableRoster(campaignId: string, sessionId: string) {
  const [{ signups }, { draft, status }] = await Promise.all([
    fetchMobileSessionSignups(campaignId, sessionId),
    fetchMobileSessionAttendance(sessionId),
  ]);
  return { signups, attendance: draft?.attendance, status };
}

const GM_QUICK_PRESETS = [
  'Fai un tiro di Furtività CD 15',
  'Nessuno al tavolo se ne accorge...',
  'Senti una presenza misteriosa',
  'Richiesta approvata',
  'Tira 1d20 puro',
  'Fai una prova di Percezione Passiva',
  'Subisci 1d6 danni psichici silenziosi',
];

export const GmWhispersInboxScreen: React.FC = () => {
  const { activeCampaign } = useGmCampaigns();
  return <CampaignWhispers key={activeCampaign?.id} />;
};

function CampaignWhispers() {
  const route = useRoute<RouteProp<GmTabParamList, 'GmWhispers'>>();
  const navigation = useNavigation<NavigationProp<GmTabParamList>>();
  const focused = useIsFocused();
  const { user, role } = useAuth();
  const { activeCampaign, characters, sessions, managementSnapshot, fetchSessionSignups, refreshSessionData } = useGmCampaigns();
  const live = useGmLive();
  const archiveOnly = role === 'admin' && activeCampaign?.gm_id !== user?.id;
  const currentGmId = archiveOnly ? activeCampaign?.gm_id ?? '' : user?.id ?? '';
  const activeCampaignId = activeCampaign?.id || '';
  const campaignSessions = useMemo(
    () => sessions.filter((session) => session.campaign_id === activeCampaignId && session.status !== 'cancelled')
      .sort((a, b) => a.scheduled_at.localeCompare(b.scheduled_at)),
    [sessions, activeCampaignId],
  );
  const [selectedSessionId, setSelectedSessionId] = useState<string>();
  const liveSessionId = (live.status === 'online' || live.status === 'checking') && live.campaignId === activeCampaignId
    ? live.snapshot?.sessionId : null;
  const selectedSession = campaignSessions.find((session) => session.id === selectedSessionId)
    ?? campaignSessions.find((session) => session.id === liveSessionId)
    ?? campaignSessions.find((session) => session.status === 'scheduled' && new Date(session.scheduled_at).getTime() >= Date.now());
  const sessionId = selectedSession?.id;
  const [sessionPickerOpen, setSessionPickerOpen] = useState(false);
  const [outsideOpen, setOutsideOpen] = useState(false);
  const [search, setSearch] = useState('');
  const [roster, setRoster] = useState<{
    sessionId: string;
    signups: SessionSignupDetail[];
    attendance?: Record<string, 'attended' | 'absent'>;
    status?: Session['status'];
  }>();
  const [rosterFailed, setRosterFailed] = useState(false);
  const [rosterRevision, setRosterRevision] = useState(0);
  const [target, setTarget] = useState<{ id: string; sessionId?: string }>();
  const selectedTargetId = target?.id === TABLE_TARGET.id && target.sessionId !== sessionId ? undefined : target?.id;
  const [replyText, setReplyText] = useState('');
  const scrollViewRef = useRef<any>(null);
  const [broadcastSending, setBroadcastSending] = useState(false);
  const sendingBroadcast = useRef(false);
  const isCurrentTable = useRef(false);
  const currentDelivery = useRef({ sessionId, selectedTargetId, replyText });
  currentDelivery.current = { sessionId, selectedTargetId, replyText };

  const { setSnapshotConsumer } = live;
  useEffect(() => {
    isCurrentTable.current = focused;
    setSnapshotConsumer('whispers', focused);
    return () => {
      isCurrentTable.current = false;
      setSnapshotConsumer('whispers', false);
    };
  }, [focused, setSnapshotConsumer]);

  useEffect(() => {
    if (!focused || !sessionId) return;
    let active = true;
    setRoster(undefined);
    setRosterFailed(false);
    const request = sessionId.startsWith('demo-')
      ? fetchSessionSignups(sessionId, activeCampaignId).then((signups) => ({ signups, attendance: undefined }))
      : loadTableRoster(activeCampaignId, sessionId);
    void request.then((result) => {
      if (active) setRoster({ sessionId, ...result });
    }).catch(() => {
      if (active) setRosterFailed(true);
    });
    return () => { active = false; };
  }, [focused, sessionId, activeCampaignId, fetchSessionSignups, rosterRevision]);

  // Hook for whispers
  const {
    allMessages: campaignMessages,
    unreadCountByPlayer,
    sendWhisper,
    markAsRead,
    isLoading,
    isSending,
    refreshMessages,
    refreshBlockedUsers,
  } = useRealtimeWhispers({
    campaignId: activeCampaignId,
    autoMarkRead: false,
  });

  const allMessages = useMemo(
    () => campaignMessages.filter(message =>
      message.campaign_id === activeCampaignId && (!archiveOnly || message.archived_at)),
    [campaignMessages, activeCampaignId, archiveOnly],
  );
  const readyRoster = roster?.sessionId === sessionId ? roster : undefined;
  const assignedIds = useMemo(() => new Set(characters
    .filter(c => c.campaign_id === activeCampaignId && c.assigned_to)
    .map(c => c.assigned_to)), [characters, activeCampaignId]);
  const requiresPg = activeCampaign?.type !== 'torneo';
  const realBroadcastTargets = useMemo(() => {
    if (!readyRoster || archiveOnly) return [];
    return getWhisperSessionRoster(readyRoster.signups, readyRoster.attendance).filter(
      (signup) => signup.player_id !== currentGmId && (!requiresPg || assignedIds.has(signup.player_id)),
    );
  }, [readyRoster, currentGmId, assignedIds, requiresPg, archiveOnly]);

  const players = useMemo(() => {
    const list = new Map<string, PlayerTarget>();
    const characterNames = new Map<string, string>();
    for (const character of characters) {
      if (character.campaign_id !== activeCampaignId || !character.assigned_to) continue;
      const previous = characterNames.get(character.assigned_to);
      characterNames.set(character.assigned_to, previous ? `${previous}, ${character.name}` : character.name);
    }
    const add = (id: string, name?: string | null) => {
      if (!id || id === currentGmId) return;
      const charName = characterNames.get(id) ?? '';
      const playerName = name || list.get(id)?.playerName || charName || `Giocatore ${id.slice(0, 8)}`;
      list.set(id, { id, charName: charName === playerName ? '' : charName, playerName });
    };
    for (const id of characterNames.keys()) add(id);
    if (managementSnapshot?.campaign.id === activeCampaignId) {
      for (const member of managementSnapshot.members) add(member.player_id, member.player_name);
      for (const player of managementSnapshot.eligibleCharacterAssignees) {
        if (!player.isMaster || list.has(player.id)) add(player.id, player.label);
      }
    }
    for (const signup of readyRoster?.signups ?? []) add(signup.player_id, signup.playerProfile?.display_name);
    for (const message of allMessages) {
      if (message.sender_id === currentGmId) add(message.receiver_id);
      if (message.receiver_id === currentGmId) add(message.sender_id);
    }
    return list;
  }, [characters, managementSnapshot, readyRoster, allMessages, activeCampaignId, currentGmId]);

  const { tablePlayers, outsidePlayers } = useMemo(() => {
    const tableIds = new Set(realBroadcastTargets.map((signup) => signup.player_id));
    const tablePlayers: PlayerTarget[] = [];
    const outsidePlayers: PlayerTarget[] = [];
    for (const player of players.values()) {
      (tableIds.has(player.id) ? tablePlayers : outsidePlayers).push(player);
    }
    const byName = (a: PlayerTarget, b: PlayerTarget) => a.playerName.localeCompare(b.playerName, 'it');
    tablePlayers.sort(byName);
    outsidePlayers.sort((a, b) => (unreadCountByPlayer[b.id] ?? 0) - (unreadCountByPlayer[a.id] ?? 0) || byName(a, b));
    return { tablePlayers, outsidePlayers };
  }, [players, realBroadcastTargets, unreadCountByPlayer]);
  const outsideUnread = outsidePlayers.reduce((sum, player) => sum + (unreadCountByPlayer[player.id] ?? 0), 0);
  const searchTerm = search.trim().toLocaleLowerCase('it');
  const matchingPlayers = outsidePlayers.filter((player) =>
    `${player.playerName} ${player.charName}`.toLocaleLowerCase('it').includes(searchTerm),
  );

  useEffect(() => {
    if (!focused) return;
    const params = route.params;
    if (!params?.sessionId && !params?.targetPlayerId && !params?.openInbox) return;
    if (params.sessionId) {
      if (!campaignSessions.some((session) => session.id === params.sessionId)) return;
      setSelectedSessionId(params.sessionId);
    }
    if (params.targetPlayerId && !players.has(params.targetPlayerId)) return;
    if (params.openInbox) setOutsideOpen(true);
    setTarget(params.targetPlayerId ? { id: params.targetPlayerId } : undefined);
    setReplyText('');
    navigation.setParams({ sessionId: undefined, targetPlayerId: undefined, openInbox: undefined });
  }, [focused, route.params, players, campaignSessions, navigation]);

  useEffect(() => {
    if (focused && selectedTargetId && selectedTargetId !== TABLE_TARGET.id && players.has(selectedTargetId)) {
      markAsRead(selectedTargetId);
    }
  }, [focused, selectedTargetId, players, markAsRead]);

  const activeTarget = selectedTargetId === TABLE_TARGET.id ? TABLE_TARGET : players.get(selectedTargetId ?? '');
  const canSendToActiveTarget = Boolean(!archiveOnly && activeCampaignId && activeTarget &&
    (activeTarget.isBroadcast
      ? selectedSession?.status === 'scheduled' && readyRoster?.status === 'scheduled' && realBroadcastTargets.length > 0
      : !requiresPg || assignedIds.has(activeTarget.id)));

  // Filter messages for current view
  const currentConversationMessages = useMemo(() => {
    if (!selectedTargetId || selectedTargetId === TABLE_TARGET.id) {
      return [];
    }
    return allMessages.filter(
      (m) =>
        (m.sender_id === currentGmId && m.receiver_id === selectedTargetId) ||
        (m.sender_id === selectedTargetId && m.receiver_id === currentGmId)
    );
  }, [allMessages, currentGmId, selectedTargetId]);

  // Auto-scroll on messages change
  useEffect(() => {
    const timer = setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 120);
    return () => clearTimeout(timer);
  }, [currentConversationMessages.length]);

  // Send reply or broadcast
  const handleSend = useCallback(async () => {
    const textToSend = replyText.trim();
    if (!textToSend || isSending || !canSendToActiveTarget || !activeTarget || sendingBroadcast.current) return;

    if (activeTarget.isBroadcast && sessionId) {
      sendingBroadcast.current = true;
      setBroadcastSending(true);
      try {
        const confirmed = await new Promise<boolean>((resolve) => {
          Alert.alert(
            `Invia a ${tablePlayers.length} ${tablePlayers.length === 1 ? 'giocatore' : 'giocatori'}`,
            tablePlayers.map((player) => player.playerName).join('\n'),
            [
              { text: 'Annulla', style: 'cancel', onPress: () => resolve(false) },
              { text: 'Invia', onPress: () => resolve(true) },
            ],
            { cancelable: false },
          );
        });
        if (!confirmed) return;
        const stillCurrent = () => isCurrentTable.current
          && currentDelivery.current.sessionId === sessionId
          && currentDelivery.current.selectedTargetId === TABLE_TARGET.id
          && currentDelivery.current.replyText.trim() === textToSend;
        if (!stillCurrent()) return;

        const freshRoster = await loadTableRoster(activeCampaignId, sessionId);
        const freshIds = getWhisperSessionRoster(freshRoster.signups, freshRoster.attendance)
          .map((signup) => signup.player_id)
          .filter(id => id !== currentGmId && (!requiresPg || assignedIds.has(id)));
        if (!stillCurrent()) return;
        if (freshRoster.status !== 'scheduled') {
          setRoster({ sessionId, ...freshRoster });
          Alert.alert('Invio al tavolo non disponibile', 'La sessione non è più aperta.');
          return;
        }
        const confirmedIds = new Set(tablePlayers.map((player) => player.id));
        if (freshIds.length !== confirmedIds.size || freshIds.some((id) => !confirmedIds.has(id))) {
          setRoster({ sessionId, ...freshRoster });
          Alert.alert('Destinatari aggiornati', 'Controlla il nuovo elenco prima di inviare.');
          return;
        }

        const succeeded: string[] = [];
        const failed: { name: string; error: string }[] = [];

        for (const target of tablePlayers) {
          const res = await sendWhisper(activeCampaignId, target.id, `[TAVOLO] ${textToSend}`);
          if (res.requiresRules && succeeded.length === 0) {
            showWhisperRules();
            return;
          }
          if (res.success) {
            succeeded.push(target.playerName);
          } else {
            failed.push({ name: target.playerName, error: res.error || 'Errore sconosciuto' });
          }
        }

        if (succeeded.length > 0) {
          setReplyText('');
        }
        if (failed.length > 0 && succeeded.length > 0) {
          Alert.alert(
            'Broadcast parziale',
            `Inviato a: ${succeeded.join(', ')}.\n\nNon recapitato a: ${failed.map((f) => `${f.name} (${f.error})`).join('; ')}.`
          );
        } else if (failed.length > 0) {
          Alert.alert(
            'Broadcast non riuscito',
            failed[0]?.error || 'Nessun destinatario ha ricevuto il messaggio. Il testo è stato conservato.'
          );
        }
      } catch {
        Alert.alert('Impossibile verificare il tavolo', 'Riprova quando l’elenco dei destinatari è disponibile.');
      } finally {
        sendingBroadcast.current = false;
        setBroadcastSending(false);
      }
    } else if (!activeTarget.isBroadcast) {
      const res = await sendWhisper(activeCampaignId, activeTarget.id, textToSend);
      if (res.success) {
        setReplyText('');
      } else if (res.requiresRules) {
        showWhisperRules();
      } else {
        void refreshSessionData();
        Alert.alert('Invio non riuscito', res.error || 'Impossibile inviare il sussurro. Il testo è stato conservato.');
      }
    }

    setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 100);
  }, [replyText, isSending, activeCampaignId, canSendToActiveTarget, activeTarget, sessionId, tablePlayers, currentGmId, sendWhisper, requiresPg, assignedIds, refreshSessionData]);

  const handleApplyPreset = (presetText: string) => {
    setReplyText(presetText);
  };

  const handleWhisperSafety = (message: WhisperMessage) => {
    const otherUserId = message.sender_id;
    if (!currentGmId || !otherUserId || otherUserId === currentGmId) return;
    Alert.alert('Sussurro', 'Come vuoi procedere?', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Segnala', onPress: () => {
        void reportWhisper({
          reporterId: currentGmId,
          reportedUserId: otherUserId,
          whisperId: message.id,
          campaignId: message.campaign_id,
        }).then(() => Alert.alert('Segnalazione inviata', 'Il team potrà esaminare il messaggio segnalato.'))
          .catch(() => Alert.alert('Invio non riuscito', 'Non siamo riusciti a inviare la segnalazione. Riprova.'));
      } },
      { text: 'Blocca', style: 'destructive', onPress: () => {
        Alert.alert('Bloccare questo account?', 'I nuovi sussurri tra voi verranno impediti.', [
          { text: 'Annulla', style: 'cancel' },
          { text: 'Blocca account', style: 'destructive', onPress: () => {
            void blockWhisperUser(currentGmId, otherUserId)
              .then(async () => {
                await refreshBlockedUsers();
                Alert.alert('Account bloccato', 'I messaggi di questo account sono stati rimossi e non potrete più inviarvi sussurri.');
              })
              .catch(() => Alert.alert('Blocco non riuscito', 'Non siamo riusciti a bloccare l’account. Riprova.'));
          } },
        ]);
      } },
    ]);
  };

  const formatMessageTime = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
      return '';
    }
  };

  // Helper to get sender label in conversation
  const getSenderLabel = (msg: WhisperMessage) => {
    if (msg.sender_id === currentGmId) {
      return 'Tu (Game Master)';
    }
    const found = players.get(msg.sender_id);
    return found ? found.charName || found.playerName : 'Avventuriero';
  };

  const openTarget = (id: string | undefined) => {
    setTarget(id ? { id, sessionId: id === TABLE_TARGET.id ? sessionId : undefined } : undefined);
    setReplyText('');
  };

  const renderUnread = (count: number) => (
    <View style={styles.unreadBadge}>
      <Text style={styles.unreadBadgeText}>{count > 9 ? '9+' : count}</Text>
    </View>
  );

  const renderPlayer = (player: PlayerTarget) => {
    const unread = unreadCountByPlayer[player.id] ?? 0;
    return (
      <TouchableOpacity key={player.id} style={styles.playerTab} accessibilityRole="button"
        accessibilityLabel={[player.playerName, player.charName, unread ? `${unread} non letti` : ''].filter(Boolean).join(', ')}
        onPress={() => openTarget(player.id)}>
        <Shield size={16} color={colors.parchmentMuted} />
        <View style={styles.rowDetails}>
          <Text style={styles.rowLabel}>{player.playerName}</Text>
          {!!player.charName && <Text style={styles.rowSubtitle}>{player.charName}</Text>}
        </View>
        {unread > 0 && renderUnread(unread)}
      </TouchableOpacity>
    );
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 138}
      >
        {/* Campaign Info Bar */}
        <View style={styles.campaignBar}>
          <Crown size={14} color={colors.brassLight} />
          <Text style={styles.campaignBarText} numberOfLines={1}>
            {activeCampaign?.name || 'Campagna Attiva'} • Sussurri Segreti Regia
          </Text>
          <TouchableOpacity
            style={styles.refreshBtn}
            onPress={() => {
              setRosterRevision((revision) => revision + 1);
              void refreshSessionData();
              void refreshMessages();
            }}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Aggiorna sussurri"
          >
            <RefreshCw size={15} color={colors.parchmentMuted} />
          </TouchableOpacity>
        </View>

        {!activeTarget ? (
          <ScrollView contentContainerStyle={styles.directory} keyboardShouldPersistTaps="handled">
            <TouchableOpacity style={styles.playerTab} accessibilityRole="button"
              onPress={() => setSessionPickerOpen(true)} disabled={campaignSessions.length === 0}>
              <Text style={styles.rowLabel}>
                {selectedSession ? sessionLabel(selectedSession) : campaignSessions.length ? 'Seleziona sessione' : 'Nessuna sessione'}
              </Text>
              {campaignSessions.length > 0 && <ChevronDown size={16} color={colors.brassLight} />}
            </TouchableOpacity>
            {sessionId && (
              <>
                <Text style={styles.sectionLabel}>
                  {readyRoster?.attendance && Object.keys(readyRoster.attendance).length > 0
                    ? 'Giocatori del tavolo' : 'Iscritti confermati'}
                </Text>
                {rosterFailed ? (
                  <TouchableOpacity onPress={() => setRosterRevision((revision) => revision + 1)}
                    accessibilityRole="button" style={styles.playerTab}>
                    <Text style={styles.rowLabel}>Elenco non disponibile. Riprova</Text>
                  </TouchableOpacity>
                ) : !readyRoster ? (
                  <ActivityIndicator color={colors.brassBase} />
                ) : tablePlayers.length === 0 ? (
                  <Text style={styles.emptyDesc}>Nessun giocatore al tavolo.</Text>
                ) : (
                  <>
                    {tablePlayers.map(renderPlayer)}
                    {selectedSession?.status === 'scheduled' && readyRoster.status === 'scheduled' && (
                      <TouchableOpacity style={[styles.playerTab, styles.playerTabBroadcast]}
                        onPress={() => openTarget(TABLE_TARGET.id)} accessibilityRole="button">
                        <Users size={16} color={colors.brassLight} />
                        <Text style={styles.rowLabel}>Invia al tavolo · {tablePlayers.length}</Text>
                      </TouchableOpacity>
                    )}
                  </>
                )}
              </>
            )}
            <TouchableOpacity style={styles.playerTab} accessibilityRole="button"
              accessibilityState={{ expanded: !selectedSession || outsideOpen }}
              onPress={() => setOutsideOpen((open) => !open)}>
              <Text style={styles.rowLabel}>Fuori sessione</Text>
              {outsideUnread > 0 && renderUnread(outsideUnread)}
              {selectedSession && <ChevronDown size={16} color={colors.brassLight} />}
            </TouchableOpacity>
            {(!selectedSession || outsideOpen) && (
              <>
                <TextInput value={search} onChangeText={setSearch} style={styles.search}
                  placeholder="Cerca per nome o personaggio" placeholderTextColor={colors.parchmentMuted}
                  accessibilityLabel="Cerca giocatore" />
                {matchingPlayers.length > 0 ? matchingPlayers.map(renderPlayer)
                  : <Text style={styles.emptyDesc}>Nessun giocatore trovato.</Text>}
              </>
            )}
            <Modal visible={sessionPickerOpen} transparent animationType="fade"
              onRequestClose={() => setSessionPickerOpen(false)}>
              <View style={styles.modalBackdrop}>
                <View style={styles.modalSheet}>
                  <Text accessibilityRole="header" style={styles.sectionLabel}>Sessioni</Text>
                  <ScrollView style={styles.sessionList}>
                    {campaignSessions.map((session) => (
                      <TouchableOpacity key={session.id} style={styles.playerTab}
                        accessibilityRole="button" accessibilityState={{ selected: session.id === sessionId }}
                        onPress={() => {
                          setSelectedSessionId(session.id);
                          setSessionPickerOpen(false);
                        }}>
                        <Text style={styles.rowLabel}>
                          {sessionLabel(session)}{session.status === 'completed' ? ' · Conclusa' : ''}
                        </Text>
                        {session.id === sessionId && <CheckCheck size={16} color={colors.brassLight} />}
                      </TouchableOpacity>
                    ))}
                  </ScrollView>
                  <TouchableOpacity style={styles.playerTab} accessibilityRole="button"
                    onPress={() => setSessionPickerOpen(false)}>
                    <Text style={styles.rowLabel}>Chiudi</Text>
                  </TouchableOpacity>
                </View>
              </View>
            </Modal>
          </ScrollView>
        ) : (
          <>
            <View style={styles.chatHeader}>
              <TouchableOpacity style={styles.refreshBtn} accessibilityRole="button"
                accessibilityLabel="Torna ai giocatori" onPress={() => openTarget(undefined)}
                disabled={isSending || broadcastSending}>
                <ChevronLeft size={20} color={colors.brassLight} />
              </TouchableOpacity>
              <View style={styles.chatHeaderLeft}>
                <Lock size={13} color={colors.brassLight} />
                <Text style={styles.chatPlayerTitle} numberOfLines={1}>
                  {activeTarget.isBroadcast
                    ? `Invia al tavolo · ${tablePlayers.length}`
                    : [activeTarget.playerName, activeTarget.charName].filter(Boolean).join(' · ')}
                </Text>
              </View>
              <View style={styles.encryptedTag}>
                <Text style={styles.encryptedText}>
                  {activeTarget.isBroadcast ? 'MULTICAST' : 'CANALE SEGRETO'}
                </Text>
              </View>
            </View>

            {/* Conversation Stream */}
            <ScrollView
              ref={scrollViewRef}
              style={styles.messagesList}
              contentContainerStyle={styles.messagesContent}
              showsVerticalScrollIndicator={false}
              onContentSizeChange={() => {
                if (currentConversationMessages.length > 0) {
                  scrollViewRef.current?.scrollToEnd({ animated: false });
                } else {
                  scrollViewRef.current?.scrollTo({ y: 0, animated: false });
                }
              }}
            >
              {isLoading && currentConversationMessages.length === 0 ? (
                <View style={styles.loadingContainer}>
                  <ActivityIndicator size="small" color={colors.brassBase} />
                  <Text style={styles.loadingText}>Recupero sussurri cifrati...</Text>
                </View>
              ) : currentConversationMessages.length === 0 ? (
                <View style={styles.emptyContainer}>
                  <Eye size={28} color={colors.stoneBorder} />
                  <Text style={styles.emptyTitle}>
                    {activeTarget.isBroadcast ? 'Invia un sussurro ai giocatori del tavolo' : 'Nessun messaggio'}
                  </Text>
                  <Text style={styles.emptyDesc}>
                    {activeTarget.isBroadcast
                      ? tablePlayers.map((player) => player.playerName).join(', ')
                      : 'Scrivi un sussurro o scegli una risposta rapida.'}
                  </Text>
                </View>
              ) : (
                currentConversationMessages.map((msg) => {
                  const isGm = msg.sender_id === currentGmId;
                  const isOptimistic = msg.id.startsWith('optimistic-');

                  return (
                    <View
                      key={msg.id}
                      style={[
                        styles.msgRow,
                        isGm ? styles.msgRowGm : styles.msgRowPlayer,
                      ]}
                    >
                      <View
                        style={[
                          styles.msgBubble,
                          isGm ? styles.msgBubbleGm : styles.msgBubblePlayer,
                        ]}
                      >
                        <View style={styles.msgBubbleHeader}>
                          <Text
                            style={[
                              styles.msgSender,
                              isGm ? styles.senderGm : styles.senderPlayer,
                            ]}
                          >
                            {getSenderLabel(msg)}{msg.archived_at ? " · Archivio" : ""}
                          </Text>
                          {isOptimistic && (
                            <Text style={styles.optimisticText}>Invio...</Text>
                          )}
                        </View>
                        <Text style={styles.msgText}>{msg.message}</Text>
                        {!isGm && !isOptimistic ? (
                          <TouchableOpacity
                            style={styles.safetyAction}
                            onPress={() => handleWhisperSafety(msg)}
                            accessibilityRole="button"
                            accessibilityLabel="Segnala o blocca questo account"
                          >
                            <Flag size={12} color={colors.parchmentMuted} />
                            <Text style={styles.safetyActionText}>Segnala o blocca</Text>
                          </TouchableOpacity>
                        ) : null}
                        <View style={styles.msgFooter}>
                          <Text style={styles.msgTime}>
                            {formatMessageTime(msg.created_at)}
                          </Text>
                          {isGm && (
                            <CheckCheck size={11} color={colors.brassLight} style={styles.checkIcon} />
                          )}
                        </View>
                      </View>
                    </View>
                  );
                })
              )}
            </ScrollView>

            {/* Preset Rapidi di Risposta del Master */}
            <View style={styles.quickReplyRow}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.quickReplyScroll}
              >
                {GM_QUICK_PRESETS.map((tmpl, idx) => (
                  <TouchableOpacity
                    key={idx}
                    style={styles.templateChip}
                    onPress={() => handleApplyPreset(tmpl)}
                    disabled={isSending || broadcastSending || !canSendToActiveTarget}
                    activeOpacity={0.75}
                    hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                    accessibilityRole="button"
                    accessibilityLabel={`Preset risposta Master: ${tmpl}`}
                  >
                    <Sparkles size={12} color={colors.brassLight} style={styles.presetIcon} />
                    <Text style={styles.templateText}>{tmpl}</Text>
                  </TouchableOpacity>
                ))}
              </ScrollView>
            </View>

            {/* Input Bar */}
            <View style={styles.inputBar}>
              <TextInput
                style={styles.textInput}
                placeholder={
                  activeTarget.isBroadcast
                    ? canSendToActiveTarget
                      ? 'Sussurra segretamente a TUTTO il tavolo...'
                      : 'Invio al tavolo non disponibile'
                    : canSendToActiveTarget
                      ? `Rispondi a ${activeTarget.charName || activeTarget.playerName}...`
                      : 'Conversazione in sola lettura'
                }
                placeholderTextColor={colors.parchmentMuted}
                value={replyText}
                onChangeText={setReplyText}
                editable={!isSending && !broadcastSending && canSendToActiveTarget}
                multiline
                maxLength={600}
                accessibilityLabel="Messaggio sussurro segreto dal Game Master"
              />
              <TouchableOpacity
                style={[
                  styles.sendBtn,
                  (!replyText.trim() || isSending || broadcastSending || !canSendToActiveTarget) && styles.sendBtnDisabled,
                ]}
                onPress={handleSend}
                disabled={!replyText.trim() || isSending || broadcastSending || !canSendToActiveTarget}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Invia sussurro"
              >
                {isSending || broadcastSending ? (
                  <ActivityIndicator size="small" color={colors.void} />
                ) : (
                  <Send
                    size={18}
                    color={replyText.trim() && canSendToActiveTarget ? colors.void : colors.stoneBorder}
                  />
                )}
              </TouchableOpacity>
            </View>
          </>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.void,
  },
  keyboardAvoid: {
    flex: 1,
  },
  campaignBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.stoneSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
    paddingHorizontal: 12,
    paddingVertical: 6,
    gap: 8,
  },
  campaignBarText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
  refreshBtn: {
    minWidth: 40,
    minHeight: 40,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  directory: { padding: 12, gap: 8 },
  sectionLabel: { color: colors.parchmentLight, fontSize: 14, fontWeight: '700', marginTop: 8 },
  rowLabel: { flex: 1, color: colors.parchmentLight, fontSize: 14, fontWeight: '600' },
  rowDetails: { flex: 1 },
  rowSubtitle: { color: colors.parchmentMuted, fontSize: 12, marginTop: 2 },
  search: {
    color: colors.parchmentLight, backgroundColor: colors.stoneSurface, borderColor: colors.stoneBorder,
    borderWidth: 1, borderRadius: 8, minHeight: 44, paddingHorizontal: 12,
  },
  modalBackdrop: { flex: 1, justifyContent: 'center', backgroundColor: '#0009', padding: 24 },
  modalSheet: { backgroundColor: colors.stone, borderRadius: 12, padding: 14, gap: 8, maxHeight: '75%' },
  sessionList: { flexGrow: 0 },
  playerTab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 40,
    borderRadius: 8,
  },
  playerTabBroadcast: {
    borderColor: colors.brassDark,
  },
  unreadBadge: {
    backgroundColor: colors.crimson,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 10,
    marginLeft: 3,
    minWidth: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  unreadBadgeText: {
    fontSize: 10,
    fontWeight: '900',
    color: colors.parchmentLight,
  },
  chatHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: colors.stoneSurface,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  chatHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  chatPlayerTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brassLight,
    flex: 1,
  },
  encryptedTag: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassDark,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 4,
    marginLeft: 8,
  },
  encryptedText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.4,
  },
  messagesList: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 12,
  },
  loadingContainer: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 12,
    color: colors.parchmentMuted,
  },
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
    paddingHorizontal: 24,
    gap: 8,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.parchmentLight,
    textAlign: 'center',
  },
  emptyDesc: {
    fontSize: 12,
    color: colors.parchmentMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  msgRow: {
    flexDirection: 'row',
  },
  msgRowGm: {
    justifyContent: 'flex-end',
  },
  msgRowPlayer: {
    justifyContent: 'flex-start',
  },
  msgBubble: {
    maxWidth: '82%',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  msgBubbleGm: {
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderBottomRightRadius: 2,
  },
  msgBubblePlayer: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderBottomLeftRadius: 2,
  },
  msgBubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  msgSender: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  senderGm: {
    color: colors.brassLight,
  },
  senderPlayer: {
    color: colors.parchmentLight,
  },
  optimisticText: {
    fontSize: 11,
    color: colors.brassLight,
    fontStyle: 'italic',
  },
  msgText: {
    fontSize: 13.5,
    color: colors.parchmentLight,
    lineHeight: 19,
  },
  safetyAction: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingTop: 8,
    minHeight: 32,
    alignSelf: 'flex-start',
  },
  safetyActionText: { color: colors.parchmentMuted, fontSize: 11, textDecorationLine: 'underline' },
  msgFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 5,
  },
  msgTime: {
    fontSize: 11,
    color: colors.parchmentMuted,
  },
  checkIcon: {
    marginLeft: 2,
  },
  quickReplyRow: {
    backgroundColor: colors.stone,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingVertical: 8,
  },
  quickReplyScroll: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  templateChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.brassDark,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 38,
    borderRadius: 18,
  },
  presetIcon: {
    marginRight: 5,
  },
  templateText: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.parchmentLight,
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    backgroundColor: colors.stoneSurface,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    gap: 8,
  },
  textInput: {
    flex: 1,
    backgroundColor: colors.stone,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 13.5,
    color: colors.parchmentLight,
    maxHeight: 90,
  },
  sendBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.brassBase,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: colors.brassBase,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 3,
  },
  sendBtnDisabled: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    shadowOpacity: 0,
    elevation: 0,
  },
});

export default GmWhispersInboxScreen;

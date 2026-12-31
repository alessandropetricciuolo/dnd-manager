import React, { useState, useRef, useEffect, useCallback } from 'react';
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
  AppState,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  Lock,
  Send,
  EyeOff,
  Sparkles,
  ShieldCheck,
  Crown,
  RefreshCw,
  ChevronDown,
  Flag,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { useAuth } from '../../contexts/AuthContext';
import { useCampaign } from '../../contexts/CampaignContext';
import { useFocusEffect } from '@react-navigation/native';

import { supabase } from '../../api/supabase';
import { useRealtimeWhispers } from '../../hooks/useRealtimeWhispers';
import { CampaignSelectorModal } from '../../components/common/CampaignSelectorModal';
import { blockWhisperUser, reportWhisper } from '../../api/whisperSafety';
import { showWhisperRules } from '../../lib/whisper-rules-prompt';

const QUICK_PRESETS = [
  'Tiro furtivo',
  'Percezione passiva',
  'Azione segreta',
  'Uso componente misteriosa',
  'Esamino la stanza di nascosto',
  'Preparo un incantesimo verbale sottovoce',
];

export const PlayerWhisperScreen: React.FC = () => {
  const { activeCampaignId, eligibleSheetCampaigns, assignedCharactersMap, refreshCampaigns } = useCampaign();
  const activeCampaign = eligibleSheetCampaigns.find(c => c.id === activeCampaignId) ?? eligibleSheetCampaigns[0];
  const activeCharacter = activeCampaign ? assignedCharactersMap[activeCampaign.id]?.[0] : null;

  useFocusEffect(useCallback(() => {
    void refreshCampaigns();
    const listener = AppState.addEventListener('change', state => {
      if (state === 'active') void refreshCampaigns();
    });
    return () => listener.remove();
  }, [refreshCampaigns]));

  return <PlayerConversation key={activeCharacter?.id ?? 'empty'} campaignId={activeCampaign?.id} />;
};

function PlayerConversation({ campaignId }: { campaignId?: string }) {
  const { user } = useAuth();
  const { eligibleSheetCampaigns, assignedCharactersMap, refreshCampaigns } = useCampaign();
  const activeCampaign = eligibleSheetCampaigns.find(c => c.id === campaignId);
  const activeCharacter = campaignId ? assignedCharactersMap[campaignId]?.[0] : null;
  const [inputText, setInputText] = useState('');
  const [campaignModalVisible, setCampaignModalVisible] = useState<boolean>(false);
  const scrollViewRef = useRef<any>(null);

  const effectiveGmId = activeCampaign?.gm_id || '';
  const effectiveCampaignTitle = activeCampaign?.name || 'Nessuna campagna attiva';
  const effectiveCampaignId = activeCampaign?.id || '';
  const canSendWhisper = Boolean(user?.id && activeCharacter?.assigned_to === user.id && effectiveCampaignId && effectiveGmId);

  // Realtime hook for whispers between Player and GM
  const {
    messages,
    sendWhisper,
    isSending,
    isLoading,
    error,
    refreshMessages,
    refreshBlockedUsers,
  } = useRealtimeWhispers({
    campaignId: canSendWhisper ? effectiveCampaignId : null,
    partnerId: effectiveGmId || null,
    autoMarkRead: !campaignModalVisible,
  });

  useFocusEffect(useCallback(() => {
    if (!canSendWhisper || !activeCharacter) return;
    let active = true;
    const timer = setInterval(async () => {
      if (AppState.currentState !== 'active') return;
      const { data, error } = await supabase.from('campaign_characters')
        .select('id, campaigns!inner(id)')
        .is('campaigns.concluded_at', null)
        .eq('id', activeCharacter.id).eq('assigned_to', user?.id).maybeSingle();
      if (!active || error) return;
      if (!data) {
        void refreshMessages();
        void refreshCampaigns();
      }
    }, 15_000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [canSendWhisper, activeCharacter?.id, user?.id, refreshMessages, refreshCampaigns]));

  // Auto-scroll to latest message on messages update
  useEffect(() => {
    const timer = setTimeout(() => {
      scrollViewRef.current?.scrollToEnd({ animated: true });
    }, 120);
    return () => clearTimeout(timer);
  }, [messages.length]);

  const handleSend = useCallback(async () => {
    const textToSend = inputText.trim();
    if (!textToSend || isSending) return;
    if (!canSendWhisper) {
      Alert.alert(
        'Canale non disponibile',
        'Seleziona una campagna attiva con un Game Master assegnato prima di inviare un sussurro.',
        [
          { text: 'OK' },
          { text: 'Scegli Campagna', onPress: () => setCampaignModalVisible(true) },
        ]
      );
      return;
    }

    const res = await sendWhisper(effectiveCampaignId, effectiveGmId, textToSend);
    if (res.success) {
      setInputText('');
      setTimeout(() => {
        scrollViewRef.current?.scrollToEnd({ animated: true });
      }, 100);
    } else if (res.requiresRules) {
      showWhisperRules();
    } else {
      void refreshCampaigns();
      Alert.alert('Invio non riuscito', res.error || 'Impossibile inviare il sussurro. Il testo è stato conservato.');
    }
  }, [inputText, isSending, canSendWhisper, sendWhisper, effectiveCampaignId, effectiveGmId, refreshCampaigns]);

  const handleApplyPreset = (preset: string) => {
    setInputText((prev) => (prev ? `${prev} - ${preset}` : preset));
  };

  const handleWhisperSafety = (whisperId: string, otherUserId: string) => {
    if (!user?.id || !whisperId || !otherUserId || otherUserId === user.id) return;
    Alert.alert('Sussurro', 'Come vuoi procedere?', [
      { text: 'Annulla', style: 'cancel' },
      { text: 'Segnala', onPress: () => {
        void reportWhisper({
          reporterId: user.id,
          reportedUserId: otherUserId,
          whisperId,
          campaignId: effectiveCampaignId,
        }).then(() => Alert.alert('Segnalazione inviata', 'Il team potrà esaminare il messaggio segnalato.'))
          .catch(() => Alert.alert('Invio non riuscito', 'Non siamo riusciti a inviare la segnalazione. Riprova.'));
      } },
      { text: 'Blocca', style: 'destructive', onPress: () => {
        Alert.alert('Bloccare questo account?', 'I nuovi sussurri tra voi verranno impediti.', [
          { text: 'Annulla', style: 'cancel' },
          { text: 'Blocca account', style: 'destructive', onPress: () => {
            void blockWhisperUser(user.id, otherUserId)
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

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      <KeyboardAvoidingView
        style={styles.keyboardAvoid}
        behavior="padding"
        keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 138}
      >
        {/* Secrecy Warning Header with Campaign Switcher */}
        <View style={styles.securityBanner}>
          <View style={styles.securityIconBox}>
            <Lock size={13} color={colors.brassLight} />
          </View>
          <TouchableOpacity
            style={styles.securityTextContainer}
            onPress={() => setCampaignModalVisible(true)}
            activeOpacity={0.7}
            accessibilityRole="button"
            accessibilityLabel={`Cambia campagna attiva, attuale: ${effectiveCampaignTitle}`}
          >
            <Text style={styles.securityBannerText}>
              CANALE CIFRATO CON IL MASTER • NESSUN ALTRO GIOCATORE PUÒ LEGGERE
            </Text>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 }}>
              <Text style={styles.securitySubtext} numberOfLines={1}>
                {activeCharacter?.name || 'Avventuriero'} • {effectiveCampaignTitle}
              </Text>
              <ChevronDown size={12} color={colors.brassLight} />
            </View>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.refreshIconBtn}
            onPress={refreshMessages}
            activeOpacity={0.7}
            hitSlop={{ top: 6, bottom: 6, left: 6, right: 6 }}
            accessibilityRole="button"
            accessibilityLabel="Aggiorna sussurri"
          >
            <RefreshCw size={15} color={colors.parchmentMuted} />
          </TouchableOpacity>
        </View>

        {/* Messages Feed */}
        <ScrollView
          ref={scrollViewRef}
          style={styles.messagesContainer}
          contentContainerStyle={styles.messagesContent}
          showsVerticalScrollIndicator={false}
          onContentSizeChange={() => {
            if (messages.length > 0) {
              scrollViewRef.current?.scrollToEnd({ animated: false });
            } else {
              scrollViewRef.current?.scrollTo({ y: 0, animated: false });
            }
          }}
        >
          {!canSendWhisper ? (
            <View style={styles.emptyStateContainer}>
              <EyeOff size={32} color={colors.brassBase} />
              <Text style={styles.emptyStateTitle}>
                {!effectiveCampaignId
                  ? 'Nessun PG assegnato'
                  : 'Game Master non assegnato'}
              </Text>
              <Text style={styles.emptyStateDesc}>
                {!effectiveCampaignId
                  ? 'Potrai inviare Whisper al GM quando avrai un PG assegnato.'
                  : 'Questa campagna non ha ancora un Game Master valido associato. Seleziona un’altra campagna o contatta lo staff.'}
              </Text>
              {eligibleSheetCampaigns.length > 0 && <TouchableOpacity
                style={[styles.presetChip, { marginTop: 8 }]}
                onPress={() => setCampaignModalVisible(true)}
                accessibilityRole="button"
                accessibilityLabel="Seleziona campagna"
              >
                <Text style={styles.presetText}>Scegli Campagna</Text>
              </TouchableOpacity>}
            </View>
          ) : isLoading && messages.length === 0 ? (
            <View style={styles.centerLoading}>
              <ActivityIndicator size="small" color={colors.brassBase} />
              <Text style={styles.loadingText}>Connessione al canale arcano...</Text>
            </View>
          ) : messages.length === 0 ? (
            <View style={styles.emptyStateContainer}>
              <EyeOff size={32} color={colors.stoneBorder} />
              <Text style={styles.emptyStateTitle}>Nessun sussurro ancora scambiato</Text>
              <Text style={styles.emptyStateDesc}>
                I sussurri sono comunicazioni private tra te e il Dungeon Master.
                Usali per tiri segreti, intenzioni celate o osservazioni riservate.
              </Text>
            </View>
          ) : (
            messages.map((msg) => {
              const isMe = msg.sender_id === (user?.id || 'demo-player-1');
              const isOptimistic = msg.id.startsWith('optimistic-');

              return (
                <View
                  key={msg.id}
                  style={[
                    styles.messageRow,
                    isMe ? styles.messageRowMe : styles.messageRowGm,
                  ]}
                >
                  {!isMe && (
                    <View style={styles.gmAvatar}>
                      <Crown size={12} color={colors.brassLight} />
                    </View>
                  )}
                  <View
                    style={[
                      styles.messageBubble,
                      isMe ? styles.messageBubbleMe : styles.messageBubbleGm,
                    ]}
                  >
                    <View style={styles.bubbleHeader}>
                      <Text
                        style={[
                          styles.messageSender,
                          isMe ? styles.senderMe : styles.senderGm,
                        ]}
                      >
                        {isMe
                          ? `Tu (${activeCharacter?.name || 'Eroe'})`
                          : 'Game Master'}
                      </Text>
                      {isOptimistic && (
                        <Text style={styles.optimisticTag}>Invio...</Text>
                      )}
                    </View>
                    <Text style={styles.messageText}>{msg.message}</Text>
                    {!isMe && !isOptimistic ? (
                      <TouchableOpacity
                        style={styles.safetyAction}
                        onPress={() => handleWhisperSafety(msg.id, msg.sender_id)}
                        accessibilityRole="button"
                        accessibilityLabel="Segnala o blocca questo account"
                      >
                        <Flag size={12} color={colors.parchmentMuted} />
                        <Text style={styles.safetyActionText}>Segnala o blocca</Text>
                      </TouchableOpacity>
                    ) : null}
                    <View style={styles.bubbleFooter}>
                      <Text style={styles.messageTime}>
                        {formatMessageTime(msg.created_at)}
                      </Text>
                      {isMe && (
                        <ShieldCheck size={11} color={colors.brassDark} style={styles.checkIcon} />
                      )}
                    </View>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        {canSendWhisper && <>
        <View style={styles.presetsContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.presetsScroll}
          >
            {QUICK_PRESETS.map((preset, idx) => (
              <TouchableOpacity
                key={idx}
                style={styles.presetChip}
                onPress={() => handleApplyPreset(preset)}
                activeOpacity={0.75}
                hitSlop={{ top: 4, bottom: 4, left: 2, right: 2 }}
                accessibilityRole="button"
                accessibilityLabel={`Preset sussurro: ${preset}`}
              >
                <Sparkles size={12} color={colors.brassLight} style={styles.presetSparkle} />
                <Text style={styles.presetText}>{preset}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>

        {error ? (
          <View style={[styles.presetsContainer, { paddingHorizontal: 14, borderBottomWidth: 1, borderBottomColor: colors.crimson }]}>
            <Text style={{ color: colors.crimsonLight, fontSize: 12 }}>{error}</Text>
          </View>
        ) : null}

        {/* Input Bar */}
        <View style={styles.inputBar}>
          <TextInput
            style={styles.inputField}
            placeholder={canSendWhisper ? 'Invia un sussurro segreto al GM...' : 'Seleziona una campagna con un GM valido...'}
            placeholderTextColor={colors.parchmentMuted}
            value={inputText}
            onChangeText={setInputText}
            editable={canSendWhisper}
            multiline
            maxLength={600}
            accessibilityLabel="Messaggio sussurro segreto al Game Master"
          />
          <TouchableOpacity
            style={[
              styles.sendButton,
              (!canSendWhisper || !inputText.trim() || isSending) && styles.sendButtonDisabled,
            ]}
            onPress={handleSend}
            disabled={!canSendWhisper || !inputText.trim() || isSending}
            activeOpacity={0.8}
            accessibilityRole="button"
            accessibilityLabel="Invia sussurro"
          >
            {isSending ? (
              <ActivityIndicator size="small" color={colors.void} />
            ) : (
              <Send
                size={18}
                color={canSendWhisper && inputText.trim() ? colors.void : colors.stoneBorder}
              />
            )}
          </TouchableOpacity>
        </View>
        </>}
      </KeyboardAvoidingView>

      {/* Campaign Selector Modal */}
      <CampaignSelectorModal
        whisperCampaigns={eligibleSheetCampaigns}
        visible={campaignModalVisible}
        onClose={() => setCampaignModalVisible(false)}
      />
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
  securityBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.stoneSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.brassDark,
    paddingVertical: 10,
    paddingHorizontal: 12,
    gap: 8,
  },
  securityIconBox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  securityTextContainer: {
    flex: 1,
    paddingVertical: 2,
  },
  securityBannerText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.5,
  },
  securitySubtext: {
    fontSize: 11,
    color: colors.parchmentMuted,
    marginTop: 1,
  },
  refreshIconBtn: {
    minWidth: 40,
    minHeight: 40,
    padding: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  messagesContainer: {
    flex: 1,
  },
  messagesContent: {
    padding: 16,
    paddingBottom: 24,
    gap: 12,
  },
  centerLoading: {
    paddingVertical: 40,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: {
    fontSize: 12,
    color: colors.parchmentMuted,
  },
  emptyStateContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 30,
    gap: 10,
  },
  emptyStateTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: colors.parchmentLight,
    textAlign: 'center',
  },
  emptyStateDesc: {
    fontSize: 12,
    color: colors.parchmentMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  messageRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 8,
  },
  messageRowMe: {
    justifyContent: 'flex-end',
  },
  messageRowGm: {
    justifyContent: 'flex-start',
  },
  gmAvatar: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.brassBase,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 2,
  },
  messageBubble: {
    maxWidth: '82%',
    borderRadius: 12,
    paddingHorizontal: 13,
    paddingVertical: 10,
  },
  messageBubbleMe: {
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderBottomRightRadius: 2,
  },
  messageBubbleGm: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderBottomLeftRadius: 2,
  },
  bubbleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
    gap: 8,
  },
  messageSender: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  senderMe: {
    color: colors.brassLight,
  },
  senderGm: {
    color: colors.brassLight,
  },
  optimisticTag: {
    fontSize: 11,
    color: colors.brassLight,
    fontStyle: 'italic',
  },
  messageText: {
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.parchmentLight,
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
  bubbleFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: 4,
    marginTop: 5,
  },
  messageTime: {
    fontSize: 11,
    color: colors.parchmentMuted,
  },
  checkIcon: {
    marginLeft: 2,
  },
  presetsContainer: {
    backgroundColor: colors.stone,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingVertical: 8,
  },
  presetsScroll: {
    paddingHorizontal: 12,
    gap: 8,
    alignItems: 'center',
  },
  presetChip: {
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
  presetSparkle: {
    marginRight: 5,
  },
  presetText: {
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
  inputField: {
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
  sendButton: {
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
  sendButtonDisabled: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    shadowOpacity: 0,
    elevation: 0,
  },
});

export default PlayerWhisperScreen;

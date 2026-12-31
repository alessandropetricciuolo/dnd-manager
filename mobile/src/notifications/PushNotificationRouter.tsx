import { useEffect } from 'react';
import { createNavigationContainerRef } from '@react-navigation/native';
import { useCampaign } from '../contexts/CampaignContext';
import { useAuth } from '../contexts/AuthContext';
import { usePushNotifications } from '../contexts/PushNotificationsContext';
import { useTutorial } from '../contexts/TutorialContext';
import { supabase } from '../api/supabase';

export const mobileNavigationRef = createNavigationContainerRef<any>();

export function PushNotificationRouter() {
  const { campaigns, selectCampaign, isLoading } = useCampaign();
  const { role, activeMode, switchMode } = useAuth();
  const { notificationTarget: target, consumeTarget, navigationReady } = usePushNotifications();
  const { dismissActiveTour } = useTutorial();
  useEffect(() => {
    if (!target || isLoading || !navigationReady || !mobileNavigationRef.isReady()) return;
    dismissActiveTour();
    const gm = (role === 'gm' || role === 'admin') && activeMode === 'gm';
    if ((target.kind === 'tamagotchi_need' || target.kind === 'tamagotchi_dying') && gm) {
      switchMode('player');
      return;
    }
    const campaign = campaigns.find(c => c.id === target.campaignId);
    if (!campaign) { consumeTarget(); return; }
    if (target.kind === 'whisper' && (role === 'gm' || role === 'admin')) {
      const mode = campaign.gm_id === target.recipientId ? 'gm' : 'player';
      if (mode !== activeMode) {
        switchMode(mode);
        return;
      }
    }
    let cancelled = false;
    const open = async () => {
      let targetPlayerId: string | undefined;
      if (target.kind === 'whisper' && target.whisperId) {
        const { data } = await supabase.from('secret_whispers').select('sender_id')
          .eq('id', target.whisperId).eq('campaign_id', campaign.id)
          .eq('receiver_id', target.recipientId).is('archived_at', null).maybeSingle();
        if (cancelled) return;
        if (!data) { consumeTarget(); return; }
        targetPlayerId = data.sender_id;
      }
      if (cancelled) return;
      await selectCampaign(target.campaignId);
      if (cancelled) return;
      if (target.kind === 'whisper') {
        mobileNavigationRef.navigate(gm ? 'GmTabs' : 'PlayerTabs', {
          screen: gm ? 'GmWhispers' : 'PlayerWhisper',
          ...(gm && { params: { openInbox: true, sessionId: undefined, targetPlayerId } }),
        });
      } else if (target.kind === 'tamagotchi_need' && target.characterId && target.stat) {
        mobileNavigationRef.navigate('PlayerTabs', {
          screen: 'CharacterTamagotchi',
          params: {
            notificationCharacterId: target.characterId,
            notificationStat: target.stat,
          },
        });
      } else if (target.kind === 'tamagotchi_dying' && target.characterId) {
        mobileNavigationRef.navigate('PlayerTabs', {
          screen: 'CharacterTamagotchi',
          params: { notificationCharacterId: target.characterId, notificationStat: undefined },
        });
      } else {
        mobileNavigationRef.navigate(
          gm ? 'GmXpAttendance' : 'Sessions',
          target.sessionId ? { notificationSessionId: target.sessionId } : undefined
        );
      }
      consumeTarget();
    };
    void open();
    return () => { cancelled = true; };
  }, [target, isLoading, campaigns, role, activeMode, switchMode, selectCampaign, consumeTarget, navigationReady, dismissActiveTour]);
  return null;
}

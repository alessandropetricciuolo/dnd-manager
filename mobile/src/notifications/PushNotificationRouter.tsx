import { useEffect } from 'react';
import { createNavigationContainerRef } from '@react-navigation/native';
import { useCampaign } from '../contexts/CampaignContext';
import { useAuth } from '../contexts/AuthContext';
import { usePushNotifications } from '../contexts/PushNotificationsContext';
import { useTutorial } from '../contexts/TutorialContext';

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
    if (!campaigns.some(c => c.id === target.campaignId)) { consumeTarget(); return; }
    let cancelled = false;
    void Promise.resolve(selectCampaign(target.campaignId)).then(() => {
      if (cancelled) return;
      if (target.kind === 'whisper') {
        mobileNavigationRef.navigate(gm ? 'GmTabs' : 'PlayerTabs', {
          screen: gm ? 'GmWhispers' : 'PlayerWhisper',
          ...(gm && { params: { openInbox: true, sessionId: undefined, targetPlayerId: undefined } }),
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
    });
    return () => { cancelled = true; };
  }, [target, isLoading, campaigns, role, activeMode, switchMode, selectCampaign, consumeTarget, navigationReady, dismissActiveTour]);
  return null;
}

import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import * as Device from 'expo-device';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { useAuth } from './AuthContext';
import { useWhisperBadge } from '../notifications/useWhisperBadge';
import { allowPushRegistration, registerPushDevice, pushPreferencesKey, unregisterCurrentPushDevice } from '../notifications/deviceRegistration';
import {
  applyPreferences, defaultPreferences, parseStoredPreferences, serverPreferences,
  type Preferences, type StoredPreferences,
} from '../lib/push-preferences';

Notifications.setNotificationHandler({ handleNotification: async ({ request }) => ({
  shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true,
  shouldSetBadge: request.content.data?.kind === 'whisper' && typeof request.content.badge === 'number',
}) });

type Target = {
  kind: 'whisper' | 'session_changed' | 'session_reminder' | 'tamagotchi_need' | 'tamagotchi_dying' | 'tavern_milestone';
  campaignId: string;
  sessionId?: string;
  whisperId?: string;
  characterId?: string;
  stat?: 'hunger' | 'energy' | 'happiness' | 'hygiene';
  recipientId: string;
  id: string;
};
type PushContext = Preferences & {
  unreadWhispers: number;
  refreshUnreadWhispers: () => Promise<void>;
  enabled: boolean; preferences: Preferences; loading: boolean; error: string | null;
  enableNotifications: () => Promise<void>; disableNotifications: () => Promise<void>;
  updatePreferences: (next: Partial<Preferences>) => Promise<void>;
  notificationTarget: Target | null; consumeTarget: () => void;
  navigationReady: boolean; setNavigationReady: () => void;
};
const Context = createContext<PushContext | null>(null);

export function PushNotificationsProvider({ children }: { children: React.ReactNode }) {
  const { user, profile } = useAuth();
  const [enabled, setEnabled] = useState(false);
  const [preferences, setPreferences] = useState<StoredPreferences>(defaultPreferences);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notificationTarget, setTarget] = useState<Target | null>(null);
  const [navigationReady, setReady] = useState(false);
  const consumeTarget = useCallback(() => setTarget(null), []);
  const setNavigationReady = useCallback(() => setReady(true), []);
  const actor = useRef(user?.id);
  actor.current = user?.id;
  const consumed = useRef<string | null>(null);
  const generation = useRef(0);
  const { unread, refresh } = useWhisperBadge(user?.id, enabled && preferences.whispers && !profile?.notifications_disabled);

  const register = useCallback(async (prefs: StoredPreferences, ask: boolean, userId: string, devicePushToken?: Notifications.DevicePushToken) => {
    if (!Device.isDevice || Platform.OS === 'web') throw new Error('Le push richiedono una build installata su un dispositivo fisico.');
    const projectId = Constants.easConfig?.projectId || Constants.expoConfig?.extra?.eas?.projectId;
    if (!projectId) throw new Error('Il progetto Expo deve essere collegato prima di attivare le push.');
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('campaigns', { name: 'Campagne e sussurri', importance: Notifications.AndroidImportance.DEFAULT });
      await Notifications.setNotificationChannelAsync('whispers', {
        name: 'Whisper', importance: Notifications.AndroidImportance.HIGH,
        showBadge: true, sound: 'default', enableVibrate: true,
        lockscreenVisibility: Notifications.AndroidNotificationVisibility.PUBLIC,
      });
    }
    let permission = await Notifications.getPermissionsAsync();
    if (!permission.granted && ask && permission.canAskAgain) {
      permission = await Notifications.requestPermissionsAsync({
        ios: { allowAlert: true, allowSound: true, allowBadge: true },
      });
    }
    if (!permission.granted) throw new Error('Consenti le notifiche nelle impostazioni del dispositivo.');
    const token = (await Notifications.getExpoPushTokenAsync({ projectId, devicePushToken })).data;
    if (actor.current !== userId) return;
    await registerPushDevice({ token, platform: Platform.OS, enabled: true, ...serverPreferences(prefs) }, userId);
    if (actor.current !== userId) return;
    setEnabled(true);
    const settings = permission.ios;
    const missing = [
      settings?.allowsAlert === false && 'avvisi',
      settings?.allowsSound === false && 'suoni',
      prefs.whispers && settings?.allowsBadge === false && 'badge',
    ].filter(Boolean);
    setError(missing.length ? 'Controlla nelle impostazioni di iOS: ' + missing.join(', ') + '.' : null);
  }, []);

  useEffect(() => {
    generation.current++;
    setEnabled(false); setPreferences(defaultPreferences); setError(null); setTarget(null);
    if (!user) return;
    allowPushRegistration();
    const userId = user.id;
    const restore = async (devicePushToken?: Notifications.DevicePushToken) => {
      const revision = ++generation.current;
      try {
        const raw = await SecureStore.getItemAsync(pushPreferencesKey(userId));
        if (generation.current !== revision) return;
        if (!raw) return;
        const { preferences: prefs, enabled: wasEnabled } = parseStoredPreferences(raw);
        setPreferences(prefs);
        if (!wasEnabled) { setEnabled(false); return; }
        const permission = await Notifications.getPermissionsAsync();
        if (generation.current !== revision) return;
        if (!permission.granted) {
          setEnabled(false);
          await unregisterCurrentPushDevice();
          setError('Consenti le notifiche nelle impostazioni del dispositivo.');
          return;
        }
        allowPushRegistration();
        await register(prefs, false, userId, devicePushToken);
      } catch (err) {
        if (generation.current === revision) {
          setEnabled(false);
          setError(err instanceof Error ? err.message : 'Notifiche non disponibili.');
        }
      }
    };
    void restore();
    const subscription = AppState.addEventListener('change', state => { if (state === 'active') void restore(); });
    const tokens = Notifications.addPushTokenListener(token => { void restore(token); });
    return () => { generation.current++; subscription.remove(); tokens.remove(); };
  }, [user?.id, register]);

  useEffect(() => {
    const accept = (response: Notifications.NotificationResponse | null) => {
      if (!response || consumed.current === response.notification.request.identifier) return;
      const data = response.notification.request.content.data;
      if (!data || !actor.current || data.recipientId !== actor.current) return;
      if (!['whisper', 'session_changed', 'session_reminder', 'tamagotchi_need', 'tamagotchi_dying', 'tavern_milestone'].includes(String(data.kind)) || typeof data.campaignId !== 'string') return;
      if (data.kind === 'tamagotchi_dying' && typeof data.characterId !== 'string') return;
      if (data.kind === 'tamagotchi_need' && (
        typeof data.characterId !== 'string' ||
        !['hunger', 'energy', 'happiness', 'hygiene'].includes(String(data.stat))
      )) return;
      consumed.current = response.notification.request.identifier;
      setTarget({ ...data, id: consumed.current } as Target);
    };
    void Notifications.getLastNotificationResponseAsync().then(accept);
    const listener = Notifications.addNotificationResponseReceivedListener(accept);
    return () => listener.remove();
  }, [user?.id]);

  const run = async (task: () => Promise<void>) => {
    generation.current++;
    setLoading(true); setError(null);
    try { await task(); } catch (err) { setError(err instanceof Error ? err.message : 'Notifiche non disponibili.'); throw err; }
    finally { setLoading(false); }
  };
  const enableNotifications = () => run(async () => {
    if (!user) throw new Error('Accesso richiesto.');
    allowPushRegistration();
    await register(preferences, true, user.id);
    await SecureStore.setItemAsync(pushPreferencesKey(user.id), JSON.stringify({ ...preferences, enabled: true }));
  });
  const disableNotifications = () => run(async () => {
    if (!user) return;
    await unregisterCurrentPushDevice();
    setEnabled(false);
    await SecureStore.setItemAsync(pushPreferencesKey(user.id), JSON.stringify({ ...preferences, enabled: false }));
  });
  const updatePreferences = (next: Partial<Preferences>) => run(async () => {
    if (!user) return;
    const prefs = applyPreferences(preferences, next);
    if (enabled) await register(prefs, false, user.id);
    await SecureStore.setItemAsync(pushPreferencesKey(user.id), JSON.stringify({ ...prefs, enabled }));
    setPreferences(prefs);
  });
  return <Context.Provider value={{ ...preferences, preferences, enabled, loading, error, enableNotifications, disableNotifications,
    unreadWhispers: unread, refreshUnreadWhispers: refresh,
    updatePreferences, notificationTarget, consumeTarget, navigationReady, setNavigationReady }}>{children}</Context.Provider>;
}
export function usePushNotifications() {
  const context = useContext(Context);
  if (!context) throw new Error('PushNotificationsProvider mancante.');
  return context;
}

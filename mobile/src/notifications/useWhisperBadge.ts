import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { supabase } from '../api/supabase';

export function useWhisperBadge(userId: string | undefined, showBadge: boolean) {
  const [count, setCount] = useState<{ userId: string; unread: number }>();
  const revision = useRef(0);
  const refresh = useCallback(async () => {
    if (!userId || AppState.currentState !== 'active') return;
    const request = ++revision.current;
    try {
      const { data, error } = await supabase.rpc('whisper_unread_count');
      if (request !== revision.current || error || typeof data !== 'number') return;
      setCount({ userId, unread: data });
      // Reconcile even when the count hasn't changed: a late push can overwrite it.
      if (showBadge) await Notifications.setBadgeCountAsync(data);
    } catch {
      // Keep the last confirmed count until the next foreground or realtime sync.
    }
  }, [userId, showBadge]);

  useEffect(() => {
    if (!showBadge && Platform.OS !== 'web') void Notifications.setBadgeCountAsync(0).catch(() => undefined);
    if (!userId) return;
    const sync = () => { void refresh(); };
    const state = AppState.addEventListener('change', next => {
      if (next === 'active') sync();
      else revision.current++;
    });
    const notifications = Notifications.addNotificationReceivedListener(notification => {
      if (notification.request.content.data?.kind === 'whisper') sync();
    });
    const filter = { schema: 'public', table: 'secret_whispers', filter: 'receiver_id=eq.' + userId };
    const channel = supabase.channel('whisper-badge:' + userId)
      .on('postgres_changes', { ...filter, event: 'INSERT' }, sync)
      .on('postgres_changes', { ...filter, event: 'UPDATE' }, sync)
      .on('postgres_changes', { schema: 'public', table: 'secret_whispers', event: 'DELETE' }, sync)
      .on('postgres_changes', { schema: 'public', table: 'whisper_user_blocks', event: '*' }, sync)
      .subscribe(status => { if (status === 'SUBSCRIBED') sync(); });
    sync();
    return () => {
      revision.current++;
      state.remove();
      notifications.remove();
      void supabase.removeChannel(channel);
    };
  }, [userId, showBadge, refresh]);

  return { unread: count?.userId === userId ? count?.unread ?? 0 : 0, refresh };
}

export async function dismissReadWhispers(userId: string, ids: string[]) {
  const presented = await Notifications.getPresentedNotificationsAsync();
  for (const { request } of presented) {
    const data = request.content.data;
    if (data?.kind === 'whisper' && data.recipientId === userId && ids.includes(String(data.whisperId))) {
      await Notifications.dismissNotificationAsync(request.identifier);
    }
  }
}

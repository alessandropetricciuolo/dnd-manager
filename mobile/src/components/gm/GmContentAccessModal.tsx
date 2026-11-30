import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  BookOpen,
  Check,
  Eye,
  Lock,
  Map as MapIcon,
  Search,
  Sparkles,
  Unlock,
  X,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import {
  fetchMobileContentAccess,
  syncMobileContentAccess,
} from '../../api/campaignManage';
import type { MobileContentAccessEntry } from '../../types';

export interface GmContentAccessTarget {
  campaignId: string;
  playerId?: string;
  partyId?: string;
  representativePlayerId?: string;
  titleLabel: string;
  subtitleLabel: string;
}

export interface GmContentAccessModalProps {
  visible: boolean;
  target: GmContentAccessTarget | null;
  onClose: () => void;
  onSaved?: () => void;
}

type AccessFilter = 'unlockable' | 'selective' | 'secret' | 'maps' | 'wiki' | 'all';

export const GmContentAccessModal: React.FC<GmContentAccessModalProps> = ({
  visible,
  target,
  onClose,
  onSaved,
}) => {
  const [items, setItems] = useState<MobileContentAccessEntry[]>([]);
  const [draftOverrides, setDraftOverrides] = useState<Record<string, boolean>>({});
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<AccessFilter>('unlockable');

  const isPartyTarget = Boolean(target?.partyId);
  const lookupPlayerId = target?.playerId || target?.representativePlayerId || null;

  const loadAccess = useCallback(async () => {
    if (!target?.campaignId || !lookupPlayerId) {
      setItems([]);
      return;
    }
    setLoading(true);
    setDraftOverrides({});
    try {
      const loaded = await fetchMobileContentAccess(target.campaignId, lookupPlayerId);
      setItems(loaded);
    } catch (err: any) {
      Alert.alert('Errore', err?.message || 'Impossibile caricare gli sblocchi.');
    } finally {
      setLoading(false);
    }
  }, [target?.campaignId, lookupPlayerId]);

  useEffect(() => {
    if (visible && target) {
      void loadAccess();
    } else if (!visible) {
      setSearch('');
      setFilter('unlockable');
      setDraftOverrides({});
    }
  }, [visible, target, loadAccess]);

  const effectiveGranted = useCallback(
    (item: MobileContentAccessEntry): boolean => {
      if (item.visibility === 'public') return true;
      const key = `${item.type}:${item.id}`;
      if (key in draftOverrides) return draftOverrides[key];
      return item.hasAccess;
    },
    [draftOverrides],
  );

  const toggleItem = (item: MobileContentAccessEntry) => {
    if (item.visibility === 'public') return;
    const key = `${item.type}:${item.id}`;
    const nextVal = !effectiveGranted(item);
    setDraftOverrides((prev) => {
      const next = { ...prev };
      if (!isPartyTarget && nextVal === item.hasAccess) {
        delete next[key];
      } else {
        next[key] = nextVal;
      }
      return next;
    });
  };

  const pendingChanges = useMemo(() => {
    const list: Array<{ id: string; type: 'wiki' | 'map'; granted: boolean }> = [];
    for (const item of items) {
      if (item.visibility === 'public') continue;
      const key = `${item.type}:${item.id}`;
      if (key in draftOverrides) {
        if (isPartyTarget || draftOverrides[key] !== item.hasAccess) {
          list.push({ id: item.id, type: item.type, granted: draftOverrides[key] });
        }
      }
    }
    return list;
  }, [items, draftOverrides, isPartyTarget]);

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (filter === 'unlockable' && it.visibility === 'public') return false;
      if (filter === 'selective' && it.visibility !== 'selective') return false;
      if (filter === 'secret' && it.visibility !== 'secret') return false;
      if (filter === 'maps' && it.type !== 'map') return false;
      if (filter === 'wiki' && it.type !== 'wiki') return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) || it.groupLabel.toLowerCase().includes(q)
      );
    });
  }, [items, filter, search]);

  const handleSave = async () => {
    if (!target || pendingChanges.length === 0) return;
    setSaving(true);
    try {
      const res = await syncMobileContentAccess(target.campaignId, {
        ...(target.partyId ? { partyId: target.partyId } : { playerId: target.playerId }),
        changes: pendingChanges,
      });
      Alert.alert('Sblocchi Salvati', res.message || 'Permessi aggiornati con successo.');
      onSaved?.();
      onClose();
    } catch (err: any) {
      Alert.alert('Errore', err?.message || 'Impossibile salvare gli sblocchi.');
    } finally {
      setSaving(false);
    }
  };

  if (!target) return null;

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.sheetCard}>
          {/* Header */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <Text style={styles.eyebrow}>
                {isPartyTarget ? 'SBLOCCO DI GRUPPO · WIKI & MAPPE' : 'SBLOCCO SELETTIVO · WIKI & MAPPE'}
              </Text>
              <Text style={styles.title} numberOfLines={1}>
                {target.titleLabel}
              </Text>
              <Text style={styles.subtitle} numberOfLines={1}>
                {target.subtitleLabel}
              </Text>
            </View>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Chiudi sblocchi"
            >
              <X size={20} color={colors.parchmentLight} />
            </TouchableOpacity>
          </View>

          {/* Search & Filters */}
          <View style={styles.controlsArea}>
            <View style={styles.searchBox}>
              <Search size={15} color={colors.parchmentMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Cerca voce Wiki o Mappa..."
                placeholderTextColor={colors.parchmentMuted}
                value={search}
                onChangeText={setSearch}
              />
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.filterPillsRow}
            >
              {[
                { key: 'unlockable' as const, label: 'Riservati / Selettivi' },
                { key: 'selective' as const, label: 'Selettivi' },
                { key: 'secret' as const, label: 'Segreti' },
                { key: 'maps' as const, label: 'Solo Mappe' },
                { key: 'wiki' as const, label: 'Solo Wiki' },
                { key: 'all' as const, label: 'Tutti' },
              ].map((chip) => {
                const active = filter === chip.key;
                return (
                  <TouchableOpacity
                    key={chip.key}
                    style={[styles.filterChip, active && styles.filterChipActive]}
                    onPress={() => setFilter(chip.key)}
                  >
                    <Text
                      style={[
                        styles.filterChipText,
                        active && styles.filterChipTextActive,
                      ]}
                    >
                      {chip.label}
                    </Text>
                  </TouchableOpacity>
                );
              })}
            </ScrollView>
          </View>

          {/* Content List */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {loading ? (
              <View style={styles.loadingWrap}>
                <ActivityIndicator color={colors.brassBase} />
                <Text style={styles.loadingText}>Caricamento archivio segreti & mappe...</Text>
              </View>
            ) : filteredItems.length === 0 ? (
              <View style={styles.loadingWrap}>
                <Unlock size={28} color={colors.stoneBorder} />
                <Text style={styles.emptyTitle}>Nessun contenuto in questo filtro</Text>
                <Text style={styles.loadingText}>
                  Le voci pubbliche sono già visibili automaticamente a tutti i membri della campagna Long.
                </Text>
              </View>
            ) : (
              filteredItems.map((item) => {
                const granted = effectiveGranted(item);
                const isPublic = item.visibility === 'public';
                const key = `${item.type}:${item.id}`;
                const isDirty = key in draftOverrides;

                return (
                  <TouchableOpacity
                    key={key}
                    style={[
                      styles.itemRow,
                      granted && !isPublic && styles.itemRowGranted,
                      isDirty && styles.itemRowDirty,
                    ]}
                    disabled={isPublic || saving}
                    onPress={() => toggleItem(item)}
                    activeOpacity={0.78}
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: granted, disabled: isPublic }}
                  >
                    <View style={styles.iconWrap}>
                      {item.type === 'map' ? (
                        <MapIcon size={16} color={colors.brassLight} />
                      ) : (
                        <BookOpen size={16} color={colors.brassBase} />
                      )}
                    </View>

                    <View style={{ flex: 1 }}>
                      <Text style={styles.itemName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <View style={styles.metaBadgesRow}>
                        <Text style={styles.groupTag}>{item.groupLabel}</Text>
                        <View
                          style={[
                            styles.visBadge,
                            item.visibility === 'public'
                              ? styles.visPublic
                              : item.visibility === 'selective'
                                ? styles.visSelective
                                : styles.visSecret,
                          ]}
                        >
                          <Text
                            style={[
                              styles.visText,
                              item.visibility === 'public'
                                ? { color: colors.visibilityPublic }
                                : item.visibility === 'selective'
                                  ? { color: colors.visibilitySelective }
                                  : { color: colors.visibilitySecret },
                            ]}
                          >
                            {item.visibility === 'public'
                              ? 'PUBBLICO'
                              : item.visibility === 'selective'
                                ? 'SELETTIVO'
                                : 'SEGRETO'}
                          </Text>
                        </View>
                      </View>
                    </View>

                    {isPublic ? (
                      <View style={styles.publicIndicator}>
                        <Eye size={14} color={colors.emerald} />
                      </View>
                    ) : (
                      <View style={[styles.checkBox, granted && styles.checkBoxChecked]}>
                        {granted ? (
                          <Check size={15} color={colors.void} strokeWidth={3} />
                        ) : (
                          <Lock size={13} color={colors.parchmentMuted} />
                        )}
                      </View>
                    )}
                  </TouchableOpacity>
                );
              })
            )}
          </ScrollView>

          {/* Footer */}
          <View style={styles.footer}>
            <TouchableOpacity
              style={styles.cancelBtn}
              onPress={onClose}
              disabled={saving}
              activeOpacity={0.75}
            >
              <Text style={styles.cancelText}>Chiudi</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[
                styles.saveBtn,
                (pendingChanges.length === 0 || saving) && styles.saveBtnDisabled,
              ]}
              disabled={pendingChanges.length === 0 || saving}
              onPress={handleSave}
              activeOpacity={0.85}
            >
              {saving ? (
                <ActivityIndicator size="small" color={colors.void} />
              ) : (
                <>
                  <Sparkles size={15} color={colors.void} />
                  <Text style={styles.saveText}>
                    {pendingChanges.length > 0
                      ? `Salva Sblocchi (${pendingChanges.length})`
                      : 'Nessuna Modifica'}
                  </Text>
                </>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.85)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    height: '88%',
    backgroundColor: colors.stoneSurface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1.5,
    borderColor: colors.brassDark,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: colors.stone,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.8,
  },
  title: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.parchmentLight,
    marginTop: 2,
  },
  subtitle: {
    fontSize: 11.5,
    color: colors.parchmentMuted,
    marginTop: 1,
  },
  closeBtn: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlsArea: {
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 10,
    backgroundColor: colors.stone,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
    gap: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.void,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 42,
  },
  searchInput: {
    flex: 1,
    fontSize: 13.5,
    color: colors.parchmentLight,
  },
  filterPillsRow: {
    gap: 8,
  },
  filterChip: {
    paddingHorizontal: 11,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
  },
  filterChipActive: {
    backgroundColor: colors.brassBase,
    borderColor: colors.brassBase,
  },
  filterChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.parchmentMuted,
  },
  filterChipTextActive: {
    color: colors.void,
    fontWeight: '800',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    gap: 8,
    paddingBottom: 24,
  },
  loadingWrap: {
    paddingVertical: 44,
    paddingHorizontal: 20,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  loadingText: {
    fontSize: 12,
    color: colors.parchmentMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  itemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.stone,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 54,
  },
  itemRowGranted: {
    borderColor: 'rgba(16, 185, 129, 0.45)',
    backgroundColor: 'rgba(16, 185, 129, 0.06)',
  },
  itemRowDirty: {
    borderColor: colors.brassBase,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: colors.stoneSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  itemName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  metaBadgesRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 3,
  },
  groupTag: {
    fontSize: 11,
    color: colors.parchmentMuted,
    fontWeight: '600',
  },
  visBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
    borderWidth: 1,
  },
  visPublic: {
    backgroundColor: colors.visibilityPublicBg,
    borderColor: colors.visibilityPublicBorder,
  },
  visSelective: {
    backgroundColor: colors.visibilitySelectiveBg,
    borderColor: colors.visibilitySelectiveBorder,
  },
  visSecret: {
    backgroundColor: colors.visibilitySecretBg,
    borderColor: colors.visibilitySecretBorder,
  },
  visText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  publicIndicator: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBox: {
    width: 30,
    height: 30,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: colors.stoneBorderLight,
    backgroundColor: colors.stoneSurface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkBoxChecked: {
    backgroundColor: colors.emerald,
    borderColor: colors.emerald,
  },
  footer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.stone,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
  },
  cancelBtn: {
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  cancelText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.parchmentMuted,
  },
  saveBtn: {
    flex: 1,
    minHeight: 46,
    borderRadius: 10,
    backgroundColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  saveBtnDisabled: {
    opacity: 0.45,
  },
  saveText: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.void,
  },
});

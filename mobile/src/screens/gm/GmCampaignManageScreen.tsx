import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import {
  Award,
  BookOpen,
  Calendar,
  Check,
  ChevronDown,
  ChevronRight,
  Crown,
  Edit3,
  Eye,
  EyeOff,
  Flag,
  Heart,
  Lock,
  MapPin,
  MessageSquare,
  MoreHorizontal,
  Plus,
  Search,
  Settings,
  Shield,
  Sparkles,
  Trash2,
  Unlock,
  UserCheck,
  UserMinus,
  UserPlus,
  Users,
  X,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import { CAMPAIGN_TYPE_BADGES } from '../../contexts/CampaignContext';
import { useGmCampaigns } from '../../hooks/useGmCampaigns';
import { CampaignSelectorModal } from '../../components/common/CampaignSelectorModal';
import { GmCreateSessionModal } from '../../components/gm/GmCreateSessionModal';
import { GmSessionSignupsModal } from '../../components/gm/GmSessionSignupsModal';
import { GmCharacterSheetReaderModal } from '../../components/gm/GmCharacterSheetReaderModal';
import {
  GmContentAccessModal,
  type GmContentAccessTarget,
} from '../../components/gm/GmContentAccessModal';
import { CampaignGuideModal } from '../../components/player/CampaignGuideModal';
import {
  resolveCharacterMaxHp,
  resolveEffectiveCharacterFields,
} from '../../lib/character-sheet';
import {
  resolveSessionDisplayTitle,
  resolveSessionLocation,
} from '../../lib/session-booking';
import {
  calculateMobileLevelProgress,
  ELDARIA_CAMPAIGN_ID,
} from '../../lib/long-campaign-helpers';
import { resolveImageUrl } from '../../utils/imageUrl';
import type {
  Character,
  MobileManageMember,
  MobileManageParty,
  Session,
} from '../../types';

type ManageSubTab = 'roster' | 'characters' | 'sessions' | 'settings';
type CharacterFilter = 'all' | 'assigned' | 'free';
type SessionListFilter = 'scheduled' | 'completed' | 'cancelled';

const PARTY_COLOR_SWATCHES = [
  '#C89D49',
  '#10B981',
  '#EF4444',
  '#3B82F6',
  '#A855F7',
  '#F59E0B',
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return name.slice(0, 2).toUpperCase() || '?';
}

function formatDateTime(dateStr: string): string {
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return d.toLocaleDateString('it-IT', {
      weekday: 'short',
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return dateStr;
  }
}

export const GmCampaignManageScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const {
    campaigns,
    activeCampaign,
    sessions,
    characters,
    managementSnapshot,
    isLoadingManagement,
    isRefreshing,
    refreshCampaigns,
    refreshSessionData,
    refreshManagement,
    addCampaignMember,
    removeCampaignMember,
    assignMemberParty,
    createParty,
    deleteParty,
    assignCharacterToPlayer,
    updateCampaignSettings,
  } = useGmCampaigns();

  const isLongCampaign = activeCampaign?.type === 'long';
  const isEldaria = activeCampaign?.id === ELDARIA_CAMPAIGN_ID;
  const cType = activeCampaign?.type || 'quest';
  const badgeMeta = CAMPAIGN_TYPE_BADGES[cType] || CAMPAIGN_TYPE_BADGES.quest;

  const snap =
    managementSnapshot?.campaign.id === activeCampaign?.id ? managementSnapshot : null;
  const parties = snap?.parties ?? [];
  const members = snap?.members ?? [];
  const assignablePlayers = snap?.assignablePlayersForCampaign ?? [];
  const eligibleAssignees = snap?.eligibleCharacterAssignees ?? [];
  const gmAdminOptions = snap?.gmAdminOptions ?? [];
  const isReviewGm = snap?.viewer.isReviewGm ?? false;
  const canEditCampaignSettings = snap?.viewer.canEditCampaignSettings ?? !isReviewGm;

  const [subTab, setSubTab] = useState<ManageSubTab>(() =>
    activeCampaign?.type === 'long' ? 'roster' : 'characters',
  );
  const [campaignModalOpen, setCampaignModalOpen] = useState(false);

  // Switch away from 'roster' if active campaign changes to non-long
  useEffect(() => {
    if (!isLongCampaign && subTab === 'roster') {
      setSubTab('characters');
    } else if (isLongCampaign && !snap && subTab === 'characters') {
      // keep current selection
    }
  }, [isLongCampaign, subTab, snap]);

  // Roster & Parties states
  const [collapsedGroupIds, setCollapsedGroupIds] = useState<Record<string, boolean>>({});
  const [addMemberOpen, setAddMemberOpen] = useState(false);
  const [addMemberSearch, setAddMemberSearch] = useState('');
  const [addMemberPartyId, setAddMemberPartyId] = useState<string | null>(null);
  const [createPartyOpen, setCreatePartyOpen] = useState(false);
  const [newPartyName, setNewPartyName] = useState('');
  const [newPartyColor, setNewPartyColor] = useState(PARTY_COLOR_SWATCHES[0]);
  const [selectedMemberForActions, setSelectedMemberForActions] =
    useState<MobileManageMember | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Characters states
  const [charSearch, setCharSearch] = useState('');
  const [charFilter, setCharFilter] = useState<CharacterFilter>('all');
  const [charPartyFilter, setCharPartyFilter] = useState<string>('all');
  const [assigningCharacter, setAssigningCharacter] = useState<Character | null>(null);
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [readingCharacter, setReadingCharacter] = useState<Character | null>(null);

  // Content Unlocks state
  const [contentAccessTarget, setContentAccessTarget] =
    useState<GmContentAccessTarget | null>(null);

  // Sessions states
  const [sessionFilter, setSessionFilter] = useState<SessionListFilter>('scheduled');
  const [createSessionOpen, setCreateSessionOpen] = useState(false);
  const [editingSession, setEditingSession] = useState<Session | null>(null);
  const [signupsSession, setSignupsSession] = useState<Session | null>(null);

  // Settings form states
  const [settingsName, setSettingsName] = useState('');
  const [settingsDesc, setSettingsDesc] = useState('');
  const [settingsPublic, setSettingsPublic] = useState(false);
  const [settingsLongRegOpen, setSettingsLongRegOpen] = useState(true);
  const [settingsPrimer, setSettingsPrimer] = useState('');
  const [savingSettings, setSavingSettings] = useState(false);
  const [guidePreviewOpen, setGuidePreviewOpen] = useState(false);

  useEffect(() => {
    const src = snap?.campaign || activeCampaign;
    if (!src) return;
    setSettingsName(src.name || '');
    setSettingsDesc(src.description || '');
    setSettingsPublic(Boolean(src.is_public));
    setSettingsLongRegOpen(src.long_registrations_open !== false);
    setSettingsPrimer(src.player_primer || '');
  }, [snap?.campaign, activeCampaign]);

  const onRefresh = useCallback(async () => {
    await Promise.all([refreshCampaigns(), refreshSessionData(), refreshManagement()]);
  }, [refreshCampaigns, refreshSessionData, refreshManagement]);

  // Lookup maps
  const assigneeLabelById = useMemo(() => {
    const map = new Map<string, string>();
    for (const a of eligibleAssignees) map.set(a.id, a.label);
    for (const m of members) if (!map.has(m.player_id)) map.set(m.player_id, m.player_name);
    return map;
  }, [eligibleAssignees, members]);

  const memberByPlayerId = useMemo(
    () => new Map(members.map((m) => [m.player_id, m])),
    [members],
  );

  const characterByPlayerId = useMemo(() => {
    const map = new Map<string, Character>();
    for (const c of characters) {
      if (c.assigned_to) map.set(c.assigned_to, c);
    }
    return map;
  }, [characters]);

  const dmLabelById = useMemo(
    () => new Map(gmAdminOptions.map((g) => [g.id, g.label])),
    [gmAdminOptions],
  );

  const partyById = useMemo(
    () => new Map(parties.map((p) => [p.id, p])),
    [parties],
  );

  // Grouped roster for Long campaigns
  const rosterGroups = useMemo(() => {
    const unassigned: MobileManageMember[] = [];
    const byParty = new Map<string, MobileManageMember[]>();
    for (const p of parties) byParty.set(p.id, []);
    for (const m of members) {
      if (m.party_id && byParty.has(m.party_id)) {
        byParty.get(m.party_id)!.push(m);
      } else {
        unassigned.push(m);
      }
    }
    return [
      ...parties.map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color || colors.brassBase,
        isParty: true,
        party: p,
        members: byParty.get(p.id) ?? [],
      })),
      {
        id: '__unassigned__',
        name: 'Senza gruppo',
        color: colors.parchmentDim,
        isParty: false,
        party: null as MobileManageParty | null,
        members: unassigned,
      },
    ];
  }, [parties, members]);

  // Filtered assignable players for Long admission modal
  const filteredAssignablePlayers = useMemo(() => {
    const q = addMemberSearch.trim().toLowerCase();
    if (!q) return assignablePlayers;
    return assignablePlayers.filter((p) => p.label.toLowerCase().includes(q));
  }, [assignablePlayers, addMemberSearch]);

  // Filtered characters
  const filteredCharacters = useMemo(() => {
    const q = charSearch.trim().toLowerCase();
    return characters.filter((c) => {
      const hasAssignee = Boolean(c.assigned_to);
      if (charFilter === 'assigned' && !hasAssignee) return false;
      if (charFilter === 'free' && hasAssignee) return false;
      if (isLongCampaign && charPartyFilter !== 'all') {
        const mem = c.assigned_to ? memberByPlayerId.get(c.assigned_to) : null;
        if (charPartyFilter === '__unassigned__') {
          if (mem?.party_id) return false;
        } else if (mem?.party_id !== charPartyFilter) {
          return false;
        }
      }
      if (!q) return true;
      const pName = c.assigned_to ? assigneeLabelById.get(c.assigned_to) || '' : '';
      const hay = [c.name, c.character_class, c.class_subclass, pName]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();
      return hay.includes(q);
    });
  }, [
    characters,
    charSearch,
    charFilter,
    charPartyFilter,
    isLongCampaign,
    memberByPlayerId,
    assigneeLabelById,
  ]);

  // Filtered assignees for character assignment bottom sheet
  const filteredEligibleAssignees = useMemo(() => {
    const q = assigneeSearch.trim().toLowerCase();
    if (!q) return eligibleAssignees;
    return eligibleAssignees.filter((a) => a.label.toLowerCase().includes(q));
  }, [eligibleAssignees, assigneeSearch]);

  // Filtered sessions
  const filteredSessions = useMemo(
    () => sessions.filter((s) => s.status === sessionFilter),
    [sessions, sessionFilter],
  );

  // Handlers
  const handleQuickToggleLongReg = async (nextOpen: boolean) => {
    setSettingsLongRegOpen(nextOpen);
    const res = await updateCampaignSettings({ longRegistrationsOpen: nextOpen });
    if (!res.success) {
      setSettingsLongRegOpen(!nextOpen);
      Alert.alert('Errore', res.error || 'Impossibile aggiornare le iscrizioni.');
    }
  };

  const handleAddMember = async (playerId: string) => {
    setBusyAction(true);
    const res = await addCampaignMember(playerId, addMemberPartyId);
    setBusyAction(false);
    if (res.success) {
      setAddMemberOpen(false);
      setAddMemberSearch('');
      Alert.alert('Giocatore Ammesso', res.message || 'Aggiunto alla campagna.');
    } else {
      Alert.alert('Errore', res.error || 'Impossibile aggiungere il giocatore.');
    }
  };

  const handleCreateParty = async () => {
    if (!newPartyName.trim()) {
      Alert.alert('Nome richiesto', 'Inserisci il nome del gruppo.');
      return;
    }
    setBusyAction(true);
    const res = await createParty(newPartyName.trim(), newPartyColor);
    setBusyAction(false);
    if (res.success) {
      setCreatePartyOpen(false);
      setNewPartyName('');
    } else {
      Alert.alert('Errore', res.error || 'Impossibile creare il gruppo.');
    }
  };

  const handleConfirmDeleteParty = (party: MobileManageParty, count: number) => {
    Alert.alert(
      `Eliminare "${party.name}"?`,
      count > 0
        ? `I ${count} membri verranno spostati in "Senza gruppo". L'operazione non può essere annullata.`
        : 'Nessun membro assegnato a questo gruppo. Eliminarlo definitivamente?',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Elimina Gruppo',
          style: 'destructive',
          onPress: async () => {
            setBusyAction(true);
            const res = await deleteParty(party.id);
            setBusyAction(false);
            if (!res.success) {
              Alert.alert('Errore', res.error || 'Impossibile eliminare il gruppo.');
            }
          },
        },
      ],
    );
  };

  const handleMoveMemberParty = async (playerId: string, nextPartyId: string | null) => {
    setBusyAction(true);
    const res = await assignMemberParty(playerId, nextPartyId);
    setBusyAction(false);
    setSelectedMemberForActions(null);
    if (!res.success) {
      Alert.alert('Errore', res.error || 'Impossibile spostare il membro.');
    }
  };

  const handleRemoveMember = (member: MobileManageMember) => {
    Alert.alert(
      'Rimuovere dalla campagna?',
      `Vuoi rimuovere ${member.player_name} dalla campagna Long?`,
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Rimuovi',
          style: 'destructive',
          onPress: async () => {
            setBusyAction(true);
            const res = await removeCampaignMember(member.player_id);
            setBusyAction(false);
            setSelectedMemberForActions(null);
            if (!res.success) {
              Alert.alert('Errore', res.error || 'Impossibile rimuovere il membro.');
            }
          },
        },
      ],
    );
  };

  const handleAssignCharacter = async (playerId: string | null) => {
    if (!assigningCharacter) return;
    setBusyAction(true);
    const res = await assignCharacterToPlayer(assigningCharacter.id, playerId);
    setBusyAction(false);
    if (res.success) {
      if (readingCharacter?.id === assigningCharacter.id) {
        setReadingCharacter({ ...readingCharacter, assigned_to: playerId });
      }
      setAssigningCharacter(null);
      setAssigneeSearch('');
    } else {
      Alert.alert('Errore di Assegnazione', res.error || 'Impossibile aggiornare l’assegnazione.');
    }
  };

  const handleConcludeCampaign = () => {
    const isLong = activeCampaign?.type === 'long';
    Alert.alert(
      isLong ? 'Concludi campagna' : 'Concludi Quest',
      isLong
        ? 'Le prenotazioni si chiuderanno. I giocatori potranno consultare le schede in archivio, in sola lettura.'
        : 'Le prenotazioni si chiuderanno, i PG torneranno disponibili e tutti i Whisper della Quest saranno eliminati.',
      [
        { text: 'Annulla', style: 'cancel' },
        {
          text: 'Concludi',
          style: 'destructive',
          onPress: async () => {
            setSavingSettings(true);
            const result = await updateCampaignSettings({ conclude: true });
            setSavingSettings(false);
            Alert.alert(result.success ? 'Campagna conclusa' : 'Errore', result.error);
          },
        },
      ],
    );
  };

  const handleSaveCampaignSettings = async () => {
    if (!settingsName.trim()) {
      Alert.alert('Titolo obbligatorio', 'Inserisci il nome della campagna.');
      return;
    }
    setSavingSettings(true);
    const res = await updateCampaignSettings({
      name: settingsName.trim(),
      description: settingsDesc.trim() || null,
      isPublic: settingsPublic,
      ...(isLongCampaign && !isEldaria
        ? { longRegistrationsOpen: settingsLongRegOpen }
        : {}),
      ...(isLongCampaign || activeCampaign?.is_long_campaign
        ? { playerPrimer: settingsPrimer.trim() || null }
        : {}),
    });
    setSavingSettings(false);
    if (res.success) {
      Alert.alert('Impostazioni Salvate', res.message || 'Campagna aggiornata con successo.');
    } else {
      Alert.alert('Errore', res.error || 'Impossibile salvare le impostazioni.');
    }
  };

  const isPublicDisplay = snap?.campaign.is_public ?? activeCampaign?.is_public ?? false;
  const isRegOpenDisplay =
    snap?.campaign.long_registrations_open ??
    (activeCampaign?.long_registrations_open !== false);

  return (
    <SafeAreaView style={styles.safeArea} edges={['left', 'right']}>
      {/* 1. PERSISTENT CAMPAIGN TOP BAR */}
      <View style={styles.topBar}>
        <TouchableOpacity
          style={styles.campaignSelectorBtn}
          onPress={() => setCampaignModalOpen(true)}
          disabled={campaigns.length <= 1}
          activeOpacity={0.8}
        >
          <View style={{ flex: 1 }}>
            <View style={styles.topEyebrowRow}>
              <Text style={styles.topEyebrow}>CAMPAGNA GESTITA</Text>
              <View
                style={[
                  styles.formatPill,
                  { backgroundColor: badgeMeta.bg, borderColor: badgeMeta.border },
                ]}
              >
                <Text style={[styles.formatPillText, { color: badgeMeta.text }]}>
                  {badgeMeta.label}
                </Text>
              </View>
            </View>
            <Text style={styles.campaignTitle} numberOfLines={1}>
              {activeCampaign?.name || 'Seleziona campagna'}
            </Text>
          </View>
          {campaigns.length > 1 && <ChevronDown size={16} color={colors.brassLight} />}
        </TouchableOpacity>

        {/* Status Chips */}
        <View style={styles.statusPillsCol}>
          <View
            style={[
              styles.statusMiniBadge,
              isPublicDisplay ? styles.statusBadgeEmerald : styles.statusBadgeMuted,
            ]}
          >
            {isPublicDisplay ? (
              <Eye size={11} color={colors.emerald} />
            ) : (
              <EyeOff size={11} color={colors.parchmentMuted} />
            )}
            <Text
              style={[
                styles.statusMiniText,
                isPublicDisplay && { color: colors.emerald },
              ]}
            >
              {isPublicDisplay ? 'Pubblica' : 'Privata'}
            </Text>
          </View>

          {isLongCampaign && (
            <View
              style={[
                styles.statusMiniBadge,
                isEldaria
                  ? styles.statusBadgeBrass
                  : isRegOpenDisplay
                    ? styles.statusBadgeEmerald
                    : styles.statusBadgeMuted,
              ]}
            >
              <Text
                style={[
                  styles.statusMiniText,
                  isEldaria
                    ? { color: colors.brassLight }
                    : isRegOpenDisplay
                      ? { color: colors.emerald }
                      : undefined,
                ]}
              >
                {isEldaria ? 'Colloquio' : isRegOpenDisplay ? 'Bando Aperto' : 'Bando Chiuso'}
              </Text>
            </View>
          )}
        </View>
      </View>

      {/* 2. ADAPTIVE SUB-NAVIGATION */}
      <View style={styles.subTabsBar}>
        {isLongCampaign && (
          <TouchableOpacity
            style={[styles.subTabBtn, subTab === 'roster' && styles.subTabBtnActive]}
            onPress={() => setSubTab('roster')}
          >
            <Users size={14} color={subTab === 'roster' ? colors.void : colors.parchmentMuted} />
            <Text style={[styles.subTabText, subTab === 'roster' && styles.subTabTextActive]}>
              Iscritti ({members.length})
            </Text>
          </TouchableOpacity>
        )}

        <TouchableOpacity
          style={[styles.subTabBtn, subTab === 'characters' && styles.subTabBtnActive]}
          onPress={() => setSubTab('characters')}
        >
          <Shield
            size={14}
            color={subTab === 'characters' ? colors.void : colors.parchmentMuted}
          />
          <Text
            style={[styles.subTabText, subTab === 'characters' && styles.subTabTextActive]}
          >
            PG ({characters.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.subTabBtn, subTab === 'sessions' && styles.subTabBtnActive]}
          onPress={() => setSubTab('sessions')}
        >
          <Calendar
            size={14}
            color={subTab === 'sessions' ? colors.void : colors.parchmentMuted}
          />
          <Text style={[styles.subTabText, subTab === 'sessions' && styles.subTabTextActive]}>
            Tavoli ({sessions.length})
          </Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={[styles.subTabBtn, subTab === 'settings' && styles.subTabBtnActive]}
          onPress={() => setSubTab('settings')}
        >
          <Settings
            size={14}
            color={subTab === 'settings' ? colors.void : colors.parchmentMuted}
          />
          <Text style={[styles.subTabText, subTab === 'settings' && styles.subTabTextActive]}>
            Setup
          </Text>
        </TouchableOpacity>
      </View>

      {/* 3. SCROLLABLE WORKSPACE */}
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isRefreshing || isLoadingManagement}
            onRefresh={onRefresh}
            tintColor={colors.brassLight}
            colors={[colors.brassBase]}
          />
        }
      >
        {/* ================================================================
           TAB 1: ISCRITTI & GRUPPI (LONG CAMPAIGNS)
           ================================================================ */}
        {subTab === 'roster' && isLongCampaign && (
          <>
            {/* Admissions Banner / Toggle */}
            {isEldaria ? (
              <View style={styles.infoBanner}>
                <Crown size={16} color={colors.brassLight} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoBannerTitle}>
                    Eldaria · Ammissione Manuale del Master
                  </Text>
                  <Text style={styles.infoBannerSub}>
                    Dopo il colloquio dal vivo, aggiungi qui l’account per sbloccare «Inizia qui» e le prenotazioni.
                  </Text>
                </View>
              </View>
            ) : (
              <View style={styles.toggleStripCard}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.toggleCardTitle}>Iscrizioni Autonome Giocatori</Text>
                  <Text style={styles.toggleCardSub}>
                    {settingsLongRegOpen
                      ? 'I giocatori possono iscriversi da soli alla campagna Long.'
                      : 'Iscrizioni chiuse: solo un GM può ammettere nuovi membri.'}
                  </Text>
                </View>
                <Switch
                  value={settingsLongRegOpen}
                  disabled={!canEditCampaignSettings}
                  onValueChange={handleQuickToggleLongReg}
                  trackColor={{ false: colors.stoneBorder, true: colors.emerald }}
                  thumbColor={colors.parchmentLight}
                />
              </View>
            )}

            {/* Primary CTA Buttons */}
            <View style={styles.dualActionRow}>
              <TouchableOpacity
                style={[styles.primaryBtn, isReviewGm && styles.disabledOpacity]}
                disabled={isReviewGm}
                onPress={() => setAddMemberOpen(true)}
                activeOpacity={0.85}
              >
                <UserPlus size={15} color={colors.void} />
                <Text style={styles.primaryBtnText}>Ammetti Giocatore</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => setCreatePartyOpen(true)}
                activeOpacity={0.85}
              >
                <Flag size={15} color={colors.brassLight} />
                <Text style={styles.secondaryBtnText}>+ Nuovo Gruppo</Text>
              </TouchableOpacity>
            </View>

            {/* Party Accordion Sections */}
            {rosterGroups.map((group) => {
              const collapsed = Boolean(collapsedGroupIds[group.id]);
              return (
                <View key={group.id} style={styles.groupCard}>
                  <TouchableOpacity
                    style={[
                      styles.groupHeader,
                      group.isParty && {
                        borderLeftWidth: 3.5,
                        borderLeftColor: group.color,
                      },
                    ]}
                    onPress={() =>
                      setCollapsedGroupIds((prev) => ({
                        ...prev,
                        [group.id]: !collapsed,
                      }))
                    }
                    activeOpacity={0.8}
                  >
                    <View style={[styles.groupDot, { backgroundColor: group.color }]} />
                    <Text style={styles.groupTitle} numberOfLines={1}>
                      {group.name}
                    </Text>
                    <View style={styles.countChip}>
                      <Text style={styles.countChipText}>{group.members.length}</Text>
                    </View>

                    {/* Group Batch Unlock Shortcut */}
                    {group.isParty && group.members.length > 0 && activeCampaign && (
                      <TouchableOpacity
                        style={styles.groupIconBtn}
                        onPress={() =>
                          setContentAccessTarget({
                            campaignId: activeCampaign.id,
                            partyId: group.id,
                            representativePlayerId: group.members[0].player_id,
                            titleLabel: `Gruppo: ${group.name}`,
                            subtitleLabel: `Applica sblocchi a ${group.members.length} avventurieri`,
                          })
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Sblocca contenuti per ${group.name}`}
                      >
                        <Unlock size={15} color={colors.brassLight} />
                      </TouchableOpacity>
                    )}

                    {/* Delete Group */}
                    {group.isParty && group.party && (
                      <TouchableOpacity
                        style={styles.groupIconBtn}
                        onPress={() =>
                          handleConfirmDeleteParty(group.party!, group.members.length)
                        }
                        accessibilityRole="button"
                        accessibilityLabel={`Elimina gruppo ${group.name}`}
                      >
                        <Trash2 size={15} color={colors.parchmentMuted} />
                      </TouchableOpacity>
                    )}

                    {collapsed ? (
                      <ChevronRight size={16} color={colors.parchmentMuted} />
                    ) : (
                      <ChevronDown size={16} color={colors.parchmentMuted} />
                    )}
                  </TouchableOpacity>

                  {!collapsed && (
                    <View style={styles.groupBody}>
                      {group.members.length === 0 ? (
                        <Text style={styles.emptyGroupHint}>
                          {group.isParty
                            ? 'Nessun giocatore in questo gruppo.'
                            : 'Tutti gli iscritti sono già assegnati a un gruppo.'}
                        </Text>
                      ) : (
                        group.members.map((member) => {
                          const assignedChar = characterByPlayerId.get(member.player_id);
                          return (
                            <TouchableOpacity
                              key={member.player_id}
                              style={styles.memberRow}
                              onPress={() => setSelectedMemberForActions(member)}
                              activeOpacity={0.78}
                            >
                              <View
                                style={[
                                  styles.initialsCircle,
                                  { borderColor: group.color },
                                ]}
                              >
                                <Text style={styles.initialsText}>
                                  {getInitials(member.player_name)}
                                </Text>
                              </View>

                              <View style={{ flex: 1 }}>
                                <Text style={styles.memberName} numberOfLines={1}>
                                  {member.player_name}
                                </Text>
                                <Text style={styles.memberSub} numberOfLines={1}>
                                  {assignedChar
                                    ? `PG: ${assignedChar.name} (Lv. ${assignedChar.level || 1})`
                                    : 'Nessun PG assegnato'}
                                  {member.xp_earned > 0 ? ` · ${member.xp_earned} PE` : ''}
                                </Text>
                              </View>

                              <View style={styles.moreHit}>
                                <MoreHorizontal size={18} color={colors.brassLight} />
                              </View>
                            </TouchableOpacity>
                          );
                        })
                      )}
                    </View>
                  )}
                </View>
              );
            })}
          </>
        )}

        {/* ================================================================
           TAB 2: PERSONAGGI (ASSEGNAZIONE + LETTURA + SBLOCCHI LONG)
           ================================================================ */}
        {subTab === 'characters' && (
          <>
            <View style={styles.searchCard}>
              <View style={styles.searchInputRow}>
                <Search size={15} color={colors.parchmentMuted} />
                <TextInput
                  style={styles.searchInput}
                  placeholder="Cerca personaggio, classe o giocatore..."
                  placeholderTextColor={colors.parchmentMuted}
                  value={charSearch}
                  onChangeText={setCharSearch}
                />
                {!!charSearch && (
                  <TouchableOpacity onPress={() => setCharSearch('')}>
                    <X size={15} color={colors.parchmentMuted} />
                  </TouchableOpacity>
                )}
              </View>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsScroll}
              >
                {[
                  { id: 'all' as const, label: `Tutti (${characters.length})` },
                  {
                    id: 'assigned' as const,
                    label: `Assegnati (${characters.filter((c) => Boolean(c.assigned_to)).length})`,
                  },
                  {
                    id: 'free' as const,
                    label: `Da assegnare (${characters.filter((c) => !c.assigned_to).length})`,
                  },
                ].map((f) => {
                  const active = charFilter === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      style={[styles.chipBtn, active && styles.chipBtnActive]}
                      onPress={() => setCharFilter(f.id)}
                    >
                      <Text style={[styles.chipBtnText, active && styles.chipBtnTextActive]}>
                        {f.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              {isLongCampaign && parties.length > 0 && (
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsScroll}
                >
                  <TouchableOpacity
                    style={[styles.chipBtn, charPartyFilter === 'all' && styles.chipBtnActive]}
                    onPress={() => setCharPartyFilter('all')}
                  >
                    <Text
                      style={[
                        styles.chipBtnText,
                        charPartyFilter === 'all' && styles.chipBtnTextActive,
                      ]}
                    >
                      Tutti i gruppi
                    </Text>
                  </TouchableOpacity>
                  {parties.map((p) => (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.chipBtn, charPartyFilter === p.id && styles.chipBtnActive]}
                      onPress={() => setCharPartyFilter(p.id)}
                    >
                      <Text
                        style={[
                          styles.chipBtnText,
                          charPartyFilter === p.id && styles.chipBtnTextActive,
                        ]}
                      >
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                  <TouchableOpacity
                    style={[
                      styles.chipBtn,
                      charPartyFilter === '__unassigned__' && styles.chipBtnActive,
                    ]}
                    onPress={() => setCharPartyFilter('__unassigned__')}
                  >
                    <Text
                      style={[
                        styles.chipBtnText,
                        charPartyFilter === '__unassigned__' && styles.chipBtnTextActive,
                      ]}
                    >
                      Senza gruppo
                    </Text>
                  </TouchableOpacity>
                </ScrollView>
              )}
            </View>

            {filteredCharacters.length === 0 ? (
              <View style={styles.emptyStateBox}>
                <Shield size={32} color={colors.stoneBorderLight} />
                <Text style={styles.emptyStateTitle}>
                  {characters.length === 0
                    ? 'Nessun personaggio registrato'
                    : 'Nessun personaggio trovato'}
                </Text>
                <Text style={styles.emptyStateSub}>
                  {characters.length === 0
                    ? 'I personaggi creati o importati per questa campagna appariranno qui per l’assegnazione e la consultazione.'
                    : 'Prova a modificare la ricerca o il filtro selezionato.'}
                </Text>
              </View>
            ) : (
              filteredCharacters.map((char) => {
                const eff = resolveEffectiveCharacterFields(char);
                const maxHp = resolveCharacterMaxHp(char.rules_snapshot);
                const portrait = resolveImageUrl(char.image_url);
                const assigneeName = char.assigned_to
                  ? assigneeLabelById.get(char.assigned_to) || 'Giocatore assegnato'
                  : null;
                const memberMeta = char.assigned_to
                  ? memberByPlayerId.get(char.assigned_to)
                  : null;
                const xpInfo = calculateMobileLevelProgress(char.current_xp, eff.level);

                return (
                  <View key={char.id} style={styles.charCard}>
                    <View style={styles.charTopRow}>
                      {portrait ? (
                        <Image source={{ uri: portrait }} style={styles.charAvatar} />
                      ) : (
                        <View style={styles.charAvatarFallback}>
                          <Shield size={20} color={colors.brassLight} />
                        </View>
                      )}

                      <View style={{ flex: 1 }}>
                        <View style={styles.charNameLine}>
                          <Text style={styles.charName} numberOfLines={1}>
                            {eff.name || char.name}
                          </Text>
                          <View style={styles.levelBadge}>
                            <Text style={styles.levelBadgeText}>Lv. {eff.level || 1}</Text>
                          </View>
                        </View>
                        <Text style={styles.charClassLine} numberOfLines={1}>
                          {eff.characterClass || 'Avventuriero'}
                          {eff.classSubclass ? ` · ${eff.classSubclass}` : ''}
                        </Text>

                        <View style={styles.charVitalsInline}>
                          <View style={styles.miniStatPill}>
                            <Heart size={11} color={colors.emerald} />
                            <Text style={styles.miniStatText}>
                              {eff.hitPoints ?? '—'}
                              {maxHp != null ? `/${maxHp}` : ''} PF
                            </Text>
                          </View>
                          <View style={styles.miniStatPill}>
                            <Shield size={11} color={colors.brassLight} />
                            <Text style={styles.miniStatText}>CA {eff.armorClass ?? '—'}</Text>
                          </View>
                          {cType !== 'torneo' && (
                            <Text style={styles.xpInlineText}>
                              {char.current_xp ?? 0} PE
                              {xpInfo.hasLevelUp ? ' · ★ Level Up' : ''}
                            </Text>
                          )}
                        </View>
                      </View>
                    </View>

                    {/* Assignee Picker Trigger */}
                    <TouchableOpacity
                      style={[
                        styles.assignBar,
                        assigneeName ? styles.assignBarFilled : styles.assignBarEmpty,
                      ]}
                      onPress={() => {
                        setAssigneeSearch('');
                        setAssigningCharacter(char);
                      }}
                      activeOpacity={0.8}
                    >
                      <UserCheck
                        size={14}
                        color={assigneeName ? colors.emerald : colors.brassLight}
                      />
                      <Text
                        style={[
                          styles.assignBarText,
                          assigneeName && { color: colors.parchmentLight },
                        ]}
                        numberOfLines={1}
                      >
                        {assigneeName
                          ? `${assigneeName}${memberMeta?.party_name ? ` · ${memberMeta.party_name}` : ''}`
                          : 'Non assegnato · Tocca per assegnare un giocatore'}
                      </Text>
                      <Text style={styles.assignBarAction}>
                        {assigneeName ? 'Cambia' : 'Assegna'}
                      </Text>
                    </TouchableOpacity>

                    {/* Read Sheet & Selective Unlocks */}
                    <View style={styles.charActionsRow}>
                      <TouchableOpacity
                        style={styles.charReadBtn}
                        onPress={() => setReadingCharacter(char)}
                        activeOpacity={0.82}
                      >
                        <BookOpen size={14} color={colors.void} />
                        <Text style={styles.charReadBtnText}>Leggi Scheda Completa</Text>
                      </TouchableOpacity>

                      {isLongCampaign && char.assigned_to && memberMeta && activeCampaign && (
                        <TouchableOpacity
                          style={styles.charUnlockBtn}
                          onPress={() =>
                            setContentAccessTarget({
                              campaignId: activeCampaign.id,
                              playerId: char.assigned_to!,
                              titleLabel: eff.name || char.name,
                              subtitleLabel: `Giocatore: ${assigneeName || memberMeta.player_name}`,
                            })
                          }
                          activeOpacity={0.82}
                        >
                          <Unlock size={14} color={colors.brassLight} />
                          <Text style={styles.charUnlockBtnText}>Sblocchi</Text>
                        </TouchableOpacity>
                      )}
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}

        {/* ================================================================
           TAB 3: TAVOLI & SESSIONI
           ================================================================ */}
        {subTab === 'sessions' && (
          <>
            <View style={styles.sessionsHeaderBar}>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.chipsScroll}
              >
                {[
                  {
                    id: 'scheduled' as const,
                    label: `In Programma (${sessions.filter((s) => s.status === 'scheduled').length})`,
                  },
                  {
                    id: 'completed' as const,
                    label: `Concluse (${sessions.filter((s) => s.status === 'completed').length})`,
                  },
                  {
                    id: 'cancelled' as const,
                    label: `Annullate (${sessions.filter((s) => s.status === 'cancelled').length})`,
                  },
                ].map((f) => {
                  const active = sessionFilter === f.id;
                  return (
                    <TouchableOpacity
                      key={f.id}
                      style={[styles.chipBtn, active && styles.chipBtnActive]}
                      onPress={() => setSessionFilter(f.id)}
                    >
                      <Text style={[styles.chipBtnText, active && styles.chipBtnTextActive]}>
                        {f.label}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <TouchableOpacity
                style={styles.newSessionCta}
                onPress={() => {
                  setEditingSession(null);
                  setCreateSessionOpen(true);
                }}
                activeOpacity={0.85}
              >
                <Plus size={15} color={colors.void} />
                <Text style={styles.newSessionCtaText}>Nuova Sessione</Text>
              </TouchableOpacity>
            </View>

            {filteredSessions.length === 0 ? (
              <View style={styles.emptyStateBox}>
                <Calendar size={30} color={colors.stoneBorderLight} />
                <Text style={styles.emptyStateTitle}>Nessuna sessione in questa vista</Text>
                <Text style={styles.emptyStateSub}>
                  Crea un nuovo tavolo per convocare i giocatori o passa a un altro stato.
                </Text>
              </View>
            ) : (
              filteredSessions.map((sess) => {
                const rawSignups = ((sess as any).session_signups ?? []) as Array<{
                  status?: string;
                }>;
                const approvedCount = rawSignups.filter(
                  (r) =>
                    r.status === 'approved' ||
                    r.status === 'confirmed' ||
                    r.status === 'attended',
                ).length;
                const pendingCount = rawSignups.filter(
                  (r) => r.status === 'pending' || r.status === 'waitlist',
                ).length;
                const partyObj = sess.party_id ? partyById.get(sess.party_id) : null;
                const dmLabel = sess.dm_id ? dmLabelById.get(sess.dm_id) : null;

                return (
                  <View key={sess.id} style={styles.sessionCard}>
                    <View style={styles.sessionTopMeta}>
                      <Text style={styles.sessionDateText}>
                        {formatDateTime(sess.scheduled_at)}
                      </Text>
                      {partyObj && (
                        <View
                          style={[
                            styles.partyBadge,
                            { borderColor: partyObj.color || colors.brassBase },
                          ]}
                        >
                          <View
                            style={[
                              styles.groupDot,
                              { backgroundColor: partyObj.color || colors.brassBase },
                            ]}
                          />
                          <Text style={styles.partyBadgeText}>{partyObj.name}</Text>
                        </View>
                      )}
                    </View>

                    <Text style={styles.sessionTitleText}>
                      {resolveSessionDisplayTitle(sess, activeCampaign?.name, 'Sessione')}
                    </Text>
                    {sess.chapter_title ? (
                      <Text style={styles.chapterSubText}>{sess.chapter_title}</Text>
                    ) : null}

                    <View style={styles.sessionInfoRow}>
                      {(() => {
                        const loc = resolveSessionLocation(sess);
                        return loc ? (
                          <View style={styles.sessionInfoItem}>
                            <MapPin size={12} color={colors.parchmentMuted} />
                            <Text style={styles.sessionInfoText}>{loc}</Text>
                          </View>
                        ) : null;
                      })()}
                      {dmLabel ? (
                        <View style={styles.sessionInfoItem}>
                          <Crown size={12} color={colors.brassBase} />
                          <Text style={styles.sessionInfoText}>DM: {dmLabel}</Text>
                        </View>
                      ) : null}
                      <View style={styles.sessionInfoItem}>
                        <Users size={12} color={colors.emerald} />
                        <Text style={styles.sessionInfoText}>
                          {approvedCount}/{sess.max_players || 6} confermati
                          {pendingCount > 0 ? ` (+${pendingCount} in attesa)` : ''}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.sessionBtnsRow}>
                      <TouchableOpacity
                        style={styles.sessionPrimaryBtn}
                        onPress={() => setSignupsSession(sess)}
                        activeOpacity={0.82}
                      >
                        <Users size={13} color={colors.void} />
                        <Text style={styles.sessionPrimaryBtnText}>Iscritti</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.sessionOutlineBtn}
                        onPress={() => {
                          setEditingSession(sess);
                          setCreateSessionOpen(true);
                        }}
                        activeOpacity={0.8}
                      >
                        <Edit3 size={13} color={colors.brassLight} />
                        <Text style={styles.sessionOutlineBtnText}>Modifica</Text>
                      </TouchableOpacity>

                      <TouchableOpacity
                        style={styles.sessionOutlineBtn}
                        onPress={() =>
                          navigation.navigate('GmXpAttendance', {
                            notificationSessionId: sess.id,
                          })
                        }
                        activeOpacity={0.8}
                      >
                        <Award size={13} color={colors.brassLight} />
                        <Text style={styles.sessionOutlineBtnText}>XP</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                );
              })
            )}
          </>
        )}

        {/* ================================================================
           TAB 4: IMPOSTAZIONI CAMPAGNA ESISTENTE
           ================================================================ */}
        {subTab === 'settings' && (
          <>
            {!canEditCampaignSettings && (
              <View style={styles.infoBanner}>
                <Lock size={16} color={colors.brassLight} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.infoBannerTitle}>
                    Modalità Review Store · Impostazioni in Sola Lettura
                  </Text>
                  <Text style={styles.infoBannerSub}>
                    Per garantire l’isolamento della campagna demo privata, le modifiche a visibilità e metadati sono disabilitate su questo account.
                  </Text>
                </View>
              </View>
            )}

            <View style={styles.settingsCard}>
              <Text style={styles.settingsSectionTitle}>VISIBILITÀ & ACCESSO</Text>

              <View style={styles.switchRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.switchTitle}>Campagna Pubblica</Text>
                  <Text style={styles.switchSub}>
                    Se attiva, la campagna e le sue sessioni appaiono nella bacheca e nel calendario dei giocatori.
                  </Text>
                </View>
                <Switch
                  value={settingsPublic}
                  disabled={!canEditCampaignSettings || savingSettings}
                  onValueChange={setSettingsPublic}
                  trackColor={{ false: colors.stoneBorder, true: colors.emerald }}
                  thumbColor={colors.parchmentLight}
                />
              </View>

              {isLongCampaign && !isEldaria && (
                <View style={[styles.switchRow, styles.switchRowBorder]}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.switchTitle}>Iscrizioni Campagna Long Aperte</Text>
                    <Text style={styles.switchSub}>
                      Consente ai giocatori di unirsi autonomamente alla campagna Long prima di prenotare le sessioni.
                    </Text>
                  </View>
                  <Switch
                    value={settingsLongRegOpen}
                    disabled={!canEditCampaignSettings || savingSettings}
                    onValueChange={setSettingsLongRegOpen}
                    trackColor={{ false: colors.stoneBorder, true: colors.emerald }}
                    thumbColor={colors.parchmentLight}
                  />
                </View>
              )}
            </View>

            <View style={styles.settingsCard}>
              <Text style={styles.settingsSectionTitle}>IDENTITÀ & SINOSSI</Text>

              <Text style={styles.fieldLabel}>TITOLO CAMPAGNA *</Text>
              <TextInput
                style={[styles.fieldInput, !canEditCampaignSettings && styles.disabledOpacity]}
                editable={canEditCampaignSettings && !savingSettings}
                value={settingsName}
                onChangeText={setSettingsName}
                placeholder="Titolo della campagna"
                placeholderTextColor={colors.parchmentMuted}
              />

              <Text style={[styles.fieldLabel, { marginTop: 10 }]}>DESCRIZIONE PUBBLICA</Text>
              <TextInput
                style={[
                  styles.fieldInput,
                  styles.fieldTextArea,
                  !canEditCampaignSettings && styles.disabledOpacity,
                ]}
                editable={canEditCampaignSettings && !savingSettings}
                value={settingsDesc}
                onChangeText={setSettingsDesc}
                placeholder="Sinossi, atmosfera e premesse dell'avventura..."
                placeholderTextColor={colors.parchmentMuted}
                multiline
              />
            </View>

            {(isLongCampaign || activeCampaign?.is_long_campaign) && (
              <View style={styles.settingsCard}>
                <View style={styles.primerHeaderRow}>
                  <Text style={styles.settingsSectionTitle}>
                    {isEldaria ? 'GUIDA «INIZIA QUI» (MARKDOWN)' : 'GUIDA DEL GIOCATORE (MARKDOWN)'}
                  </Text>
                  {Boolean(settingsPrimer.trim()) && activeCampaign && (
                    <TouchableOpacity
                      style={styles.previewGuideBtn}
                      onPress={() => setGuidePreviewOpen(true)}
                    >
                      <Eye size={13} color={colors.brassLight} />
                      <Text style={styles.previewGuideText}>Anteprima</Text>
                    </TouchableOpacity>
                  )}
                </View>

                <TextInput
                  style={[
                    styles.fieldInput,
                    styles.primerTextArea,
                    !canEditCampaignSettings && styles.disabledOpacity,
                  ]}
                  editable={canEditCampaignSettings && !savingSettings}
                  value={settingsPrimer}
                  onChangeText={setSettingsPrimer}
                  placeholder="Scrivi qui la Bibbia di Campagna o le regole di creazione PG in Markdown..."
                  placeholderTextColor={colors.parchmentMuted}
                  multiline
                />
              </View>
            )}

            {canEditCampaignSettings && (isLongCampaign || activeCampaign?.type === 'quest') && (
              <TouchableOpacity disabled={savingSettings} onPress={handleConcludeCampaign}>
                <Text style={{ color: colors.brassLight, textAlign: 'center', padding: 16 }}>
                  {isLongCampaign ? 'Concludi campagna' : 'Concludi Quest'}
                </Text>
              </TouchableOpacity>
            )}
            {canEditCampaignSettings && (
              <TouchableOpacity
                style={[styles.saveSettingsBtn, savingSettings && styles.disabledOpacity]}
                disabled={savingSettings}
                onPress={handleSaveCampaignSettings}
                activeOpacity={0.85}
              >
                {savingSettings ? (
                  <ActivityIndicator size="small" color={colors.void} />
                ) : (
                  <>
                    <Sparkles size={16} color={colors.void} />
                    <Text style={styles.saveSettingsBtnText}>Salva Impostazioni Campagna</Text>
                  </>
                )}
              </TouchableOpacity>
            )}
          </>
        )}
      </ScrollView>

      {/* ====================================================================
         MODALS & BOTTOM SHEETS
         ==================================================================== */}

      <CampaignSelectorModal
        visible={campaignModalOpen}
        onClose={() => setCampaignModalOpen(false)}
      />

      {/* Add Member to Long Campaign Sheet */}
      <Modal
        visible={addMemberOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setAddMemberOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.bottomSheet}>
            <View style={styles.sheetHeader}>
              <View style={{ flex: 1 }}>
                <Text style={styles.sheetEyebrow}>AMMISSIONE ALLA CAMPAGNA LONG</Text>
                <Text style={styles.sheetTitle}>Aggiungi Giocatore</Text>
              </View>
              <TouchableOpacity
                style={styles.closeHit}
                onPress={() => setAddMemberOpen(false)}
              >
                <X size={20} color={colors.parchmentLight} />
              </TouchableOpacity>
            </View>

            {parties.length > 0 && (
              <View style={styles.sheetSubSection}>
                <Text style={styles.fieldLabel}>ASSEGNA SUBITO A UN GRUPPO (OPZIONALE)</Text>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.chipsScroll}
                >
                  <TouchableOpacity
                    style={[styles.chipBtn, addMemberPartyId === null && styles.chipBtnActive]}
                    onPress={() => setAddMemberPartyId(null)}
                  >
                    <Text
                      style={[
                        styles.chipBtnText,
                        addMemberPartyId === null && styles.chipBtnTextActive,
                      ]}
                    >
                      Senza gruppo
                    </Text>
                  </TouchableOpacity>
                  {parties.map((p) => (
                    <TouchableOpacity
                      key={p.id}
                      style={[styles.chipBtn, addMemberPartyId === p.id && styles.chipBtnActive]}
                      onPress={() => setAddMemberPartyId(p.id)}
                    >
                      <Text
                        style={[
                          styles.chipBtnText,
                          addMemberPartyId === p.id && styles.chipBtnTextActive,
                        ]}
                      >
                        {p.name}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </ScrollView>
              </View>
            )}

            <View style={styles.sheetSearchWrap}>
              <Search size={15} color={colors.parchmentMuted} />
              <TextInput
                style={styles.searchInput}
                placeholder="Cerca giocatore per nome..."
                placeholderTextColor={colors.parchmentMuted}
                value={addMemberSearch}
                onChangeText={setAddMemberSearch}
              />
            </View>

            <ScrollView style={{ maxHeight: 340 }} contentContainerStyle={styles.sheetListPad}>
              {filteredAssignablePlayers.length === 0 ? (
                <Text style={styles.emptyGroupHint}>
                  Nessun giocatore disponibile da aggiungere.
                </Text>
              ) : (
                filteredAssignablePlayers.map((pl) => (
                  <TouchableOpacity
                    key={pl.id}
                    style={styles.pickerRow}
                    disabled={busyAction}
                    onPress={() => handleAddMember(pl.id)}
                  >
                    <View style={styles.initialsCircle}>
                      <Text style={styles.initialsText}>{getInitials(pl.label)}</Text>
                    </View>
                    <Text style={styles.pickerRowLabel}>{pl.label}</Text>
                    <View style={styles.addMiniPill}>
                      <Plus size={12} color={colors.void} />
                      <Text style={styles.addMiniPillText}>Ammetti</Text>
                    </View>
                  </TouchableOpacity>
                ))
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Create Party Modal */}
      <Modal
        visible={createPartyOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setCreatePartyOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.centerBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.dialogCard}>
            <View style={styles.sheetHeader}>
              <Text style={styles.sheetTitle}>Nuovo Gruppo / Party</Text>
              <TouchableOpacity
                style={styles.closeHit}
                onPress={() => setCreatePartyOpen(false)}
              >
                <X size={18} color={colors.parchmentLight} />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 16, gap: 12 }}>
              <Text style={styles.fieldLabel}>NOME DEL GRUPPO *</Text>
              <TextInput
                style={styles.fieldInput}
                placeholder="es. Compagnia del Corvo d’Argento"
                placeholderTextColor={colors.parchmentMuted}
                value={newPartyName}
                onChangeText={setNewPartyName}
              />

              <Text style={styles.fieldLabel}>COLORE ARALDICO</Text>
              <View style={styles.swatchesRow}>
                {PARTY_COLOR_SWATCHES.map((hex) => (
                  <TouchableOpacity
                    key={hex}
                    style={[
                      styles.colorSwatch,
                      { backgroundColor: hex },
                      newPartyColor === hex && styles.colorSwatchActive,
                    ]}
                    onPress={() => setNewPartyColor(hex)}
                  >
                    {newPartyColor === hex && (
                      <Check size={14} color={colors.void} strokeWidth={3} />
                    )}
                  </TouchableOpacity>
                ))}
              </View>

              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 6 }]}
                disabled={busyAction}
                onPress={handleCreateParty}
              >
                {busyAction ? (
                  <ActivityIndicator size="small" color={colors.void} />
                ) : (
                  <Text style={styles.primaryBtnText}>Crea Gruppo</Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Member Actions Bottom Sheet */}
      <Modal
        visible={selectedMemberForActions !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedMemberForActions(null)}
      >
        <View style={styles.sheetBackdrop}>
          <View style={styles.bottomSheet}>
            {selectedMemberForActions && (
              <>
                <View style={styles.sheetHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetEyebrow}>AZIONI AVVENTURIERO</Text>
                    <Text style={styles.sheetTitle}>
                      {selectedMemberForActions.player_name}
                    </Text>
                  </View>
                  <TouchableOpacity
                    style={styles.closeHit}
                    onPress={() => setSelectedMemberForActions(null)}
                  >
                    <X size={20} color={colors.parchmentLight} />
                  </TouchableOpacity>
                </View>

                <ScrollView contentContainerStyle={{ padding: 16, gap: 10, paddingBottom: 28 }}>
                  <Text style={styles.fieldLabel}>SPOSTA IN GRUPPO</Text>
                  <View style={styles.partyMoveGrid}>
                    <TouchableOpacity
                      style={[
                        styles.partyMoveBtn,
                        !selectedMemberForActions.party_id && styles.partyMoveBtnActive,
                      ]}
                      disabled={busyAction || !selectedMemberForActions.party_id}
                      onPress={() =>
                        handleMoveMemberParty(selectedMemberForActions.player_id, null)
                      }
                    >
                      <Text style={styles.partyMoveText}>Senza gruppo</Text>
                    </TouchableOpacity>
                    {parties.map((p) => {
                      const current = selectedMemberForActions.party_id === p.id;
                      return (
                        <TouchableOpacity
                          key={p.id}
                          style={[
                            styles.partyMoveBtn,
                            current && styles.partyMoveBtnActive,
                          ]}
                          disabled={busyAction || current}
                          onPress={() =>
                            handleMoveMemberParty(selectedMemberForActions.player_id, p.id)
                          }
                        >
                          <View
                            style={[
                              styles.groupDot,
                              { backgroundColor: p.color || colors.brassBase },
                            ]}
                          />
                          <Text style={styles.partyMoveText} numberOfLines={1}>
                            {p.name}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                  </View>

                  {activeCampaign && (
                    <TouchableOpacity
                      style={styles.sheetActionRow}
                      onPress={() => {
                        const m = selectedMemberForActions;
                        setSelectedMemberForActions(null);
                        setContentAccessTarget({
                          campaignId: activeCampaign.id,
                          playerId: m.player_id,
                          titleLabel: m.player_name,
                          subtitleLabel: m.party_name
                            ? `Gruppo: ${m.party_name}`
                            : 'Sblocchi individuali Wiki & Mappe',
                        });
                      }}
                    >
                      <Unlock size={16} color={colors.brassLight} />
                      <Text style={styles.sheetActionText}>
                        Gestisci Sblocchi Selettivi (Wiki & Mappe)
                      </Text>
                    </TouchableOpacity>
                  )}

                  {characterByPlayerId.has(selectedMemberForActions.player_id) && (
                    <TouchableOpacity
                      style={styles.sheetActionRow}
                      onPress={() => {
                        const ch = characterByPlayerId.get(
                          selectedMemberForActions.player_id,
                        )!;
                        setSelectedMemberForActions(null);
                        setReadingCharacter(ch);
                      }}
                    >
                      <BookOpen size={16} color={colors.brassLight} />
                      <Text style={styles.sheetActionText}>
                        Apri Scheda di{' '}
                        {characterByPlayerId.get(selectedMemberForActions.player_id)?.name}
                      </Text>
                    </TouchableOpacity>
                  )}

                  <TouchableOpacity
                    style={styles.sheetActionRow}
                    onPress={() => {
                      const pid = selectedMemberForActions.player_id;
                      setSelectedMemberForActions(null);
                      navigation.navigate('GmWhispers', { targetPlayerId: pid });
                    }}
                  >
                    <MessageSquare size={16} color={colors.brassLight} />
                    <Text style={styles.sheetActionText}>Invia Sussurro Segreto</Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    style={[styles.sheetActionRow, styles.sheetActionDanger]}
                    onPress={() => handleRemoveMember(selectedMemberForActions)}
                  >
                    <UserMinus size={16} color={colors.crimsonLight} />
                    <Text style={[styles.sheetActionText, { color: colors.crimsonLight }]}>
                      Rimuovi dalla Campagna
                    </Text>
                  </TouchableOpacity>
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* Assign Character to Player Bottom Sheet */}
      <Modal
        visible={assigningCharacter !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setAssigningCharacter(null)}
      >
        <KeyboardAvoidingView
          style={styles.sheetBackdrop}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <View style={styles.bottomSheet}>
            {assigningCharacter && (
              <>
                <View style={styles.sheetHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.sheetEyebrow}>ASSEGNAZIONE PERSONAGGIO</Text>
                    <Text style={styles.sheetTitle}>{assigningCharacter.name}</Text>
                  </View>
                  <TouchableOpacity
                    style={styles.closeHit}
                    onPress={() => setAssigningCharacter(null)}
                  >
                    <X size={20} color={colors.parchmentLight} />
                  </TouchableOpacity>
                </View>

                <View style={styles.sheetSearchWrap}>
                  <Search size={15} color={colors.parchmentMuted} />
                  <TextInput
                    style={styles.searchInput}
                    placeholder="Filtra giocatori eleggibili..."
                    placeholderTextColor={colors.parchmentMuted}
                    value={assigneeSearch}
                    onChangeText={setAssigneeSearch}
                  />
                </View>

                <ScrollView
                  style={{ maxHeight: 360 }}
                  contentContainerStyle={styles.sheetListPad}
                >
                  {/* Unassign option */}
                  <TouchableOpacity
                    style={[
                      styles.pickerRow,
                      !assigningCharacter.assigned_to && styles.pickerRowSelected,
                    ]}
                    disabled={busyAction}
                    onPress={() => handleAssignCharacter(null)}
                  >
                    <UserMinus size={16} color={colors.parchmentMuted} />
                    <Text style={styles.pickerRowLabel}>Nessuno (lascia PG libero)</Text>
                    {!assigningCharacter.assigned_to && (
                      <Check size={16} color={colors.brassLight} />
                    )}
                  </TouchableOpacity>

                  {filteredEligibleAssignees.length === 0 ? (
                    <Text style={styles.emptyGroupHint}>
                      Nessun giocatore iscritto/eleggibile trovato. Nelle campagne Long ammetti prima il giocatore nella tab «Iscritti»; nelle One-Shot/Quest approva prima l’iscrizione al tavolo.
                    </Text>
                  ) : (
                    filteredEligibleAssignees.map((assignee) => {
                      const selected = assigningCharacter.assigned_to === assignee.id;
                      return (
                        <TouchableOpacity
                          key={assignee.id}
                          style={[
                            styles.pickerRow,
                            selected && styles.pickerRowSelected,
                          ]}
                          disabled={busyAction}
                          onPress={() => handleAssignCharacter(assignee.id)}
                        >
                          <View style={styles.initialsCircle}>
                            <Text style={styles.initialsText}>
                              {getInitials(assignee.label)}
                            </Text>
                          </View>
                          <View style={{ flex: 1 }}>
                            <Text style={styles.pickerRowLabel}>{assignee.label}</Text>
                            {assignee.party_name ? (
                              <Text style={styles.memberSub}>{assignee.party_name}</Text>
                            ) : null}
                          </View>
                          {selected && <Check size={16} color={colors.emerald} />}
                        </TouchableOpacity>
                      );
                    })
                  )}
                </ScrollView>
              </>
            )}
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Read-Only Full Character Sheet Modal */}
      <GmCharacterSheetReaderModal
        visible={readingCharacter !== null}
        character={readingCharacter}
        assigneeLabel={
          readingCharacter?.assigned_to
            ? assigneeLabelById.get(readingCharacter.assigned_to) ?? null
            : null
        }
        isLongCampaign={isLongCampaign}
        onClose={() => setReadingCharacter(null)}
        onRequestAssign={(char) => setAssigningCharacter(char)}
        onWhisperPlayer={(pid) =>
          navigation.navigate('GmWhispers', { targetPlayerId: pid })
        }
      />

      {/* Selective & Secret Content Unlocks Modal */}
      <GmContentAccessModal
        visible={contentAccessTarget !== null}
        target={contentAccessTarget}
        onClose={() => setContentAccessTarget(null)}
      />

      {/* Create / Edit Session Modal */}
      <GmCreateSessionModal
        visible={createSessionOpen}
        editingSession={editingSession}
        campaignId={activeCampaign?.id}
        onClose={() => {
          setCreateSessionOpen(false);
          setEditingSession(null);
        }}
        onSessionSaved={() => {
          void refreshSessionData();
        }}
      />

      {/* Session Signups Modal */}
      <GmSessionSignupsModal
        visible={signupsSession !== null}
        session={signupsSession}
        onClose={() => setSignupsSession(null)}
        onSignupsUpdated={() => {
          void refreshSessionData();
        }}
        onSessionUpdated={() => {
          void refreshSessionData();
        }}
      />

      {/* Guide Markdown Live Preview */}
      {activeCampaign && (
        <CampaignGuideModal
          visible={guidePreviewOpen}
          campaign={{
            ...activeCampaign,
            player_primer: settingsPrimer,
          }}
          canConfirmRead={false}
          onClose={() => setGuidePreviewOpen(false)}
        />
      )}
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: colors.void,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
    backgroundColor: colors.stone,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  campaignSelectorBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 48,
  },
  topEyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  topEyebrow: {
    fontSize: 9,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.7,
  },
  formatPill: {
    paddingHorizontal: 5,
    paddingVertical: 1,
    borderRadius: 4,
    borderWidth: 1,
  },
  formatPillText: {
    fontSize: 8.5,
    fontWeight: '800',
  },
  campaignTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.parchmentLight,
    marginTop: 2,
  },
  statusPillsCol: {
    gap: 4,
    alignItems: 'flex-end',
  },
  statusMiniBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusBadgeEmerald: {
    backgroundColor: 'rgba(16, 185, 129, 0.14)',
    borderColor: 'rgba(16, 185, 129, 0.45)',
  },
  statusBadgeBrass: {
    backgroundColor: 'rgba(200, 157, 73, 0.16)',
    borderColor: colors.brassBase,
  },
  statusBadgeMuted: {
    backgroundColor: colors.stoneSurface,
    borderColor: colors.stoneBorder,
  },
  statusMiniText: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.parchmentMuted,
  },
  subTabsBar: {
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    backgroundColor: colors.stone,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  subTabBtn: {
    flex: 1,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    backgroundColor: colors.stoneSurface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    paddingHorizontal: 6,
  },
  subTabBtnActive: {
    backgroundColor: colors.brassBase,
    borderColor: colors.brassBase,
  },
  subTabText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.parchmentMuted,
  },
  subTabTextActive: {
    color: colors.void,
    fontWeight: '900',
  },
  container: {
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  infoBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    backgroundColor: 'rgba(200, 157, 73, 0.12)',
    borderWidth: 1,
    borderColor: colors.brassBase,
    borderRadius: 12,
    padding: 12,
  },
  infoBannerTitle: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  infoBannerSub: {
    fontSize: 11.5,
    color: colors.parchmentMuted,
    marginTop: 2,
    lineHeight: 16,
  },
  toggleStripCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 12,
    padding: 13,
  },
  toggleCardTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  toggleCardSub: {
    fontSize: 11.5,
    color: colors.parchmentMuted,
    marginTop: 2,
    lineHeight: 16,
  },
  dualActionRow: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryBtn: {
    flex: 1,
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 12,
  },
  primaryBtnText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: colors.void,
  },
  secondaryBtn: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 14,
  },
  secondaryBtnText: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  groupCard: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    overflow: 'hidden',
  },
  groupHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: colors.stone,
    minHeight: 48,
  },
  groupDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  groupTitle: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  countChip: {
    backgroundColor: 'rgba(200, 157, 73, 0.16)',
    borderRadius: 10,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  countChipText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.brassLight,
  },
  groupIconBtn: {
    minWidth: 36,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  groupBody: {
    padding: 10,
    gap: 8,
  },
  emptyGroupHint: {
    fontSize: 12,
    color: colors.parchmentMuted,
    textAlign: 'center',
    paddingVertical: 12,
    lineHeight: 17,
  },
  memberRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.stone,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 52,
  },
  initialsCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.brassDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  initialsText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  memberName: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  memberSub: {
    fontSize: 11,
    color: colors.parchmentMuted,
    marginTop: 1,
  },
  moreHit: {
    minWidth: 38,
    minHeight: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchCard: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    padding: 12,
    gap: 10,
  },
  searchInputRow: {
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
  chipsScroll: {
    gap: 8,
    alignItems: 'center',
  },
  chipBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 8,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    minHeight: 34,
    justifyContent: 'center',
  },
  chipBtnActive: {
    backgroundColor: colors.brassBase,
    borderColor: colors.brassBase,
  },
  chipBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.parchmentMuted,
  },
  chipBtnTextActive: {
    color: colors.void,
    fontWeight: '800',
  },
  emptyStateBox: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    padding: 28,
    alignItems: 'center',
    gap: 8,
  },
  emptyStateTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    color: colors.parchmentLight,
    textAlign: 'center',
  },
  emptyStateSub: {
    fontSize: 12,
    color: colors.parchmentMuted,
    textAlign: 'center',
    lineHeight: 18,
  },
  charCard: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    padding: 12,
    gap: 10,
  },
  charTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  charAvatar: {
    width: 54,
    height: 54,
    borderRadius: 10,
    backgroundColor: colors.stone,
  },
  charAvatarFallback: {
    width: 54,
    height: 54,
    borderRadius: 10,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassDark,
    alignItems: 'center',
    justifyContent: 'center',
  },
  charNameLine: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  charName: {
    flex: 1,
    fontSize: 15,
    fontWeight: '900',
    color: colors.parchmentLight,
  },
  levelBadge: {
    backgroundColor: 'rgba(200, 157, 73, 0.16)',
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  levelBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  charClassLine: {
    fontSize: 12,
    color: colors.parchmentMuted,
    marginTop: 2,
  },
  charVitalsInline: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 5,
  },
  miniStatPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.stone,
    paddingHorizontal: 7,
    paddingVertical: 2.5,
    borderRadius: 5,
  },
  miniStatText: {
    fontSize: 11,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
  xpInlineText: {
    fontSize: 11,
    color: colors.brassLight,
    fontWeight: '700',
  },
  assignBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 9,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 9,
    minHeight: 42,
  },
  assignBarFilled: {
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
    borderColor: 'rgba(16, 185, 129, 0.35)',
  },
  assignBarEmpty: {
    backgroundColor: colors.stone,
    borderColor: colors.stoneBorderLight,
  },
  assignBarText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.parchmentMuted,
  },
  assignBarAction: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  charActionsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  charReadBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 9,
    backgroundColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  charReadBtnText: {
    fontSize: 12.5,
    fontWeight: '900',
    color: colors.void,
  },
  charUnlockBtn: {
    minHeight: 42,
    paddingHorizontal: 14,
    borderRadius: 9,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  charUnlockBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.brassLight,
  },
  sessionsHeaderBar: {
    gap: 10,
  },
  newSessionCta: {
    minHeight: 44,
    borderRadius: 10,
    backgroundColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  newSessionCtaText: {
    fontSize: 13,
    fontWeight: '900',
    color: colors.void,
  },
  sessionCard: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    padding: 13,
    gap: 8,
  },
  sessionTopMeta: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  sessionDateText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  partyBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  partyBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
  sessionTitleText: {
    fontSize: 15,
    fontWeight: '900',
    color: colors.parchmentLight,
  },
  chapterSubText: {
    fontSize: 11.5,
    color: colors.brassBase,
    fontWeight: '700',
    marginTop: -4,
  },
  sessionInfoRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
  },
  sessionInfoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sessionInfoText: {
    fontSize: 11.5,
    color: colors.parchmentMuted,
  },
  sessionBtnsRow: {
    flexDirection: 'row',
    gap: 8,
    paddingTop: 6,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
  },
  sessionPrimaryBtn: {
    flex: 1,
    minHeight: 38,
    borderRadius: 8,
    backgroundColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sessionPrimaryBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.void,
  },
  sessionOutlineBtn: {
    minHeight: 38,
    paddingHorizontal: 12,
    borderRadius: 8,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorderLight,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  sessionOutlineBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.brassLight,
  },
  settingsCard: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    padding: 14,
    gap: 8,
  },
  settingsSectionTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.8,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 4,
  },
  switchRowBorder: {
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingTop: 12,
    marginTop: 4,
  },
  switchTitle: {
    fontSize: 13.5,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  switchSub: {
    fontSize: 11.5,
    color: colors.parchmentMuted,
    marginTop: 2,
    lineHeight: 16,
  },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.parchmentMuted,
    letterSpacing: 0.6,
  },
  fieldInput: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    color: colors.parchmentLight,
  },
  fieldTextArea: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  primerHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  previewGuideBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  previewGuideText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.brassLight,
  },
  primerTextArea: {
    minHeight: 150,
    textAlignVertical: 'top',
  },
  saveSettingsBtn: {
    minHeight: 48,
    borderRadius: 10,
    backgroundColor: colors.brassBase,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 4,
  },
  saveSettingsBtnText: {
    fontSize: 13.5,
    fontWeight: '900',
    color: colors.void,
  },
  disabledOpacity: {
    opacity: 0.5,
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.8)',
    justifyContent: 'flex-end',
  },
  centerBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.82)',
    justifyContent: 'center',
    padding: 18,
  },
  bottomSheet: {
    maxHeight: '86%',
    backgroundColor: colors.stoneSurface,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    borderTopWidth: 1.5,
    borderColor: colors.brassDark,
    overflow: 'hidden',
  },
  dialogCard: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.brassDark,
    overflow: 'hidden',
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    backgroundColor: colors.stone,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  sheetEyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.7,
  },
  sheetTitle: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.parchmentLight,
    marginTop: 1,
  },
  closeHit: {
    minWidth: 44,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetSubSection: {
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  sheetSearchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    margin: 16,
    marginBottom: 8,
    backgroundColor: colors.void,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 8,
    paddingHorizontal: 12,
    minHeight: 42,
  },
  sheetListPad: {
    paddingHorizontal: 16,
    paddingBottom: 28,
    gap: 8,
  },
  pickerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.stone,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 50,
  },
  pickerRowSelected: {
    borderColor: colors.emerald,
    backgroundColor: 'rgba(16, 185, 129, 0.08)',
  },
  pickerRowLabel: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
  addMiniPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.brassBase,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 6,
  },
  addMiniPillText: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.void,
  },
  swatchesRow: {
    flexDirection: 'row',
    gap: 10,
  },
  colorSwatch: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorSwatchActive: {
    borderWidth: 2.5,
    borderColor: colors.parchmentLight,
  },
  partyMoveGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  partyMoveBtn: {
    width: '48%',
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    backgroundColor: colors.stone,
    paddingHorizontal: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  partyMoveBtnActive: {
    borderColor: colors.brassBase,
    backgroundColor: 'rgba(200, 157, 73, 0.16)',
  },
  partyMoveText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
  sheetActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 10,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  sheetActionDanger: {
    borderColor: 'rgba(239, 68, 68, 0.4)',
  },
  sheetActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
});

export default GmCampaignManageScreen;

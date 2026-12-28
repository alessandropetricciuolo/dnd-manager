import React, { useMemo, useState } from 'react';
import {
  Image,
  Modal,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import {
  Backpack,
  BookOpen,
  ChevronDown,
  ChevronRight,
  Coins,
  Eye,
  Heart,
  MessageSquare,
  Shield,
  Skull,
  Sparkles,
  Swords,
  UserCheck,
  Wand2,
  X,
} from 'lucide-react-native';
import { colors } from '../../theme/colors';
import {
  deriveMobileCharacterStats,
  projectMobileCharacter,
} from '../../lib/character-projection';
import { readCharacterSheetV1 } from '../../lib/character-sheet';
import {
  DAGGERHEART_SHEET_MESSAGE,
  DAGGERHEART_SHEET_TITLE,
  isDaggerheartCharacter,
} from '../../lib/daggerheart';
import {
  calculateMobileLevelProgress,
  resolveBackgroundCatalogInfo,
  resolveRaceAndSubraceLabels,
} from '../../lib/long-campaign-helpers';
import { resolveImageUrl } from '../../utils/imageUrl';
import { RichMarkdownView } from '../common/RichMarkdownView';
import {
  CharacterPortraitModal,
  ClassSpellListModal,
  RulesDetailModal,
} from '../player/CharacterRulesModals';
import type {
  Character,
  ClassFeatureEntry,
  InventoryItemEntry,
  SpellEntry,
  WeaponAttackEntry,
} from '../../types';

type ReaderTab = 'combat' | 'stats' | 'spells' | 'features' | 'inventory';

export interface GmCharacterSheetReaderModalProps {
  visible: boolean;
  character: Character | null;
  assigneeLabel?: string | null;
  isLongCampaign?: boolean;
  onClose: () => void;
  onRequestAssign?: (character: Character) => void;
  onWhisperPlayer?: (playerId: string) => void;
}

function formatMod(mod?: number | null): string {
  if (typeof mod !== 'number' || !Number.isFinite(mod)) return '—';
  return mod >= 0 ? `+${mod}` : `${mod}`;
}

export const GmCharacterSheetReaderModal: React.FC<GmCharacterSheetReaderModalProps> = ({
  visible,
  character,
  assigneeLabel,
  isLongCampaign = false,
  onClose,
  onRequestAssign,
  onWhisperPlayer,
}) => {
  const [activeTab, setActiveTab] = useState<ReaderTab>('combat');
  const [expandedSpellIds, setExpandedSpellIds] = useState<Record<string, boolean>>({});
  const [portraitOpen, setPortraitOpen] = useState(false);
  const [classSpellListOpen, setClassSpellListOpen] = useState(false);
  const [rulesPayload, setRulesPayload] = useState<{
    title: string;
    subtitle?: string;
    markdown: string;
  } | null>(null);

  const projected = useMemo(
    () => (character ? projectMobileCharacter(character) : null),
    [character],
  );
  const derived = useMemo(
    () => (projected ? deriveMobileCharacterStats(projected) : null),
    [projected],
  );

  if (!visible || !character || !projected || !derived) return null;

  if (isDaggerheartCharacter(character)) {
    return (
      <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
        <View style={styles.backdrop}>
          <View style={[styles.modalCard, { height: undefined, padding: 24, gap: 12 }]}>
            <Text style={styles.eyebrow}>{DAGGERHEART_SHEET_TITLE}</Text>
            <Text style={styles.heroName}>{projected.name}</Text>
            <Text style={styles.identityText}>{DAGGERHEART_SHEET_MESSAGE}</Text>
            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Chiudi scheda eroe"
            >
              <X size={20} color={colors.parchmentLight} />
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    );
  }

  const snap = (projected.rules_snapshot ?? {}) as Record<string, any>;
  const sheet = readCharacterSheetV1(character.rules_snapshot ?? {});
  const derivedRules = (snap.derived_rules ?? {}) as Record<string, any>;

  const { raceLabel, subraceLabel } = resolveRaceAndSubraceLabels({
    raceSlug: projected.race_slug,
    subclassSlug: projected.subclass_slug,
    sheetRaceLabel: sheet?.raceLabel ?? null,
    sheetSubraceLabel: sheet?.subraceLabel ?? null,
  });
  const bgInfo = resolveBackgroundCatalogInfo({
    backgroundSlug: projected.background_slug,
    sheetBackgroundLabel: sheet?.backgroundLabel ?? null,
  });

  const portraitUri = resolveImageUrl(projected.image_url);
  const identityLine = [
    subraceLabel || raceLabel,
    projected.character_class || 'Avventuriero',
    projected.class_subclass ? `(${projected.class_subclass})` : null,
  ]
    .filter(Boolean)
    .join(' · ');

  const currentHp = projected.hit_points;
  const maxHp = snap.max_hp as number | undefined;
  const tempHp = (snap.temp_hp as number | undefined) ?? 0;
  const speed = (snap.speed as string | undefined) || '9m';
  const initiative = snap.initiative as number | undefined;
  const inspiration = Boolean(snap.inspiration);
  const exhaustion = typeof snap.exhaustion === 'number' ? snap.exhaustion : 0;
  const hitDice = snap.hit_dice as
    | { current?: number; total?: number; die?: string }
    | undefined;
  const deathSaves = (snap.death_saves as
    | { successes?: number; failures?: number }
    | undefined) ?? { successes: 0, failures: 0 };

  const weapons: WeaponAttackEntry[] = Array.isArray(snap.weapons) ? snap.weapons : [];
  const spells: SpellEntry[] = Array.isArray(snap.spells) ? snap.spells : [];
  const spellSlots: Array<{ level: number; count: number }> = Array.isArray(snap.spellSlots)
    ? snap.spellSlots
    : [];
  const usedSpellSlots = (snap.usedSpellSlots as Record<number, number> | undefined) ?? {};
  const spellcasting = (snap.spellcasting as Record<string, any> | undefined) ?? {};
  const features: ClassFeatureEntry[] = Array.isArray(snap.features) ? snap.features : [];
  const inventory: InventoryItemEntry[] = Array.isArray(snap.inventory) ? snap.inventory : [];
  const proficiencies = (snap.proficiencies as Record<string, string[]> | undefined) ?? {};
  const personality = (snap.personality as Record<string, string> | undefined) ?? {};
  const playerNotes = typeof snap.playerNotes === 'string' ? snap.playerNotes.trim() : '';

  const xpProgress = calculateMobileLevelProgress(projected.current_xp, projected.level);
  const hasClassSpellList = Boolean(derivedRules.spellcastingMd || derivedRules.spellsListMd);

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <View style={styles.modalCard}>
          {/* Header */}
          <View style={styles.header}>
            <TouchableOpacity
              style={styles.portraitThumbWrap}
              onPress={() => portraitUri && setPortraitOpen(true)}
              activeOpacity={0.85}
            >
              {portraitUri ? (
                <Image source={{ uri: portraitUri }} style={styles.portraitThumb} />
              ) : (
                <View style={styles.portraitFallback}>
                  <Shield size={22} color={colors.brassLight} />
                </View>
              )}
            </TouchableOpacity>

            <View style={{ flex: 1 }}>
              <View style={styles.eyebrowRow}>
                <Eye size={11} color={colors.brassLight} />
                <Text style={styles.eyebrow}>SCHEDA EROE · SOLA LETTURA GM</Text>
              </View>
              <Text style={styles.heroName} numberOfLines={1}>
                {projected.name}
              </Text>
              <Text style={styles.identityText} numberOfLines={1}>
                Lv. {projected.level || 1} · {identityLine}
              </Text>
            </View>

            <TouchableOpacity
              onPress={onClose}
              style={styles.closeBtn}
              accessibilityRole="button"
              accessibilityLabel="Chiudi scheda eroe"
            >
              <X size={20} color={colors.parchmentLight} />
            </TouchableOpacity>
          </View>

          {/* Assignee & Quick Actions Bar */}
          <View style={styles.assigneeStrip}>
            <TouchableOpacity
              style={styles.assigneePill}
              disabled={!onRequestAssign}
              onPress={() => onRequestAssign?.(character)}
              activeOpacity={0.8}
            >
              <UserCheck
                size={14}
                color={character.assigned_to ? colors.emerald : colors.brassLight}
              />
              <Text
                style={[
                  styles.assigneeText,
                  character.assigned_to && { color: colors.emerald },
                ]}
                numberOfLines={1}
              >
                {assigneeLabel || (character.assigned_to ? 'Giocatore assegnato' : 'Non assegnato')}
              </Text>
              {onRequestAssign && <Text style={styles.changeHint}>Cambia</Text>}
            </TouchableOpacity>

            {character.assigned_to && onWhisperPlayer ? (
              <TouchableOpacity
                style={styles.whisperMiniBtn}
                onPress={() => {
                  const pid = character.assigned_to!;
                  onClose();
                  onWhisperPlayer(pid);
                }}
                activeOpacity={0.8}
              >
                <MessageSquare size={14} color={colors.void} />
                <Text style={styles.whisperMiniText}>Sussurra</Text>
              </TouchableOpacity>
            ) : null}
          </View>

          {/* 5 Sheet Tabs */}
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.tabsScrollWrap}
            contentContainerStyle={styles.tabsContent}
          >
            {[
              { id: 'combat' as const, label: 'Combattimento', icon: Swords },
              { id: 'stats' as const, label: 'Statistiche', icon: Shield },
              { id: 'spells' as const, label: 'Incantesimi', icon: Wand2 },
              { id: 'features' as const, label: 'Privilegi', icon: Sparkles },
              { id: 'inventory' as const, label: 'Zaino & Lore', icon: Backpack },
            ].map((t) => {
              const Icon = t.icon;
              const active = activeTab === t.id;
              return (
                <TouchableOpacity
                  key={t.id}
                  style={[styles.tabPill, active && styles.tabPillActive]}
                  onPress={() => setActiveTab(t.id)}
                  activeOpacity={0.8}
                >
                  <Icon size={13} color={active ? colors.void : colors.parchmentMuted} />
                  <Text style={[styles.tabPillText, active && styles.tabPillTextActive]}>
                    {t.label}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* Main Sheet Content */}
          <ScrollView
            style={styles.body}
            contentContainerStyle={styles.bodyContent}
            showsVerticalScrollIndicator={false}
          >
            {activeTab === 'combat' && (
              <>
                {/* Core Vitals Grid */}
                <View style={styles.vitalsGrid}>
                  <View style={styles.vitalTile}>
                    <Heart size={15} color={colors.emerald} />
                    <Text style={styles.vitalValue}>
                      {currentHp ?? '—'}
                      {maxHp != null ? `/${maxHp}` : ''}
                      {tempHp > 0 ? ` (+${tempHp})` : ''}
                    </Text>
                    <Text style={styles.vitalLabel}>PUNTI FERITA</Text>
                  </View>
                  <View style={styles.vitalTile}>
                    <Shield size={15} color={colors.brassLight} />
                    <Text style={styles.vitalValue}>{projected.armor_class ?? '—'}</Text>
                    <Text style={styles.vitalLabel}>CA</Text>
                  </View>
                  <View style={styles.vitalTile}>
                    <Swords size={15} color={colors.brassBase} />
                    <Text style={styles.vitalValue}>{formatMod(initiative)}</Text>
                    <Text style={styles.vitalLabel}>INIZIATIVA</Text>
                  </View>
                  <View style={styles.vitalTile}>
                    <Sparkles size={15} color={colors.brassLight} />
                    <Text style={styles.vitalValue}>{speed}</Text>
                    <Text style={styles.vitalLabel}>VELOCITÀ</Text>
                  </View>
                </View>

                {/* Secondary Resources Strip */}
                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>RISORSE & CONDIZIONE</Text>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Dadi Vita</Text>
                    <Text style={styles.kvVal}>
                      {hitDice
                        ? `${hitDice.current ?? hitDice.total ?? 0}/${hitDice.total ?? 0} (${hitDice.die || 'd8'})`
                        : 'Non compilato'}
                    </Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Ispirazione Eroica</Text>
                    <Text style={[styles.kvVal, inspiration && { color: colors.brassLight }]}>
                      {inspiration ? '★ Attiva' : 'Assente'}
                    </Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>TS contro Morte</Text>
                    <Text style={styles.kvVal}>
                      ✓ {deathSaves.successes ?? 0}/3 · ✕ {deathSaves.failures ?? 0}/3
                    </Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Indebolimento</Text>
                    <Text
                      style={[styles.kvVal, exhaustion > 0 && { color: colors.crimsonLight }]}
                    >
                      Livello {exhaustion}/6
                    </Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Esperienza (PE)</Text>
                    <Text style={styles.kvVal}>
                      {projected.current_xp ?? 0}
                      {xpProgress.nextLevelXp ? ` / ${xpProgress.nextLevelXp} PE` : ' PE (Max)'}
                      {xpProgress.hasLevelUp ? ' · Level Up pronto!' : ''}
                    </Text>
                  </View>
                  {isLongCampaign && (
                    <View style={styles.kvRow}>
                      <Text style={styles.kvKey}>Monete</Text>
                      <Text style={[styles.kvVal, { color: colors.brassLight }]}>
                        {projected.coins_gp ?? 0} MO · {projected.coins_sp ?? 0} MA ·{' '}
                        {projected.coins_cp ?? 0} MR
                      </Text>
                    </View>
                  )}
                </View>

                {/* Rules Reference Chips */}
                <View style={styles.rulesChipsWrap}>
                  {(derivedRules.subraceTraitsMd || derivedRules.raceTraitsMd) && (
                    <TouchableOpacity
                      style={styles.ruleChip}
                      onPress={() =>
                        setRulesPayload({
                          title: subraceLabel || raceLabel || 'Tratti Razziali',
                          subtitle: 'Razza',
                          markdown: String(
                            derivedRules.subraceTraitsMd || derivedRules.raceTraitsMd || '',
                          ),
                        })
                      }
                    >
                      <BookOpen size={12} color={colors.brassLight} />
                      <Text style={styles.ruleChipText}>
                        {subraceLabel || raceLabel || 'Razza'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {derivedRules.classPrivilegesMd && (
                    <TouchableOpacity
                      style={styles.ruleChip}
                      onPress={() =>
                        setRulesPayload({
                          title: projected.character_class || 'Classe',
                          subtitle: 'Privilegi di Classe',
                          markdown: String(derivedRules.classPrivilegesMd),
                        })
                      }
                    >
                      <BookOpen size={12} color={colors.brassLight} />
                      <Text style={styles.ruleChipText}>
                        {projected.character_class || 'Classe'}
                      </Text>
                    </TouchableOpacity>
                  )}
                  {derivedRules.classSubclassMd && projected.class_subclass && (
                    <TouchableOpacity
                      style={styles.ruleChip}
                      onPress={() =>
                        setRulesPayload({
                          title: projected.class_subclass!,
                          subtitle: 'Sottoclasse',
                          markdown: String(derivedRules.classSubclassMd),
                        })
                      }
                    >
                      <BookOpen size={12} color={colors.brassLight} />
                      <Text style={styles.ruleChipText}>{projected.class_subclass}</Text>
                    </TouchableOpacity>
                  )}
                  {derivedRules.backgroundRulesMd && bgInfo.fullBadge && (
                    <TouchableOpacity
                      style={styles.ruleChip}
                      onPress={() =>
                        setRulesPayload({
                          title: bgInfo.fullBadge!,
                          subtitle: 'Background Regolistico',
                          markdown: String(derivedRules.backgroundRulesMd),
                        })
                      }
                    >
                      <BookOpen size={12} color={colors.brassLight} />
                      <Text style={styles.ruleChipText}>{bgInfo.fullBadge}</Text>
                    </TouchableOpacity>
                  )}
                </View>

                {/* Weapons & Attacks */}
                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>ARMI & ATTACCHI ({weapons.length})</Text>
                  {weapons.length === 0 ? (
                    <Text style={styles.emptyHint}>Nessun attacco registrato nella scheda.</Text>
                  ) : (
                    weapons.map((w) => (
                      <View key={w.id} style={styles.weaponRow}>
                        <View style={{ flex: 1 }}>
                          <Text style={styles.itemTitle}>{w.name}</Text>
                          <Text style={styles.itemSub}>
                            {[w.damageType, w.range, w.properties].filter(Boolean).join(' · ') ||
                              'Attacco'}
                          </Text>
                        </View>
                        <View style={styles.weaponBadges}>
                          {w.attackBonus !== undefined && (
                            <View style={styles.hitBadge}>
                              <Text style={styles.hitBadgeText}>{formatMod(w.attackBonus)}</Text>
                            </View>
                          )}
                          <View style={styles.dmgBadge}>
                            <Text style={styles.dmgBadgeText}>{w.damage || '—'}</Text>
                          </View>
                        </View>
                      </View>
                    ))
                  )}
                </View>
              </>
            )}

            {activeTab === 'stats' && (
              <>
                <View style={styles.sectionCard}>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Bonus Competenza</Text>
                    <Text style={[styles.kvVal, { color: colors.brassLight }]}>
                      {formatMod(derived.proficiencyBonus)}
                    </Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Percezione Passiva</Text>
                    <Text style={styles.kvVal}>{derived.passivePerception ?? '—'}</Text>
                  </View>
                </View>

                {/* 6 Abilities */}
                <View style={styles.abilitiesGrid}>
                  {derived.abilityScores.map((ab) => (
                    <View key={ab.key} style={styles.abilityBox}>
                      <Text style={styles.abilityLabel}>{ab.label}</Text>
                      <Text style={styles.abilityMod}>{formatMod(ab.modifier)}</Text>
                      <Text style={styles.abilityScore}>{ab.score ?? '—'}</Text>
                    </View>
                  ))}
                </View>

                {/* Saving Throws */}
                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>TIRI SALVEZZA</Text>
                  <View style={styles.twoColWrap}>
                    {derived.savingThrows.map((st) => (
                      <View key={st.key} style={styles.statMiniRow}>
                        <Text style={[styles.profDot, st.proficient && styles.profDotActive]}>
                          {st.proficient ? '●' : '○'}
                        </Text>
                        <Text style={styles.statMiniName}>{st.name}</Text>
                        <Text style={styles.statMiniBonus}>{formatMod(st.bonus)}</Text>
                      </View>
                    ))}
                  </View>
                </View>

                {/* 18 Skills */}
                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>ABILITÀ</Text>
                  {derived.skills.map((sk) => (
                    <View key={sk.key} style={styles.skillRow}>
                      <Text
                        style={[
                          styles.profDot,
                          (sk.proficient || sk.expertise) && styles.profDotActive,
                        ]}
                      >
                        {sk.expertise ? '★' : sk.proficient ? '●' : '○'}
                      </Text>
                      <Text style={styles.skillName}>
                        {sk.name}{' '}
                        <Text style={styles.skillAbilityTag}>({sk.abilityLabel})</Text>
                      </Text>
                      <Text style={styles.statMiniBonus}>{formatMod(sk.bonus)}</Text>
                    </View>
                  ))}
                </View>

                {/* Proficiencies */}
                {(proficiencies.armor?.length ||
                  proficiencies.weapons?.length ||
                  proficiencies.tools?.length ||
                  proficiencies.languages?.length) ? (
                  <View style={styles.sectionCard}>
                    <Text style={styles.cardTitle}>COMPETENZE & LINGUAGGI</Text>
                    {!!proficiencies.armor?.length && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Armature: </Text>
                        {proficiencies.armor.join(', ')}
                      </Text>
                    )}
                    {!!proficiencies.weapons?.length && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Armi: </Text>
                        {proficiencies.weapons.join(', ')}
                      </Text>
                    )}
                    {!!proficiencies.tools?.length && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Strumenti: </Text>
                        {proficiencies.tools.join(', ')}
                      </Text>
                    )}
                    {!!proficiencies.languages?.length && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Linguaggi: </Text>
                        {proficiencies.languages.join(', ')}
                      </Text>
                    )}
                  </View>
                ) : null}
              </>
            )}

            {activeTab === 'spells' && (
              <>
                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>PARAMETRI INCANTATORE</Text>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Caratteristica</Text>
                    <Text style={styles.kvVal}>
                      {spellcasting.ability ? String(spellcasting.ability).toUpperCase() : '—'}
                    </Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>CD Tiro Salvezza</Text>
                    <Text style={[styles.kvVal, { color: colors.brassLight }]}>
                      {spellcasting.saveDc ?? '—'}
                    </Text>
                  </View>
                  <View style={styles.kvRow}>
                    <Text style={styles.kvKey}>Bonus Attacco Magico</Text>
                    <Text style={styles.kvVal}>{formatMod(spellcasting.attackBonus)}</Text>
                  </View>

                  {hasClassSpellList && (
                    <TouchableOpacity
                      style={styles.classSpellBtn}
                      onPress={() => setClassSpellListOpen(true)}
                      activeOpacity={0.8}
                    >
                      <BookOpen size={14} color={colors.brassLight} />
                      <Text style={styles.classSpellBtnText}>
                        Consulta Lista Incantesimi di Classe (PHB)
                      </Text>
                    </TouchableOpacity>
                  )}
                </View>

                {spellSlots.length > 0 && (
                  <View style={styles.sectionCard}>
                    <Text style={styles.cardTitle}>SLOT INCANTESIMI</Text>
                    <View style={styles.slotsWrap}>
                      {spellSlots.map((slot) => {
                        const used = usedSpellSlots[slot.level] ?? 0;
                        const rem = Math.max(0, slot.count - used);
                        return (
                          <View key={slot.level} style={styles.slotChip}>
                            <Text style={styles.slotLvl}>Lv. {slot.level}</Text>
                            <Text style={styles.slotCount}>
                              {rem}/{slot.count} liberi
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </View>
                )}

                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>INCANTESIMI DEL PG ({spells.length})</Text>
                  {spells.length === 0 ? (
                    <Text style={styles.emptyHint}>Nessun incantesimo registrato nella scheda.</Text>
                  ) : (
                    spells.map((sp) => {
                      const open = Boolean(expandedSpellIds[sp.id]);
                      return (
                        <View key={sp.id} style={styles.spellItem}>
                          <TouchableOpacity
                            style={styles.spellHeaderRow}
                            onPress={() =>
                              setExpandedSpellIds((prev) => ({ ...prev, [sp.id]: !open }))
                            }
                            activeOpacity={0.8}
                          >
                            <View style={{ flex: 1 }}>
                              <Text style={styles.itemTitle}>
                                {sp.level === 0 ? 'Trucchetto' : `Lv. ${sp.level}`} · {sp.name}
                              </Text>
                              {(sp.summary || sp.components) && (
                                <Text style={styles.itemSub}>
                                  {[
                                    sp.prepared ? 'Preparato' : null,
                                    sp.concentration ? 'Concentrazione' : null,
                                    sp.ritual ? 'Rituale' : null,
                                    sp.components,
                                    sp.summary,
                                  ]
                                    .filter(Boolean)
                                    .join(' · ')}
                                </Text>
                              )}
                            </View>
                            {sp.description ? (
                              open ? (
                                <ChevronDown size={15} color={colors.brassLight} />
                              ) : (
                                <ChevronRight size={15} color={colors.parchmentMuted} />
                              )
                            ) : null}
                          </TouchableOpacity>
                          {open && sp.description ? (
                            <View style={styles.spellBody}>
                              <RichMarkdownView markdown={sp.description} compact />
                            </View>
                          ) : null}
                        </View>
                      );
                    })
                  )}
                </View>
              </>
            )}

            {activeTab === 'features' && (
              <View style={styles.sectionCard}>
                <Text style={styles.cardTitle}>PRIVILEGI & CAPACITÀ ({features.length})</Text>
                {features.length === 0 ? (
                  <Text style={styles.emptyHint}>Nessun privilegio registrato nello snapshot.</Text>
                ) : (
                  features.map((feat) => (
                    <View key={feat.id} style={styles.featureCard}>
                      <View style={styles.featureHeaderRow}>
                        <Text style={styles.itemTitle}>{feat.name}</Text>
                        {feat.usesMax != null && (
                          <View style={styles.usesBadge}>
                            <Text style={styles.usesBadgeText}>
                              {feat.usesCurrent ?? feat.usesMax}/{feat.usesMax} usi
                            </Text>
                          </View>
                        )}
                      </View>
                      {feat.description ? (
                        <View style={{ marginTop: 6 }}>
                          <RichMarkdownView markdown={feat.description} compact />
                        </View>
                      ) : null}
                    </View>
                  ))
                )}
              </View>
            )}

            {activeTab === 'inventory' && (
              <>
                <View style={styles.sectionCard}>
                  <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                    <Coins size={14} color={colors.brassLight} />
                    <Text style={[styles.cardTitle, { marginBottom: 0 }]}>
                      ZAINO & EQUIPAGGIAMENTO ({inventory.length})
                    </Text>
                  </View>
                  {inventory.length === 0 ? (
                    <Text style={styles.emptyHint}>Zaino vuoto o non compilato.</Text>
                  ) : (
                    inventory.map((it) => (
                      <View key={it.id} style={styles.invRow}>
                        <Text style={styles.invText}>
                          • {it.name}
                          {it.quantity && it.quantity > 1 ? ` (×${it.quantity})` : ''}
                        </Text>
                        {it.notes ? <Text style={styles.itemSub}>{it.notes}</Text> : null}
                      </View>
                    ))
                  )}
                </View>

                {(personality.traits ||
                  personality.ideals ||
                  personality.bonds ||
                  personality.flaws) && (
                  <View style={styles.sectionCard}>
                    <Text style={styles.cardTitle}>PERSONALITÀ</Text>
                    {!!personality.traits && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Tratti: </Text>
                        {personality.traits}
                      </Text>
                    )}
                    {!!personality.ideals && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Ideali: </Text>
                        {personality.ideals}
                      </Text>
                    )}
                    {!!personality.bonds && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Legami: </Text>
                        {personality.bonds}
                      </Text>
                    )}
                    {!!personality.flaws && (
                      <Text style={styles.profLine}>
                        <Text style={styles.profHead}>Difetti: </Text>
                        {personality.flaws}
                      </Text>
                    )}
                  </View>
                )}

                {!!playerNotes && (
                  <View style={styles.sectionCard}>
                    <Text style={styles.cardTitle}>APPUNTI DEL GIOCATORE</Text>
                    <Text style={styles.loreText}>{playerNotes}</Text>
                  </View>
                )}

                <View style={styles.sectionCard}>
                  <Text style={styles.cardTitle}>BACKGROUND & STORIA</Text>
                  {projected.background?.trim() ? (
                    <Text style={styles.loreText}>{projected.background}</Text>
                  ) : (
                    <Text style={styles.emptyHint}>Nessun background narrativo inserito.</Text>
                  )}
                </View>
              </>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <TouchableOpacity style={styles.footerCloseBtn} onPress={onClose} activeOpacity={0.85}>
              <Text style={styles.footerCloseText}>Chiudi Scheda</Text>
            </TouchableOpacity>
          </View>
        </View>

        <CharacterPortraitModal
          visible={portraitOpen}
          name={projected.name}
          level={projected.level}
          identityLine={identityLine}
          imageUrl={projected.image_url}
          isLongCampaign={isLongCampaign}
          coinsGp={projected.coins_gp}
          coinsSp={projected.coins_sp}
          coinsCp={projected.coins_cp}
          onClose={() => setPortraitOpen(false)}
        />

        <ClassSpellListModal
          visible={classSpellListOpen}
          classNameLabel={projected.character_class}
          spellcastingMd={derivedRules.spellcastingMd}
          spellsListMd={derivedRules.spellsListMd}
          spellsDetailsMd={derivedRules.spellsDetailsMd}
          onClose={() => setClassSpellListOpen(false)}
        />

        <RulesDetailModal
          visible={rulesPayload !== null}
          title={rulesPayload?.title || ''}
          subtitle={rulesPayload?.subtitle}
          markdown={rulesPayload?.markdown || ''}
          onClose={() => setRulesPayload(null)}
        />
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.86)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    height: '92%',
    backgroundColor: colors.void,
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderTopWidth: 1.5,
    borderColor: colors.brassDark,
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.stone,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  portraitThumbWrap: {
    width: 48,
    height: 48,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: colors.brassBase,
    backgroundColor: colors.stoneSurface,
  },
  portraitThumb: {
    width: '100%',
    height: '100%',
  },
  portraitFallback: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eyebrowRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  eyebrow: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.7,
  },
  heroName: {
    fontSize: 17,
    fontWeight: '900',
    color: colors.parchmentLight,
    marginTop: 1,
  },
  identityText: {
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
  assigneeStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 8,
    backgroundColor: colors.stoneSurface,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  assigneePill: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    minHeight: 38,
  },
  assigneeText: {
    flex: 1,
    fontSize: 12,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
  changeHint: {
    fontSize: 11,
    fontWeight: '800',
    color: colors.brassLight,
  },
  whisperMiniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: colors.brassBase,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    minHeight: 38,
  },
  whisperMiniText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.void,
  },
  tabsScrollWrap: {
    flexGrow: 0,
    backgroundColor: colors.stone,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  tabsContent: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
  },
  tabPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    minHeight: 36,
  },
  tabPillActive: {
    backgroundColor: colors.brassBase,
    borderColor: colors.brassBase,
  },
  tabPillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.parchmentMuted,
  },
  tabPillTextActive: {
    color: colors.void,
    fontWeight: '800',
  },
  body: {
    flex: 1,
  },
  bodyContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 28,
  },
  vitalsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  vitalTile: {
    width: '48.5%',
    backgroundColor: colors.stoneSurface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    paddingVertical: 11,
    paddingHorizontal: 10,
    alignItems: 'center',
    gap: 3,
  },
  vitalValue: {
    fontSize: 16,
    fontWeight: '900',
    color: colors.parchmentLight,
  },
  vitalLabel: {
    fontSize: 9.5,
    fontWeight: '800',
    color: colors.parchmentMuted,
    letterSpacing: 0.6,
  },
  sectionCard: {
    backgroundColor: colors.stoneSurface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    padding: 13,
    gap: 8,
  },
  cardTitle: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.brassLight,
    letterSpacing: 0.8,
    marginBottom: 2,
  },
  kvRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 3,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59, 50, 43, 0.5)',
  },
  kvKey: {
    fontSize: 12,
    color: colors.parchmentMuted,
  },
  kvVal: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  rulesChipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  ruleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(200, 157, 73, 0.14)',
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  ruleChipText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: colors.brassLight,
  },
  weaponRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 8,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
  },
  itemTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  itemSub: {
    fontSize: 11,
    color: colors.parchmentMuted,
    marginTop: 2,
  },
  weaponBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  hitBadge: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  hitBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  dmgBadge: {
    backgroundColor: 'rgba(148, 33, 33, 0.22)',
    borderWidth: 1,
    borderColor: colors.crimson,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  dmgBadgeText: {
    fontSize: 11.5,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
  abilitiesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  abilityBox: {
    width: '31.4%',
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  abilityLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: colors.brassLight,
  },
  abilityMod: {
    fontSize: 18,
    fontWeight: '900',
    color: colors.parchmentLight,
    marginVertical: 2,
  },
  abilityScore: {
    fontSize: 11,
    color: colors.parchmentMuted,
    fontWeight: '700',
  },
  twoColWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 6,
  },
  statMiniRow: {
    width: '48%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: colors.stone,
    paddingHorizontal: 8,
    paddingVertical: 6,
    borderRadius: 6,
  },
  profDot: {
    fontSize: 11,
    color: colors.parchmentDim,
  },
  profDotActive: {
    color: colors.brassLight,
  },
  statMiniName: {
    flex: 1,
    fontSize: 12,
    color: colors.parchmentLight,
  },
  statMiniBonus: {
    fontSize: 12.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  skillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 5,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(59, 50, 43, 0.4)',
  },
  skillName: {
    flex: 1,
    fontSize: 12.5,
    color: colors.parchmentLight,
  },
  skillAbilityTag: {
    fontSize: 10.5,
    color: colors.parchmentMuted,
  },
  profLine: {
    fontSize: 12,
    color: colors.parchmentLight,
    lineHeight: 18,
  },
  profHead: {
    fontWeight: '800',
    color: colors.brassLight,
  },
  classSpellBtn: {
    marginTop: 6,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    backgroundColor: 'rgba(200, 157, 73, 0.14)',
    borderWidth: 1,
    borderColor: colors.brassBase,
    borderRadius: 8,
    paddingVertical: 9,
  },
  classSpellBtnText: {
    fontSize: 12,
    fontWeight: '800',
    color: colors.brassLight,
  },
  slotsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  slotChip: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  slotLvl: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  slotCount: {
    fontSize: 12,
    fontWeight: '700',
    color: colors.parchmentLight,
  },
  spellItem: {
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingTop: 8,
  },
  spellHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  spellBody: {
    marginTop: 8,
    padding: 10,
    backgroundColor: colors.stone,
    borderRadius: 8,
  },
  featureCard: {
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingTop: 10,
  },
  featureHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  usesBadge: {
    backgroundColor: colors.stone,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  usesBadgeText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: colors.brassLight,
  },
  invRow: {
    paddingVertical: 4,
  },
  invText: {
    fontSize: 12.5,
    color: colors.parchmentLight,
  },
  loreText: {
    fontSize: 12.5,
    lineHeight: 19,
    color: colors.parchmentLight,
  },
  emptyHint: {
    fontSize: 12,
    fontStyle: 'italic',
    color: colors.parchmentMuted,
  },
  footer: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    backgroundColor: colors.stone,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
  },
  footerCloseBtn: {
    backgroundColor: colors.stoneSurface,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 10,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  footerCloseText: {
    fontSize: 13,
    fontWeight: '800',
    color: colors.parchmentLight,
  },
});

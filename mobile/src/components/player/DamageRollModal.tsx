import React, { useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Keyboard,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { Dices, Plus, Trash2, X } from 'lucide-react-native';
import { countDamageDice, formatDamageFormula, parseExtraDamage, parseSpellRollFormula, rollDamage } from '../../lib/weapon-damage';
import type { DamageComponent, DamageRollResult } from '../../lib/weapon-damage';
import { colors } from '../../theme/colors';

export type DamageRollSource =
  | { kind: 'weapon'; base: DamageComponent[]; classBonus: (DamageComponent & { hint: string }) | null }
  | { kind: 'spell'; suggestions: string[] };

interface DamageRollModalProps {
  visible: boolean;
  onClose: () => void;
  attackName: string;
  source: DamageRollSource;
  onRoll: (result: DamageRollResult, critical: boolean) => void;
}

interface ExtraDraft {
  formula: string;
  damageType: string;
}

export function DamageRollModal({ visible, onClose, attackName, source, onRoll }: DamageRollModalProps) {
  const [includeClassBonus, setIncludeClassBonus] = useState(false);
  const [critical, setCritical] = useState(false);
  const [extras, setExtras] = useState<Array<{ id: number; component: DamageComponent }>>([]);
  const [draft, setDraft] = useState<ExtraDraft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<DamageRollResult | null>(null);
  const [spellFormula, setSpellFormula] = useState('');
  const nextId = useRef(1);
  const scroll = useRef<React.ComponentRef<typeof ScrollView>>(null);

  const isSpell = source.kind === 'spell';
  const base = isSpell ? parseSpellRollFormula(spellFormula, attackName, '') : source.base;
  const classBonus = isSpell ? null : source.classBonus;
  const components = [...(base ?? [])];
  if (includeClassBonus && classBonus) components.push(classBonus);
  components.push(...extras.map(({ component }) => component));
  const diceCount = countDamageDice(components, critical);
  const rolledDice = result?.components.reduce((sum, component) => sum + component.rolls.length, 0) ?? 0;
  const complete = result !== null && rolledDice === diceCount;
  const rollingInSteps = result !== null && !complete;
  const rolledGroups = result?.components.filter((component) => component.rolls.length > 0) ?? [];
  const lastRolled = rolledGroups[rolledGroups.length - 1];
  const lastFace = lastRolled?.rolls[lastRolled.rolls.length - 1];
  const canRoll = base !== null && draft === null;

  function changeSpellFormula(value: string) {
    setSpellFormula(value);
    setResult(null);
  }

  function addExtra() {
    if (!draft) return;
    const damageType = draft.damageType.trim();
    const id = nextId.current;
    const component = parseExtraDamage(draft.formula, `Danno extra ${id}`, damageType);
    if ((!isSpell && !damageType) || !component) {
      const message = !isSpell && !damageType
        ? 'Indica il tipo di danno.'
        : 'Inserisci una formula valida (per esempio 2d6+3) o un numero intero positivo.';
      setError(message);
      return;
    }
    nextId.current += 1;
    setExtras((current) => [...current, { id, component }]);
    setResult(null);
    setDraft(null);
    setError(null);
    Keyboard.dismiss();
  }

  function executeRoll(oneAtATime: boolean) {
    if (!canRoll) return;
    Keyboard.dismiss();
    const nextResult = rollDamage(components, critical, undefined, {
      previous: rollingInSteps ? result : null,
      oneAtATime,
    });
    setResult(nextResult);
    if (nextResult.components.reduce((sum, component) => sum + component.rolls.length, 0) < diceCount) return;
    onRoll(nextResult, critical);
    if (Platform.OS === 'ios') {
      AccessibilityInfo.announceForAccessibility(`Totale ${nextResult.total}`);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <KeyboardAvoidingView
        style={styles.backdrop}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <View style={styles.card} accessibilityViewIsModal>
          <View style={styles.header}>
            <Dices size={22} color={colors.brassLight} />
            <View style={styles.grow}>
              <Text style={styles.eyebrow}>{isSpell ? 'TIRO INCANTESIMO' : 'TIRO DANNI'}</Text>
              <Text accessibilityRole="header" style={styles.title}>{attackName}</Text>
            </View>
            <TouchableOpacity
              style={styles.iconButton}
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel="Chiudi tiro"
            >
              <X size={20} color={colors.parchmentMuted} />
            </TouchableOpacity>
          </View>

          <ScrollView
            ref={scroll}
            style={styles.scroll}
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
          >
            {isSpell ? (
              <View style={styles.editor}>
                <Text style={styles.label}>Dadi dell’incantesimo</Text>
                {source.suggestions.length > 0 && (
                  <>
                    <Text style={styles.detail}>Formule trovate nel testo</Text>
                    <View style={styles.suggestions}>
                      {source.suggestions.map((formula) => (
                        <TouchableOpacity
                          key={formula}
                          style={styles.formulaChip}
                          accessibilityRole="button"
                          onPress={() => changeSpellFormula(formula)}
                        >
                          <Text style={styles.link}>{formula}</Text>
                        </TouchableOpacity>
                      ))}
                    </View>
                  </>
                )}
                <TextInput
                  accessibilityLabel="Formula dell’incantesimo"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="Es. 8d6 o 2d8+1d6+3"
                  placeholderTextColor={colors.parchmentDim}
                  style={styles.input}
                  value={spellFormula}
                  onChangeText={changeSpellFormula}
                />
                {spellFormula.trim() !== '' && !base && (
                  <Text style={styles.error}>Controlla la formula dei dadi.</Text>
                )}
              </View>
            ) : (
              <View style={styles.line}>
                <View style={styles.grow}>
                  <Text style={styles.label}>Danno base</Text>
                  <Text style={styles.detail}>{[...new Set(source.base.map((component) => component.damageType).filter(Boolean))].join(' · ')}</Text>
                </View>
                <Text style={styles.formula}>{formatDamageFormula(source.base, critical)}</Text>
              </View>
            )}

            {classBonus && (
              <View style={styles.line}>
                <View style={styles.grow}>
                  <Text style={styles.label}>{classBonus.label}</Text>
                  <Text style={styles.detail}>{formatDamageFormula([classBonus], critical)}</Text>
                  <Text style={styles.detail}>{classBonus.hint}</Text>
                </View>
                <Switch
                  accessibilityLabel={classBonus.label}
                  accessibilityHint={classBonus.hint}
                  value={includeClassBonus}
                  onValueChange={(value) => {
                    setIncludeClassBonus(value);
                    setResult(null);
                  }}
                  trackColor={{ false: colors.stoneBorderLight, true: colors.brassDark }}
                  thumbColor={includeClassBonus ? colors.brassLight : colors.parchmentMuted}
                />
              </View>
            )}

            <View style={styles.line}>
              <View style={styles.grow}>
                <Text style={styles.label}>Colpo critico</Text>
                <Text style={styles.detail}>{isSpell ? 'Solo se il tiro per colpire dell’incantesimo è un critico.' : 'Raddoppia i dadi di danno.'}</Text>
              </View>
              <Switch
                accessibilityLabel="Colpo critico"
                accessibilityHint="Raddoppia i dadi di danno"
                value={critical}
                onValueChange={(value) => {
                  setCritical(value);
                  setResult(null);
                }}
                trackColor={{ false: colors.stoneBorderLight, true: colors.brassDark }}
                thumbColor={critical ? colors.brassLight : colors.parchmentMuted}
              />
            </View>

            {extras.map(({ id, component }) => (
              <View key={id} style={styles.line}>
                <View style={styles.grow}>
                  <Text style={styles.label}>{component.label}</Text>
                  <Text style={styles.detail}>
                    {formatDamageFormula([component], critical)} · {component.damageType}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.iconButton}
                  accessibilityRole="button"
                  accessibilityLabel={`Rimuovi ${component.label.toLowerCase()}`}
                  onPress={() => {
                    setExtras((current) => current.filter((entry) => entry.id !== id));
                    setResult(null);
                  }}
                >
                  <Trash2 size={17} color={colors.parchmentMuted} />
                </TouchableOpacity>
              </View>
            ))}

            {draft ? (
              <View
                style={styles.editor}
                onLayout={(event) => scroll.current?.scrollTo({ y: event.nativeEvent.layout.y })}
              >
                <Text style={styles.label}>Danno extra</Text>
                <TextInput
                  accessibilityLabel="Formula o danno fisso"
                  autoCapitalize="none"
                  autoCorrect={false}
                  placeholder="Formula o danno fisso (2d6+3 o 4)"
                  placeholderTextColor={colors.parchmentDim}
                  style={styles.input}
                  value={draft.formula}
                  onChangeText={(formula) => {
                    setDraft({ ...draft, formula });
                    setError(null);
                  }}
                />
                <TextInput
                  accessibilityLabel="Tipo di danno"
                  placeholder={isSpell ? 'Tipo di danno (facoltativo)' : 'Tipo di danno (es. fuoco)'}
                  placeholderTextColor={colors.parchmentDim}
                  style={styles.input}
                  value={draft.damageType}
                  onChangeText={(damageType) => {
                    setDraft({ ...draft, damageType });
                    setError(null);
                  }}
                />
                {error && <Text style={styles.error} accessibilityRole="alert">{error}</Text>}
                <View style={styles.editorActions}>
                  <TouchableOpacity
                    style={styles.secondaryButton}
                    accessibilityRole="button"
                    onPress={() => {
                      setDraft(null);
                      setError(null);
                      Keyboard.dismiss();
                    }}
                  >
                    <Text style={styles.detail}>Annulla</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.secondaryButton} accessibilityRole="button" onPress={addExtra}>
                    <Text style={styles.link}>Aggiungi</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ) : (
              <TouchableOpacity
                style={styles.secondaryButton}
                accessibilityRole="button"
                onPress={() => {
                  setResult(null);
                  setDraft({ formula: '', damageType: '' });
                }}
              >
                <Plus size={16} color={colors.brassLight} />
                <Text style={styles.link}>{isSpell ? 'Aggiungi dadi o bonus' : 'Aggiungi danno'}</Text>
              </TouchableOpacity>
            )}

            {complete && (
              <View
                style={styles.result}
                onLayout={(event) => scroll.current?.scrollTo({ y: event.nativeEvent.layout.y })}
              >
                <View style={styles.totalRow} accessibilityLiveRegion="polite">
                  <Text style={styles.label}>{isSpell ? 'Totale' : 'Danno totale'}</Text>
                  <Text style={styles.total}>{result.total}</Text>
                </View>
                {result.components.map((component, index) => {
                  const breakdown = component.rolls.length > 0
                    ? `${component.rolls.length}${component.die} → ${component.rolls.join(' + ')}` + (
                      component.modifier ? ` ${component.modifier > 0 ? '+' : '−'} ${Math.abs(component.modifier)}` : ''
                    )
                    : null;
                  return (
                    <View key={index} style={styles.resultLine}>
                      <View style={styles.grow}>
                        <Text style={styles.label}>{component.label}</Text>
                        <Text style={styles.detail}>
                          {[component.damageType, breakdown].filter(Boolean).join(' · ')}
                        </Text>
                      </View>
                      <Text style={styles.formula}>{component.total}</Text>
                    </View>
                  );
                })}
              </View>
            )}
          </ScrollView>

          <View style={styles.footer}>
            <Text style={styles.eyebrow}>FORMULA</Text>
            <Text style={styles.preview} numberOfLines={2}>{base ? formatDamageFormula(components, critical) : '—'}</Text>
            {rollingInSteps && (
              <Text style={styles.detail} accessibilityLiveRegion="polite">
                {rolledDice} di {diceCount} dadi tirati · Ultimo {lastRolled?.die} {lastFace}
              </Text>
            )}
            <TouchableOpacity
              style={[styles.rollButton, !canRoll && styles.disabled]}
              disabled={!canRoll}
              accessibilityRole="button"
              accessibilityState={{ disabled: !canRoll }}
              onPress={() => executeRoll(false)}
            >
              <Dices size={18} color={colors.void} />
              <Text style={styles.rollText}>
                {rollingInSteps ? 'Tira i dadi rimanenti' : complete ? 'Tira di nuovo' : diceCount > 1 ? 'Tira tutti i dadi' : 'Tira'}
              </Text>
            </TouchableOpacity>
            {diceCount > 1 && (
              <TouchableOpacity
                style={[styles.singleRollButton, !canRoll && styles.disabled]}
                disabled={!canRoll}
                accessibilityRole="button"
                onPress={() => executeRoll(true)}
              >
                <Text style={styles.link}>Tira un dado</Text>
              </TouchableOpacity>
            )}
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
    backgroundColor: 'rgba(0,0,0,0.8)',
  },
  card: {
    width: '100%',
    maxWidth: 480,
    maxHeight: '94%',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    backgroundColor: colors.stoneSurface,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  grow: { flex: 1 },
  eyebrow: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
    color: colors.parchmentMuted,
  },
  title: { fontSize: 19, fontWeight: '800', color: colors.brassLight },
  iconButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  scroll: { flexGrow: 0, flexShrink: 1 },
  body: { paddingHorizontal: 16, paddingTop: 4, paddingBottom: 8 },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.stoneBorderLight,
  },
  label: { fontSize: 14, fontWeight: '700', color: colors.parchmentLight },
  detail: { marginTop: 2, fontSize: 13, lineHeight: 18, color: colors.parchmentMuted },
  formula: { flexShrink: 1, fontSize: 14, fontWeight: '700', color: colors.brassLight },
  secondaryButton: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 44,
    paddingHorizontal: 4,
    gap: 6,
  },
  link: { fontSize: 14, fontWeight: '700', color: colors.brassLight },
  editor: { gap: 8, paddingTop: 12 },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  formulaChip: { minHeight: 44, justifyContent: 'center', paddingHorizontal: 10, borderWidth: 1, borderRadius: 8, borderColor: colors.stoneBorderLight },
  input: {
    minHeight: 44,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.stoneBorderLight,
    backgroundColor: colors.stone,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    color: colors.parchmentLight,
  },
  editorActions: { flexDirection: 'row', justifyContent: 'flex-end', gap: 16 },
  error: { fontSize: 13, color: colors.visibilitySecret },
  result: {
    marginBottom: 8,
    borderWidth: 1,
    borderColor: colors.brassDark,
    borderRadius: 10,
    paddingHorizontal: 12,
    backgroundColor: colors.stone,
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 8,
    gap: 12,
  },
  total: { fontSize: 28, fontWeight: '900', color: colors.brassLight },
  resultLine: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.stoneBorder,
    paddingVertical: 8,
  },
  footer: {
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 14,
    gap: 4,
  },
  preview: { fontSize: 16, fontWeight: '800', color: colors.brassLight },
  rollButton: {
    marginTop: 6,
    minHeight: 46,
    paddingVertical: 8,
    paddingHorizontal: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: 8,
    backgroundColor: colors.brassBase,
  },
  disabled: { opacity: 0.5 },
  singleRollButton: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  rollText: { flexShrink: 1, fontSize: 15, fontWeight: '900', color: colors.void },
});

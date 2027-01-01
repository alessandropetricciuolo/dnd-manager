import React, { memo, useEffect, useMemo, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';
import {
  buildCharacterSpritePalette,
  buildRetroSpritePixels,
  resolveClassArchetype,
  resolveRaceTrait,
} from '../../lib/retro-sprite';
import { formatPoints, type LeaderboardEntry } from '../../lib/tavern-leaderboard';
import { getDragonBannerStars } from '../../lib/tavern-rewards';
import { colors } from '../../theme/colors';
import { RetroTamagotchiSprite } from './RetroTamagotchiSprite';

// ---------------------------------------------------------------------------
// Pixel scene (195 x 176): brick wall and hearth, fire, then mantel, floor and barrels.
// ---------------------------------------------------------------------------

const SCENE_W = 195;
const SCENE_H = 176;
const SCENE_BG = '#1A130E';
const BARREL_TOPS = [88, 108, 122];
const FLOOR = 160;

type Paint = (x: number, y: number, w: number, h: number, fill: string) => void;

/**
 * Rasterises the drawing once and returns one path per colour: later rects cover
 * earlier ones, as in the drawing, with a handful of native nodes instead of thousands.
 */
function toPaths(draw: (paint: Paint) => void) {
  const grid = new Array<string | undefined>(SCENE_W * SCENE_H);
  draw((x, y, w, h, fill) => {
    for (let row = Math.max(0, y); row < Math.min(SCENE_H, y + h); row += 1) {
      for (let col = Math.max(0, x); col < Math.min(SCENE_W, x + w); col += 1) {
        grid[row * SCENE_W + col] = fill;
      }
    }
  });
  const paths = new Map<string, string>();
  for (let y = 0; y < SCENE_H; y += 1) {
    for (let x = 0; x < SCENE_W;) {
      const fill = grid[y * SCENE_W + x];
      let end = x + 1;
      while (end < SCENE_W && grid[y * SCENE_W + end] === fill) end += 1;
      if (fill) paths.set(fill, `${paths.get(fill) ?? ''}M${x} ${y}h${end - x}v1h${x - end}z`);
      x = end;
    }
  }
  return Array.from(paths, ([fill, d]) => ({ fill, d }));
}

const DIGITS: Record<number, string[]> = {
  1: ['0110', '1110', '0110', '0110', '0110', '0110', '1111'],
  2: ['11110', '00011', '00011', '01110', '11000', '11000', '11111'],
  3: ['11110', '00011', '00011', '01110', '00011', '00011', '11110'],
};
const STAVES = ['#5A351E', '#7A4A2A', '#8E5932', '#9A6338', '#8A5530', '#734526', '#4E2D19'];

function paintBarrel(paint: Paint, x: number, top: number, w: number, bottom: number, n: number) {
  const h = bottom - top;
  const inset = (y: number) => {
    const t = Math.abs((y - h / 2) / (h / 2));
    return t > 0.9 ? 4 : t > 0.72 ? 3 : t > 0.5 ? 2 : t > 0.28 ? 1 : 0;
  };
  for (let y = 0; y < h; y += 1) {
    const i = inset(y);
    const ww = w - 2 * i;
    paint(x + i - 1, top + y, ww + 2, 1, '#120D0A');
    const sw = ww / 7;
    for (let k = 0; k < 7; k += 1) {
      const a = Math.round(k * sw);
      const b = Math.round((k + 1) * sw);
      paint(x + i + a, top + y, b - a, 1, STAVES[k]);
      if (k) paint(x + i + a, top + y, 1, 1, '#4A2B18');
    }
  }
  const hoop = (y: number) => {
    for (let d = 0; d < 4; d += 1) {
      const i = inset(y + d);
      const ww = w - 2 * i;
      paint(x + i, top + y + d, ww, 1, d === 0 ? '#F1D899' : d === 3 ? '#7E5F24' : '#C89D49');
      paint(x + i, top + y + d, 4, 1, '#7E5F24');
      paint(x + i + ww - 5, top + y + d, 5, 1, '#7E5F24');
    }
  };
  hoop(4);
  hoop(h - 8);
  // lid
  paint(x + 3, top - 3, w - 6, 1, '#120D0A');
  paint(x + 2, top - 2, w - 4, 3, '#B67A48');
  paint(x + 5, top - 2, w - 10, 1, '#D39A62');
  paint(x + 2, top + 1, w - 4, 1, '#3A2113');
  // number burned into the wood
  const digit = DIGITS[n];
  const ox = Math.round(x + (w - digit[0].length * 2) / 2);
  const oy = Math.round(top + h / 2 - 7);
  digit.forEach((row, j) => {
    for (let i = 0; i < row.length; i += 1) {
      if (row[i] !== '1') continue;
      paint(ox + i * 2, oy + j * 2 + 1, 2, 2, '#B67A48');
      paint(ox + i * 2, oy + j * 2, 2, 2, '#24130A');
    }
  });
}

const BACK_PATHS = toPaths((paint) => {
  paint(0, 0, SCENE_W, SCENE_H, SCENE_BG);
  for (let y = 0; y < 132; y += 11) {
    for (let x = (y / 11) % 2 ? -13 : 0; x < SCENE_W; x += 26) {
      paint(x + 1, y + 1, 24, 9, (x * 7 + y * 3) % 5 ? '#211812' : '#261C15');
    }
  }
  // hearth
  paint(50, 14, 95, 120, '#120D0A');
  paint(52, 16, 91, 6, '#4A3728');
  paint(52, 16, 91, 1, '#6B513C');
  for (let y = 22; y < 132; y += 10) {
    const odd = (y / 10) & 1;
    paint(52, y, 12, 9, odd ? '#3A2C22' : '#43342A');
    paint(131, y, 12, 9, odd ? '#43342A' : '#3A2C22');
  }
  paint(64, 24, 67, 110, '#0E0806');
  paint(68, 44, 59, 90, '#2A0F07');
  paint(74, 62, 47, 72, '#4B1A09');
});

const FRONT_PATHS = toPaths((paint) => {
  // mantel candles
  for (const x of [56, 136]) {
    paint(x, 6, 4, 8, '#E8DCC0');
    paint(x + 1, 2, 2, 4, '#FACC15');
    paint(x + 1, 1, 1, 1, '#FEF08A');
  }
  paint(0, 134, SCENE_W, 42, '#1E1712');
  paint(0, 134, SCENE_W, 2, '#3B2D22');
  for (const [x, y, w] of [[6, 148, 24], [150, 145, 30], [60, 166, 34], [120, 170, 26], [16, 168, 22]]) {
    paint(x, y, w, 1, '#2E231B');
  }
  paint(8, 158, 52, 5, '#100B08');
  paint(66, 158, 63, 6, '#100B08');
  paint(136, 158, 52, 5, '#100B08');
  paintBarrel(paint, 12, BARREL_TOPS[1], 44, FLOOR, 2);
  paintBarrel(paint, 70, BARREL_TOPS[0], 55, FLOOR + 1, 1);
  paintBarrel(paint, 140, BARREL_TOPS[2], 44, FLOOR, 3);
});

const StaticLayer = memo(({ paths }: { paths: { fill: string; d: string }[] }) => (
  <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}>
    {paths.map(({ fill, d }) => <Path key={fill} d={d} fill={fill} />)}
  </Svg>
));

const FIRE_FRAMES = [
  [50, 38, 24, 36, 52],
  [42, 46, 28, 44, 46],
  [54, 34, 22, 40, 42],
  [46, 42, 30, 34, 54],
];

const FireLayer = memo(({ step }: { step: number }) => (
  <Svg style={StyleSheet.absoluteFill} width="100%" height="100%" viewBox={`0 0 ${SCENE_W} ${SCENE_H}`}>
    {FIRE_FRAMES[step].map((h, i) => {
      const x = 69 + i * 12;
      return (
        <React.Fragment key={i}>
          <Rect x={x} y={108 - h} width={10} height={h} fill="#9A2F0A" />
          <Rect x={x + 2} y={114 - h} width={6} height={h - 6} fill="#EA580C" />
          <Rect x={x + 4} y={122 - h} width={2} height={h - 14} fill="#F5B431" />
        </React.Fragment>
      );
    })}
  </Svg>
));

// ---------------------------------------------------------------------------
// Heroes on the barrels
// ---------------------------------------------------------------------------

/** Slot geometry on a 390-wide scene; `y` is the barrel lid. */
const SLOTS = [
  { x: 195, y: BARREL_TOPS[0] * 2, size: 128 },
  { x: 68, y: BARREL_TOPS[1] * 2, size: 104 },
  { x: 324, y: BARREL_TOPS[2] * 2, size: 104 },
];
const BASE_SIZE = SLOTS[0].size;

/** Where the feet end inside the 48px sprite, ignoring the ground shadow. */
const FOOT = Math.max(
  ...buildRetroSpritePixels({
    palette: buildCharacterSpritePalette({ characterName: 'x', characterClass: 'Guerriero', raceSlug: 'umano' }),
    archetype: resolveClassArchetype('Guerriero'),
    race: resolveRaceTrait('umano'),
    pose: 'idle_a',
    frame: 0,
  })
    .filter((r) => r.w < 30 && !r.fill.startsWith('rgba'))
    .map((r) => r.y + r.h)
) / 48;

type SpriteProps = { entry: LeaderboardEntry; size: number; frame: number };

const HeroSprite = memo(
  ({ entry, size, frame }: SpriteProps) => {
    const { characterName, avatar } = entry;
    const characterClass = avatar?.characterClass;
    const raceSlug = avatar?.raceSlug;
    const imageUrl = avatar?.imageUrl ?? null;
    const appearanceKey = JSON.stringify(avatar?.appearance ?? null);
    const appearance = useMemo(() => avatar?.appearance ?? null, [appearanceKey]);
    const palette = useMemo(
      () => buildCharacterSpritePalette({ characterName, imageUrl, characterClass, raceSlug, appearance }),
      [characterName, imageUrl, characterClass, raceSlug, appearance]
    );
    return (
      <RetroTamagotchiSprite
        palette={palette}
        archetype={resolveClassArchetype(characterClass)}
        race={resolveRaceTrait(raceSlug)}
        pose={frame % 2 ? 'idle_b' : 'idle_a'}
        facing="right"
        size={size}
        appearance={appearance}
        frame={frame}
      />
    );
  },
  (prev, next) =>
    prev.size === next.size &&
    prev.frame === next.frame &&
    prev.entry.characterName === next.entry.characterName &&
    JSON.stringify(prev.entry.avatar) === JSON.stringify(next.entry.avatar)
);

type HeroProps = { entry: LeaderboardEntry; slot: number; unit: number; frame: number; still: boolean };

function Hero({ entry, slot, unit, frame, still }: HeroProps) {
  const { x, y, size } = SLOTS[slot];
  const base = BASE_SIZE * unit;
  const left = x * unit - base / 2;
  const top = (y - size * FOOT + 2 + size / 2) * unit - base / 2;
  const scale = size / BASE_SIZE;
  const [motion] = useState(() => ({
    position: new Animated.ValueXY({ x: left, y: top }),
    scale: new Animated.Value(scale),
    opacity: new Animated.Value(still ? 1 : 0),
    unit,
  }));

  useEffect(() => {
    // A resized scene repositions at once: only a change of place is animated.
    if (still || motion.unit !== unit) {
      motion.unit = unit;
      motion.position.setValue({ x: left, y: top });
      motion.scale.setValue(scale);
      motion.opacity.setValue(1);
      return;
    }
    const move = { duration: 700, easing: Easing.bezier(0.3, 1.25, 0.5, 1), useNativeDriver: true };
    const animation = Animated.parallel([
      Animated.timing(motion.position, { toValue: { x: left, y: top }, ...move }),
      Animated.timing(motion.scale, { toValue: scale, ...move }),
      Animated.timing(motion.opacity, { toValue: 1, duration: 350, useNativeDriver: true }),
    ]);
    animation.start();
    return () => animation.stop();
  }, [left, top, scale, unit, still, motion]);

  return (
    <Animated.View
      style={[
        styles.hero,
        {
          width: base,
          height: base,
          zIndex: 3 - slot,
          opacity: motion.opacity,
          transform: [...motion.position.getTranslateTransform(), { scale: motion.scale }],
        },
      ]}
    >
      <HeroSprite entry={entry} size={base} frame={frame} />
    </Animated.View>
  );
}

/** `true` until the system answers, so nothing moves before we know it may. */
function useReduceMotion() {
  const [reduce, setReduce] = useState(true);
  useEffect(() => {
    let mounted = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((value) => { if (mounted) setReduce(value); });
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduce);
    return () => { mounted = false; subscription.remove(); };
  }, []);
  return reduce;
}

function Scene({ entries, width }: { entries: LeaderboardEntry[]; width: number }) {
  const still = useReduceMotion();
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (still) return;
    const timer = setInterval(() => setTick((value) => (value + 1) % 8), 380);
    return () => clearInterval(timer);
  }, [still]);
  const frame = still ? 0 : tick;
  const unit = width / 390;
  // Stable child order: the stacking comes from zIndex, so a hero is never remounted.
  const heroes = entries
    .slice(0, 3)
    .map((entry, slot) => ({ entry, slot }))
    .sort((a, b) => a.entry.characterId.localeCompare(b.entry.characterId));

  return (
    <View style={{ width, height: (width * SCENE_H) / SCENE_W, overflow: 'hidden' }}>
      <StaticLayer paths={BACK_PATHS} />
      <FireLayer step={frame % 4} />
      <StaticLayer paths={FRONT_PATHS} />
      {heroes.map(({ entry, slot }) => (
        <Hero key={entry.characterId} entry={entry} slot={slot} unit={unit} frame={frame} still={still} />
      ))}
    </View>
  );
}

// ---------------------------------------------------------------------------
// Podium
// ---------------------------------------------------------------------------

function Plate({ entry, first, mine }: { entry?: LeaderboardEntry; first: boolean; mine: boolean }) {
  if (!entry) {
    return (
      <View style={styles.plate} accessible accessibilityLabel="Posto libero">
        <View style={styles.nameBox}><Text style={styles.emptyName}>Posto libero</Text></View>
      </View>
    );
  }
  const stars = getDragonBannerStars(entry.score);
  const points = formatPoints(entry.score);
  const starsLabel = !stars ? '' : stars === 1 ? ', Una stella sullo stendardo' : `, ${stars} stelle sullo stendardo`;
  return (
    <View
      style={styles.plate}
      accessible
      accessibilityLabel={`Posizione ${entry.rank}, ${entry.characterName}, ${points} punti${starsLabel}`}
    >
      <View style={styles.nameBox}>
        <Text style={[styles.name, first && styles.firstName, mine && styles.myName]} numberOfLines={2}>
          {entry.characterName}
        </Text>
      </View>
      <Text style={[styles.points, first && styles.firstPoints]}>{points}</Text>
      {!!stars && <Text style={styles.stars}>★ {formatPoints(stars)}</Text>}
    </View>
  );
}

export function TavernPodium({ entries, myCharacterId }: { entries: LeaderboardEntry[]; myCharacterId: string | null }) {
  const window = useWindowDimensions();
  const [available, setAvailable] = useState(window.width);
  // On short screens the scene shrinks so the list keeps its room.
  const width = Math.min(available, (window.height * 0.42 * SCENE_W) / SCENE_H);

  return (
    <View onLayout={(event) => setAvailable(event.nativeEvent.layout.width)}>
      <View style={styles.sceneRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Scene entries={entries} width={width} />
      </View>
      <View style={styles.plates}>
        {[1, 0, 2].map((slot) => {
          const entry = entries[slot];
          return (
            <Plate
              key={slot}
              entry={entry}
              first={slot === 0}
              mine={!!entry && entry.characterId === myCharacterId}
            />
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  sceneRow: { alignItems: 'center', backgroundColor: SCENE_BG },
  hero: { position: 'absolute', left: 0, top: 0 },
  plates: {
    flexDirection: 'row',
    backgroundColor: '#1E1712',
    paddingTop: 2,
    paddingHorizontal: 6,
    paddingBottom: 14,
    borderBottomWidth: 1,
    borderBottomColor: colors.stoneBorder,
  },
  plate: { flex: 1, alignItems: 'center', paddingHorizontal: 5 },
  nameBox: { minHeight: 34, justifyContent: 'center' },
  name: { color: colors.parchmentLight, fontSize: 14, lineHeight: 17, fontWeight: '600', textAlign: 'center' },
  firstName: { fontSize: 16, lineHeight: 19, fontWeight: '700' },
  myName: { color: colors.brassLight },
  emptyName: { color: '#A89D8A', fontSize: 14, textAlign: 'center' },
  points: { color: colors.parchmentMuted, fontSize: 14, fontVariant: ['tabular-nums'] },
  firstPoints: { color: colors.brassLight, fontSize: 18, fontWeight: '700' },
  stars: { color: colors.brassLight, fontSize: 12 },
});

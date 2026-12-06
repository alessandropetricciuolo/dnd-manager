import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../../theme/colors';
import { useTutorial } from '../../contexts/TutorialContext';
import {
  buildSpotlightSvgPath,
  computeTooltipPlacement,
} from '../../lib/tutorial-tours';

const HORIZONTAL_MARGIN = 14;
const SCRIM_FILL = 'rgba(11, 9, 8, 0.78)';

export const TutorialOverlay: React.FC = () => {
  const {
    steps,
    stepIndex,
    currentStep,
    measuredHole,
    isOverlayVisible,
    nextStep,
    prevStep,
    skipTour,
  } = useTutorial();

  const { width: viewportWidth, height: viewportHeight } = useWindowDimensions();
  const insets = useSafeAreaInsets();

  const [cardHeight, setCardHeight] = useState<number>(186);
  const [reduceMotion, setReduceMotion] = useState<boolean>(false);

  const fadeAnim = useRef(new Animated.Value(0)).current;
  const pulseAnim = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(Boolean(enabled));
      })
      .catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      setReduceMotion(Boolean(enabled));
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  useEffect(() => {
    if (!isOverlayVisible) {
      fadeAnim.setValue(0);
      return;
    }
    if (reduceMotion) {
      fadeAnim.setValue(1);
      return;
    }
    Animated.timing(fadeAnim, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();
  }, [isOverlayVisible, reduceMotion, fadeAnim]);

  useEffect(() => {
    if (!isOverlayVisible || !measuredHole || reduceMotion) {
      pulseAnim.setValue(1);
      return;
    }
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.62,
          duration: 950,
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 1,
          duration: 950,
          useNativeDriver: true,
        }),
      ])
    );
    loop.start();
    return () => {
      loop.stop();
    };
  }, [isOverlayVisible, measuredHole, reduceMotion, pulseAnim]);

  const svgPath = useMemo(
    () => buildSpotlightSvgPath(viewportWidth, viewportHeight, measuredHole),
    [viewportWidth, viewportHeight, measuredHole]
  );

  const placement = useMemo(
    () =>
      computeTooltipPlacement({
        viewportWidth,
        viewportHeight,
        safeTop: insets.top,
        safeBottom: insets.bottom,
        hole: measuredHole,
        cardHeight,
        horizontalMargin: HORIZONTAL_MARGIN,
        gap: 14,
        preferredPlacement: currentStep?.preferredPlacement ?? 'auto',
      }),
    [
      viewportWidth,
      viewportHeight,
      insets.top,
      insets.bottom,
      measuredHole,
      cardHeight,
      currentStep?.preferredPlacement,
    ]
  );

  if (!isOverlayVisible || !currentStep) {
    return null;
  }

  const totalSteps = steps.length;
  const isFirst = stepIndex === 0;
  const isLast = stepIndex >= totalSteps - 1;
  const nextLabel = currentStep.nextLabel || (isLast ? 'Ho capito!' : 'Avanti');

  return (
    <Animated.View
      style={[StyleSheet.absoluteFill, styles.root, { opacity: fadeAnim }]}
      accessibilityViewIsModal={true}
      pointerEvents="auto"
    >
      {/* Absorb taps outside tooltip card so accidental table/dice/booking actions cannot fire */}
      <Pressable
        style={StyleSheet.absoluteFill}
        onPress={() => undefined}
        accessible={false}
      />

      {/* Translucent SVG scrim with real rounded-rect evenodd cutout */}
      <Svg
        width={viewportWidth}
        height={viewportHeight}
        style={StyleSheet.absoluteFill}
        pointerEvents="none"
      >
        <Path d={svgPath} fill={SCRIM_FILL} fillRule="evenodd" />
      </Svg>

      {/* Highlighted brass ring around active target */}
      {measuredHole && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.highlightRing,
            {
              left: measuredHole.x,
              top: measuredHole.y,
              width: measuredHole.width,
              height: measuredHole.height,
              borderRadius: measuredHole.radius,
              opacity: pulseAnim,
            },
          ]}
        />
      )}

      {/* Adaptive Coach-Mark Tooltip Card */}
      <View
        style={[
          styles.tooltipCard,
          {
            top: placement.top,
            left: HORIZONTAL_MARGIN,
            right: HORIZONTAL_MARGIN,
          },
        ]}
        onLayout={(e) => {
          const h = Math.round(e.nativeEvent.layout.height);
          if (h > 0 && Math.abs(h - cardHeight) > 2) {
            setCardHeight(h);
          }
        }}
      >
        {/* Directional Arrow */}
        {placement.arrowLeft !== null && placement.placement !== 'center' && (
          <View
            pointerEvents="none"
            style={[
              styles.arrow,
              { left: placement.arrowLeft },
              placement.placement === 'top' ? styles.arrowBottom : styles.arrowTop,
            ]}
          />
        )}

        {/* Header Row: Badge + Step Counter + Skip */}
        <View style={styles.headerRow}>
          <View style={styles.badgeGroup}>
            <View style={styles.badge}>
              <Text style={styles.badgeText}>{currentStep.badge}</Text>
            </View>
            <Text style={styles.counterText}>
              {stepIndex + 1} / {totalSteps}
            </Text>
          </View>

          <TouchableOpacity
            onPress={skipTour}
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            accessibilityRole="button"
            accessibilityLabel="Salta il tutorial"
          >
            <Text style={styles.skipText}>Salta</Text>
          </TouchableOpacity>
        </View>

        {/* Title & Body */}
        <Text style={styles.title}>{currentStep.title}</Text>
        <Text style={styles.body}>{currentStep.body}</Text>

        {/* Footer: Progress Dots + Previous/Next Controls */}
        <View style={styles.footerRow}>
          <View style={styles.dotsRow}>
            {steps.map((s, idx) => {
              const isCurrent = idx === stepIndex;
              const isDone = idx < stepIndex;
              return (
                <View
                  key={s.id}
                  style={[
                    styles.dot,
                    isCurrent && styles.dotActive,
                    isDone && styles.dotDone,
                  ]}
                />
              );
            })}
          </View>

          <View style={styles.actionsRow}>
            {!isFirst && (
              <TouchableOpacity
                style={styles.prevBtn}
                onPress={prevStep}
                activeOpacity={0.8}
                accessibilityRole="button"
                accessibilityLabel="Passaggio precedente"
              >
                <Text style={styles.prevBtnText}>Indietro</Text>
              </TouchableOpacity>
            )}

            <TouchableOpacity
              style={styles.nextBtn}
              onPress={nextStep}
              activeOpacity={0.85}
              accessibilityRole="button"
              accessibilityLabel={nextLabel}
            >
              <Text style={styles.nextBtnText}>{nextLabel}</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  root: {
    zIndex: 999,
    elevation: 999,
  },
  highlightRing: {
    position: 'absolute',
    borderWidth: 2,
    borderColor: colors.brassLight,
    shadowColor: colors.brassBase,
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0.75,
    shadowRadius: 12,
  },
  tooltipCard: {
    position: 'absolute',
    backgroundColor: colors.stoneSurface,
    borderRadius: 16,
    borderWidth: 1.5,
    borderColor: colors.brassBase,
    paddingHorizontal: 16,
    paddingVertical: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.65,
    shadowRadius: 18,
    elevation: 16,
  },
  arrow: {
    position: 'absolute',
    width: 14,
    height: 14,
    backgroundColor: colors.stoneSurface,
    transform: [{ rotate: '45deg' }],
  },
  arrowTop: {
    top: -8,
    borderTopWidth: 1.5,
    borderLeftWidth: 1.5,
    borderColor: colors.brassBase,
  },
  arrowBottom: {
    bottom: -8,
    borderBottomWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: colors.brassBase,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  badgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    backgroundColor: 'rgba(200, 157, 73, 0.16)',
    borderColor: colors.brassDark,
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  badgeText: {
    color: colors.brassLight,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  counterText: {
    color: colors.parchmentDim,
    fontSize: 12,
    fontWeight: '700',
  },
  skipText: {
    color: colors.parchmentMuted,
    fontSize: 12,
    fontWeight: '700',
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  title: {
    color: colors.parchmentLight,
    fontSize: 16,
    fontWeight: '800',
    lineHeight: 22,
  },
  body: {
    color: colors.parchmentMuted,
    fontSize: 13,
    lineHeight: 19,
    marginTop: 5,
  },
  footerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: colors.stoneBorder,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.stoneBorder,
  },
  dotDone: {
    backgroundColor: colors.brassDark,
  },
  dotActive: {
    width: 16,
    backgroundColor: colors.brassBase,
  },
  actionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  prevBtn: {
    backgroundColor: colors.stoneHighlight,
    borderWidth: 1,
    borderColor: colors.stoneBorder,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  prevBtnText: {
    color: colors.parchmentMuted,
    fontSize: 12,
    fontWeight: '700',
  },
  nextBtn: {
    backgroundColor: colors.brassBase,
    borderRadius: 9,
    paddingHorizontal: 14,
    paddingVertical: 8,
    minHeight: 36,
    justifyContent: 'center',
  },
  nextBtnText: {
    color: colors.void,
    fontSize: 12,
    fontWeight: '900',
  },
});

export default TutorialOverlay;

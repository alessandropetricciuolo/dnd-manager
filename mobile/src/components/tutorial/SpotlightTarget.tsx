import React, { ComponentRef, useEffect, useRef } from 'react';
import { StyleProp, View, ViewStyle } from 'react-native';
import { ScrollableViewRef, useTutorial } from '../../contexts/TutorialContext';

interface SpotlightTargetProps {
  id: string;
  scrollRef?: React.RefObject<ScrollableViewRef | null>;
  scrollYRef?: React.MutableRefObject<number>;
  style?: StyleProp<ViewStyle>;
  children: React.ReactNode;
}

export const SpotlightTarget: React.FC<SpotlightTargetProps> = ({
  id,
  scrollRef,
  scrollYRef,
  style,
  children,
}) => {
  const viewRef = useRef<ComponentRef<typeof View> | null>(null);
  const { registerTarget, unregisterTarget } = useTutorial();

  useEffect(() => {
    registerTarget(id, {
      ref: viewRef,
      scrollRef,
      scrollYRef,
    });
    return () => {
      unregisterTarget(id);
    };
  }, [id, scrollRef, scrollYRef, registerTarget, unregisterTarget]);

  return (
    <View ref={viewRef} collapsable={false} style={style}>
      {children}
    </View>
  );
};

export default SpotlightTarget;

import { useRef } from 'react';
import { Animated, Easing, useAnimatedValue } from 'react-native';

const fadeInDuration = 75;
const spreadDuration = 225;
const fadeOutDuration = 150;
const boundedExtraRadius = 10;

const clamp = (value: number, max: number) => Math.min(Math.max(value, 0), max);

/** Material's ripple for a shape smaller than its touch target. `android_ripple` always fills the whole target. */
export function useRipple({ width, height }: { width: number; height: number }) {
  const startRadius = Math.max(width, height) * 0.3;
  const endRadius = Math.hypot(width, height) / 2 + boundedExtraRadius;
  const originX = useAnimatedValue(0);
  const originY = useAnimatedValue(0);
  const opacity = useAnimatedValue(0);
  const radiusProgress = useAnimatedValue(0);
  const centerProgress = useAnimatedValue(0);
  const startedAt = useRef(0);
  const fadeOut = useRef<Animated.CompositeAnimation>(undefined);

  const start = (x: number, y: number) => {
    fadeOut.current?.stop();
    startedAt.current = Date.now();
    originX.setValue(clamp(x, width) - width / 2);
    originY.setValue(clamp(y, height) - height / 2);
    opacity.setValue(0);
    radiusProgress.setValue(0);
    centerProgress.setValue(0);
    const spread = { toValue: 1, duration: spreadDuration, useNativeDriver: true };
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: fadeInDuration, easing: Easing.linear, useNativeDriver: true }),
      Animated.timing(radiusProgress, { ...spread, easing: Easing.bezier(0.4, 0, 0.2, 1) }),
      Animated.timing(centerProgress, { ...spread, easing: Easing.linear }),
    ]).start();
  };

  const end = () => {
    const remainingSpread = Math.max(spreadDuration - (Date.now() - startedAt.current), 0);
    fadeOut.current = Animated.sequence([
      Animated.delay(remainingSpread),
      Animated.timing(opacity, {
        toValue: 0,
        duration: fadeOutDuration,
        easing: Easing.linear,
        useNativeDriver: true,
      }),
    ]);
    fadeOut.current.start();
  };

  const remainingDistance = Animated.subtract(1, centerProgress);
  const style = {
    position: 'absolute' as const,
    width: endRadius * 2,
    height: endRadius * 2,
    borderRadius: endRadius,
    left: width / 2 - endRadius,
    top: height / 2 - endRadius,
    opacity,
    transform: [
      { translateX: Animated.multiply(originX, remainingDistance) },
      { translateY: Animated.multiply(originY, remainingDistance) },
      { scale: radiusProgress.interpolate({ inputRange: [0, 1], outputRange: [startRadius / endRadius, 1] }) },
    ],
  };

  return { start, end, style };
}

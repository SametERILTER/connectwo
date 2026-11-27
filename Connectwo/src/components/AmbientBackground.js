import React, { useEffect } from 'react';
import { StyleSheet, View, Dimensions, Platform } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withRepeat,
  withTiming,
  withSequence,
  Easing,
} from 'react-native-reanimated';

const AnimatedLinearGradient = Animated.createAnimatedComponent(LinearGradient);

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

// 12 adet sabit performanslı piksel parçacık verisi
const PARTICLES = [
  { id: 1, type: '✦', x: SCREEN_WIDTH * 0.12, y: SCREEN_HEIGHT * 0.15, size: 16, color: '#FACC15', duration: 4200, moveX: 18, moveY: -28 },
  { id: 2, type: '◆', x: SCREEN_WIDTH * 0.82, y: SCREEN_HEIGHT * 0.22, size: 14, color: '#10B981', duration: 5100, moveX: -22, moveY: 24 },
  { id: 3, type: '■', x: SCREEN_WIDTH * 0.25, y: SCREEN_HEIGHT * 0.78, size: 10, color: '#FACC15', duration: 3800, moveX: 20, moveY: -18 },
  { id: 4, type: '♥', x: SCREEN_WIDTH * 0.78, y: SCREEN_HEIGHT * 0.72, size: 16, color: '#EF4444', duration: 4800, moveX: -16, moveY: -30 },
  { id: 5, type: '✚', x: SCREEN_WIDTH * 0.55, y: SCREEN_HEIGHT * 0.10, size: 12, color: '#3B82F6', duration: 5500, moveX: 25, moveY: 20 },
  { id: 6, type: '✦', x: SCREEN_WIDTH * 0.88, y: SCREEN_HEIGHT * 0.45, size: 18, color: '#FACC15', duration: 4600, moveX: -20, moveY: -25 },
  { id: 7, type: '●', x: SCREEN_WIDTH * 0.10, y: SCREEN_HEIGHT * 0.48, size: 8,  color: '#10B981', duration: 3900, moveX: 14, moveY: 18 },
  { id: 8, type: '◆', x: SCREEN_WIDTH * 0.35, y: SCREEN_HEIGHT * 0.32, size: 12, color: '#A855F7', duration: 5200, moveX: -18, moveY: 22 },
  { id: 9, type: '●', x: SCREEN_WIDTH * 0.65, y: SCREEN_HEIGHT * 0.85, size: 9,  color: '#FACC15', duration: 4400, moveX: 15, moveY: -20 },
  { id: 10, type: '✚', x: SCREEN_WIDTH * 0.15, y: SCREEN_HEIGHT * 0.88, size: 14, color: '#EF4444', duration: 4900, moveX: -12, moveY: -22 },
  { id: 11, type: '✦', x: SCREEN_WIDTH * 0.45, y: SCREEN_HEIGHT * 0.60, size: 14, color: '#10B981', duration: 4100, moveX: 22, moveY: -15 },
  { id: 12, type: '■', x: SCREEN_WIDTH * 0.70, y: SCREEN_HEIGHT * 0.28, size: 10, color: '#3B82F6', duration: 5300, moveX: -24, moveY: 18 },
];

const FloatingItem = ({ item }) => {
  const translateX = useSharedValue(0);
  const translateY = useSharedValue(0);
  const opacity = useSharedValue(0.25);
  const rotate = useSharedValue(0);

  useEffect(() => {
    // UI Thread üzerinde 60 FPS sonsuz yumuşak hareket
    translateX.value = withRepeat(
      withSequence(
        withTiming(item.moveX, { duration: item.duration, easing: Easing.inOut(Easing.quad) }),
        withTiming(-item.moveX, { duration: item.duration, easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      true
    );

    translateY.value = withRepeat(
      withSequence(
        withTiming(item.moveY, { duration: item.duration * 1.1, easing: Easing.inOut(Easing.quad) }),
        withTiming(-item.moveY, { duration: item.duration * 1.1, easing: Easing.inOut(Easing.quad) })
      ),
      -1,
      true
    );

    opacity.value = withRepeat(
      withSequence(
        withTiming(0.65, { duration: item.duration * 0.8 }),
        withTiming(0.2, { duration: item.duration * 0.8 })
      ),
      -1,
      true
    );

    rotate.value = withRepeat(
      withTiming(360, { duration: item.duration * 3, easing: Easing.linear }),
      -1,
      false
    );
  }, []);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: translateX.value },
      { translateY: translateY.value },
      { rotate: `${rotate.value}deg` }
    ],
    opacity: opacity.value,
  }));

  return (
    <Animated.View
      style={[
        styles.particle,
        { left: item.x, top: item.y },
        animatedStyle,
      ]}
      pointerEvents="none"
    >
      <Animated.Text style={{ fontSize: item.size, color: item.color, opacity: 0.8 }}>
        {item.type}
      </Animated.Text>
    </Animated.View>
  );
};

export default function AmbientBackground() {
  const glow1 = useSharedValue(0);
  const glow2 = useSharedValue(0);

  useEffect(() => {
    glow1.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 4000 }),
        withTiming(0, { duration: 4000 })
      ),
      -1,
      true
    );

    glow2.value = withRepeat(
      withSequence(
        withTiming(1, { duration: 5000 }),
        withTiming(0, { duration: 5000 })
      ),
      -1,
      true
    );
  }, []);

  const glow1Style = useAnimatedStyle(() => ({
    opacity: 0.5 + glow1.value * 0.4,
    transform: [{ scale: 1 + glow1.value * 0.15 }],
  }));

  const glow2Style = useAnimatedStyle(() => ({
    opacity: 0.5 + glow2.value * 0.4,
    transform: [{ scale: 1 + glow2.value * 0.2 }],
  }));

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      {/* Sol Üst Yumuşak Gradient Işık Halesi */}
      <AnimatedLinearGradient
        colors={['rgba(250, 204, 21, 0.22)', 'rgba(250, 204, 21, 0.05)', 'transparent']}
        style={[styles.glowOrb, styles.glowOrbTopLeft, glow1Style]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      />
      {/* Sağ Alt Yumuşak Gradient Işık Halesi */}
      <AnimatedLinearGradient
        colors={['rgba(16, 185, 129, 0.22)', 'rgba(16, 185, 129, 0.05)', 'transparent']}
        style={[styles.glowOrb, styles.glowOrbBottomRight, glow2Style]}
        start={{ x: 1, y: 1 }}
        end={{ x: 0, y: 0 }}
      />

      {/* Süzülen Piksel Parçacıklar */}
      {PARTICLES.map((particle) => (
        <FloatingItem key={particle.id} item={particle} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  particle: {
    position: 'absolute',
    justifyContent: 'center',
    alignItems: 'center',
  },
  glowOrb: {
    position: 'absolute',
  },
  glowOrbTopLeft: {
    top: -70,
    left: -70,
    width: 320,
    height: 320,
    borderRadius: 160,
  },
  glowOrbBottomRight: {
    bottom: -80,
    right: -80,
    width: 350,
    height: 350,
    borderRadius: 175,
  },
});

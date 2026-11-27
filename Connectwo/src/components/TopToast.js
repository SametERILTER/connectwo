import React, { useEffect } from 'react';
import { StyleSheet, Text, View, Platform, StatusBar } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS
} from 'react-native-reanimated';
import BrutalCard from './BrutalCard';

export default function TopToast({ message, visible, onDismiss, icon }) {
  const translateY = useSharedValue(-120);
  const opacity = useSharedValue(0);

  useEffect(() => {
    if (visible && message) {
      translateY.value = withTiming(0, { duration: 300 });
      opacity.value = withTiming(1, { duration: 300 });

      const timer = setTimeout(() => {
        translateY.value = withTiming(-120, { duration: 300 });
        opacity.value = withTiming(0, { duration: 300 }, (finished) => {
          if (finished && onDismiss) {
            runOnJS(onDismiss)();
          }
        });
      }, 3000);

      return () => clearTimeout(timer);
    } else {
      translateY.value = withTiming(-120, { duration: 250 });
      opacity.value = withTiming(0, { duration: 250 });
    }
  }, [visible, message]);

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
    opacity: opacity.value,
  }));

  if (!visible && !message) return null;

  return (
    <View style={styles.container} pointerEvents="none">
      <Animated.View style={[styles.animatedWrap, animatedStyle]}>
        <BrutalCard
          backgroundColor="#18181B"
          borderColor="#10B981"
          shadowColor="#065F46"
          borderRadius={12}
          offset={4}
          style={styles.card}
          contentStyle={styles.toastBox}
        >
          {icon ? (
            <Ionicons name={icon} size={18} color="#10B981" style={styles.icon} />
          ) : (
            <View style={styles.badgeDot} />
          )}
          <Text style={styles.toastText} numberOfLines={2}>
            {message}
          </Text>
        </BrutalCard>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'absolute',
    top: Platform.OS === 'android' ? (StatusBar.currentHeight || 24) + 8 : 44,
    left: 16,
    right: 16,
    zIndex: 9999,
    elevation: 9999,
    alignItems: 'center',
  },
  animatedWrap: {
    width: '100%',
    maxWidth: 420,
  },
  card: {
    width: '100%',
  },
  toastBox: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  badgeDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#10B981',
    marginRight: 10,
  },
  icon: {
    marginRight: 10,
  },
  toastText: {
    fontFamily: 'BitcountSingle_600SemiBold',
    color: '#FFFFFF',
    fontSize: 15,
    flex: 1,
  },
});

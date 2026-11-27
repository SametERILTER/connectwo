import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';

/**
 * Dark Neo-Brutalism tactile button with hard offset shadow and Reanimated press-in effect.
 */
export default function BrutalButton({
  children,
  onPress,
  style,
  contentStyle,
  shadowColor = '#3F3F46',
  borderColor = '#000000',
  backgroundColor = '#FACC15',
  borderWidth = 2.5,
  borderRadius = 12,
  offset = 4,
  disabled = false,
}) {
  const pressed = useSharedValue(0);

  const animatedStyle = useAnimatedStyle(() => {
    const shift = pressed.value * offset;
    return {
      transform: [{ translateX: shift }, { translateY: shift }],
    };
  });

  const handlePressIn = () => {
    if (disabled) return;
    pressed.value = withTiming(1, { duration: 70 });
  };

  const handlePressOut = () => {
    pressed.value = withTiming(0, { duration: 90 });
  };

  return (
    <Pressable
      onPress={disabled ? undefined : onPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      disabled={disabled}
      style={[
        styles.wrapper,
        { paddingRight: offset, paddingBottom: offset },
        disabled && styles.disabledWrapper,
        style,
      ]}
    >
      <View
        pointerEvents="none"
        style={[
          styles.shadowLayer,
          {
            top: offset,
            left: offset,
            backgroundColor: disabled ? '#27272A' : shadowColor,
            borderRadius,
          },
        ]}
      />
      <Animated.View
        style={[
          styles.surface,
          {
            backgroundColor: disabled ? '#3F3F46' : backgroundColor,
            borderColor: disabled ? '#52525B' : borderColor,
            borderWidth,
            borderRadius,
          },
          contentStyle,
          animatedStyle,
        ]}
      >
        {children}
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    position: 'relative',
  },
  disabledWrapper: {
    opacity: 0.7,
  },
  shadowLayer: {
    position: 'absolute',
    right: 0,
    bottom: 0,
  },
  surface: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});

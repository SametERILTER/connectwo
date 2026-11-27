import React from 'react';
import { View, StyleSheet } from 'react-native';

/**
 * Dark Neo-Brutalism static card: thick border + hard offset shadow.
 * `style` applies to the outer wrapper (layout), `contentStyle` to the surface.
 */
export default function BrutalCard({
  children,
  style,
  contentStyle,
  backgroundColor = '#18181B',
  borderColor = '#52525B',
  shadowColor = '#3F3F46',
  borderWidth = 2.5,
  borderRadius = 12,
  offset = 4,
}) {
  return (
    <View style={[{ paddingRight: offset, paddingBottom: offset }, style]}>
      <View
        pointerEvents="none"
        style={[
          styles.shadow,
          { top: offset, left: offset, backgroundColor: shadowColor, borderRadius },
        ]}
      />
      <View
        style={[
          { backgroundColor, borderColor, borderWidth, borderRadius },
          contentStyle,
        ]}
      >
        {children}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  shadow: {
    position: 'absolute',
    right: 0,
    bottom: 0,
  },
});

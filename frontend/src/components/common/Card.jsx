import React from 'react';
import { View, TouchableOpacity, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';
import { radius, shadows } from '../../theme/spacing';

export const Card = ({
  children,
  onPress,
  style = {},
  elevated = false,
  bordered = false,
  noPadding = false,
}) => {
  const { theme } = useTheme();

  const containerStyle = [
    styles.card,
    elevated ? shadows.elevated : shadows.card,
    {
      backgroundColor: elevated ? theme.surfaceElevated : theme.card,
      borderColor: bordered ? theme.cardBorder : 'transparent',
      borderWidth: bordered ? 1 : 0,
      padding: noPadding ? 0 : 18,
    },
    style,
  ];

  if (onPress) {
    return (
      <TouchableOpacity
        onPress={onPress}
        activeOpacity={0.82}
        style={containerStyle}
      >
        {children}
      </TouchableOpacity>
    );
  }

  return <View style={containerStyle}>{children}</View>;
};

const styles = StyleSheet.create({
  card: {
    borderRadius: radius.xl,
    overflow: 'hidden',
  },
});

export default Card;

import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../../context/ThemeContext';

export const Badge = ({
  label,
  variant = 'default', // 'default' | 'success' | 'warning' | 'danger' | 'primary'
  size = 'md', // 'sm' | 'md'
  icon = null,
}) => {
  const { theme } = useTheme();

  const getColors = () => {
    switch (variant) {
      case 'success':
        return { bg: theme.successBg, text: theme.success };
      case 'warning':
        return { bg: theme.warningBg, text: theme.warning };
      case 'danger':
        return { bg: theme.dangerBg, text: theme.danger };
      case 'primary':
        return { bg: theme.badgeBg, text: theme.badgeText };
      default:
        return { bg: theme.surfaceSubtle, text: theme.textSecondary };
    }
  };

  const colors = getColors();
  const isSmall = size === 'sm';

  return (
    <View
      style={[
        styles.badge,
        {
          backgroundColor: colors.bg,
          paddingHorizontal: isSmall ? 6 : 10,
          paddingVertical: isSmall ? 2 : 4,
        },
      ]}
    >
      {icon && <View style={styles.iconMargin}>{icon}</View>}
      <Text
        style={[
          styles.text,
          {
            color: colors.text,
            fontSize: isSmall ? 10 : 12,
          },
        ]}
      >
        {label}
      </Text>
    </View>
  );
};

const styles = StyleSheet.create({
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    alignSelf: 'flex-start',
  },
  iconMargin: {
    marginRight: 4,
  },
  text: {
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});

export default Badge;


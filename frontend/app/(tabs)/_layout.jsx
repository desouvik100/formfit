import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import * as Haptics from 'expo-haptics';
import { useTheme } from '../../src/context/ThemeContext';
import { useLanguage } from '../../src/context/Language';

const tabs = [
  ['index', 'home', 'home'],
  ['photo', 'photo', 'image'],
  ['pdf', 'pdf', 'documents'],
  ['files', 'files', 'folder'],
  ['settings', 'settings', 'settings'],
];

const triggerTabHaptic = () => {
  try {
    Haptics.selectionAsync()?.catch?.(() => {});
  } catch {}
};

export default function HubLayout() {
  const { theme } = useTheme();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const bottomPad = Math.max(insets.bottom, 6);

  return (
    <Tabs
      initialRouteName="index"
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarStyle: {
          backgroundColor: theme.tabBar || theme.surface,
          borderTopColor: theme.tabBarBorder || theme.border,
          borderTopWidth: StyleSheet.hairlineWidth,
          height: 58 + bottomPad,
          paddingTop: 6,
          paddingBottom: bottomPad,
        },
        tabBarLabelStyle: {
          fontSize: 11,
          fontWeight: '700',
          marginTop: 2,
        },
        tabBarActiveTintColor: theme.tabBarActive || theme.primary,
        tabBarInactiveTintColor: theme.tabBarInactive || theme.textSecondary,
      }}
    >
      {tabs.map(([name, key, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          listeners={{ tabPress: triggerTabHaptic }}
          options={{
            title: t(key),
            tabBarIcon: ({ focused, color }) => (
              <View
                style={[
                  styles.iconPill,
                  focused && { backgroundColor: theme.badgeBg },
                ]}
              >
                <Ionicons
                  name={focused ? icon : icon + '-outline'}
                  size={20}
                  color={color}
                />
              </View>
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  iconPill: {
    minWidth: 44,
    height: 28,
    borderRadius: 999,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

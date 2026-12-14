import React from 'react';
import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { useLanguage } from '../../src/context/Language';

const tabs = [
  ['index', 'home', 'home'],
  ['photo', 'photo', 'image'],
  ['pdf', 'pdf', 'documents'],
  ['files', 'files', 'folder'],
  ['settings', 'settings', 'settings'],
];
export default function HubLayout() {
  const { theme } = useTheme();
  const { t } = useLanguage();
  return (
    <Tabs
      initialRouteName="index"
      backBehavior="history"
      screenOptions={{
        headerShown: false,
        tabBarHideOnKeyboard: true,
        tabBarStyle: { backgroundColor: theme.surface, borderTopColor: theme.border },
        tabBarActiveTintColor: theme.primary,
        tabBarInactiveTintColor: theme.textSecondary,
      }}
    >
      {tabs.map(([name, key, icon]) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{
            title: t(key),
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? icon : icon + '-outline'} size={22} color={color} />
            ),
          }}
        />
      ))}
    </Tabs>
  );
}

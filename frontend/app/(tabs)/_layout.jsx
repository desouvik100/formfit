import React from 'react';
import { Stack } from 'expo-router';
import { useTheme } from '../../src/context/ThemeContext';

/**
 * Unified Single-Hub Stack Navigator
 * Opens directly into Home (index) and pushes Photo Studio, PDF Builder, Documents, and Settings as cards
 * without a bottom tab bar competing for vertical space.
 */
export default function HubLayout() {
  const { theme } = useTheme();

  return (
    <Stack
      initialRouteName="index"
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: theme.background },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="photo" />
      <Stack.Screen name="pdf" />
      <Stack.Screen name="files" />
      <Stack.Screen name="settings" />
    </Stack>
  );
}

import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams } from 'expo-router';
import { useTheme } from '../src/context/ThemeContext';
import Header from '../src/components/common/Header';
import policies from '../src/config/policies.json';

export default function Policies() {
  const { theme } = useTheme();
  const terms = useLocalSearchParams().page === 'terms';
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <Header showBack title={terms ? 'Terms of use' : 'Privacy policy'} />
    <ScrollView contentContainerStyle={{ padding: 20, gap: 22, paddingBottom: 48 }}>
      {(terms ? policies.terms : policies.privacy).map(([title, body]) =>
        <View key={title}>
          <Text accessibilityRole="header" style={{ fontSize: 18, fontWeight: '700', color: theme.text }}>{title}</Text>
          <Text selectable style={{ fontSize: 15, lineHeight: 24, marginTop: 8, color: theme.textSecondary }}>{body}</Text>
        </View>)}
    </ScrollView>
  </SafeAreaView>;
}

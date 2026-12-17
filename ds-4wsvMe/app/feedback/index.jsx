import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { BACKEND_URL } from '../../src/config/api';
import { submitFeedback } from '../../src/services/api';
import { emailFeedback, supportEmail } from '../../src/services/support';
import Header from '../../src/components/common/Header';

const topics = { bug: 'Report a bug', feature: 'Suggest a tool', support: 'Get help', general: 'Other' };
const questions = [
  ['Where are my exports?', 'Open My files in DocSahayak. With Auto-download on, Android 10 or later also saves a copy in Downloads / DocSahayak. Use the three dots beside a file to download it again.'],
  ['Can I work offline?', 'Resize photos, clean signatures and edit PDFs on your phone. Word conversion and purchase verification need an internet connection.'],
  ['I paid but still see Free', 'Use the Google Play account that made the purchase. Check the payment status, then open Settings → Compare Free and Pro → Restore purchases. If payment is pending, wait for confirmation. Do not pay again.'],
];

export default function FeedbackScreen() {
  const { theme } = useTheme();
  const [open, setOpen] = useState(null);
  const [category, setCategory] = useState('support');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const ink = { color: theme.text };
  const sub = [s.note, { color: theme.textSecondary }];
  const card = [s.card, { backgroundColor: theme.surface, borderColor: theme.cardBorder }];
  async function send(byEmail) {
    if (message.trim().length < 10) return Alert.alert('Add a little detail', 'Write at least 10 characters.');
    if (busy) return;
    setBusy(true);
    try {
      if (byEmail) return await emailFeedback(topics[category], message);
      const result = await submitFeedback({ category, message });
      if (!result?.success) throw Error();
      setMessage('');
      Alert.alert('Feedback received', 'Thank you for helping improve DocSahayak.');
    } catch {
      Alert.alert('Feedback could not be confirmed', 'Your message is still here. You can send it by email instead.');
    } finally { setBusy(false); }
  }
  return <SafeAreaView style={{ flex: 1, backgroundColor: theme.background }}>
    <Header showBack title="Help and feedback" />
    <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={s.content}>
        <Text style={[s.heading, ink]}>Quick answers</Text>
        <View style={card}>{questions.map(([q, a], i) =>
          <TouchableOpacity key={q} accessibilityRole="button" accessibilityState={{ expanded: open === i }}
            onPress={() => setOpen(open === i ? null : i)} style={{ paddingVertical: 13 }}>
            <View style={s.line}><Text style={[s.question, ink]}>{q}</Text>
              <Ionicons name={open === i ? 'remove' : 'add'} size={20} color={theme.badgeText} /></View>
            {open === i && <Text style={[sub, { marginTop: 8 }]}>{a}</Text>}
          </TouchableOpacity>)}</View>
        <Text style={[s.heading, ink]}>Contact us</Text>
        <View style={card}>
          <Text selectable style={[s.address, { color: theme.badgeText }]}>{supportEmail}</Text>
          <View style={s.topics}>{Object.entries(topics).map(([id, label]) =>
            <TouchableOpacity key={id} accessibilityRole="button" accessibilityState={{ selected: category === id }}
              onPress={() => setCategory(id)} style={[s.chip, { backgroundColor: category === id ? '#4338CA' : theme.surfaceSubtle }]}>
              <Text style={{ color: category === id ? 'white' : theme.text, fontWeight: '600' }}>{label}</Text>
            </TouchableOpacity>)}</View>
          <TextInput accessibilityLabel="Feedback" placeholder="What would you like us to know?"
            placeholderTextColor={theme.textSecondary} multiline maxLength={2000} value={message}
            editable={!busy} onChangeText={setMessage} style={[s.input, ink, { backgroundColor: theme.surfaceSubtle }]} />
          <Text style={[sub, { textAlign: 'right' }]}>{message.length} / 2000</Text>
          <Text style={sub}>Leave out IDs, passwords and payment details. No files are attached.</Text>
          <TouchableOpacity accessibilityRole="button" disabled={busy} onPress={() => send(true)} style={s.button}>
            <Ionicons name="mail-outline" size={19} color="white" /><Text style={s.label}>Open email draft</Text>
          </TouchableOpacity>
          <Text style={sub}>Review and send the message in your email app.</Text>
          {!!BACKEND_URL && <>
            <TouchableOpacity disabled={busy} style={s.secondary} onPress={() => send(false)}>
              <Text style={{ color: theme.badgeText, fontWeight: '700' }}>Submit directly to DocSahayak</Text>
            </TouchableOpacity>
            <Text style={sub}>Includes your device model, OS and app version.</Text>
          </>}
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  content: { padding: 19, gap: 12, paddingBottom: 60 },
  heading: { fontSize: 18, fontWeight: '700', marginTop: 6 },
  card: { padding: 17, borderRadius: 20, borderWidth: 1 },
  line: { flexDirection: 'row', gap: 10, alignItems: 'center' },
  question: { fontWeight: '600', fontSize: 15, flex: 1 },
  note: { fontSize: 13, lineHeight: 19 },
  address: { fontWeight: '600', fontSize: 15 },
  topics: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginVertical: 15 },
  chip: { padding: 12, borderRadius: 14 },
  input: { minHeight: 124, padding: 14, textAlignVertical: 'top', fontSize: 15, borderRadius: 14, marginBottom: 5 },
  button: { flexDirection: 'row', gap: 10, backgroundColor: '#4338CA', borderRadius: 14, alignItems: 'center', justifyContent: 'center', padding: 15, marginTop: 16, marginBottom: 8 },
  label: { color: 'white', fontWeight: '700', fontSize: 16 },
  secondary: { alignItems: 'center', paddingVertical: 16 },
});

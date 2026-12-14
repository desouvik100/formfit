import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TextInput,
  TouchableOpacity,
  Alert,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '../../src/context/ThemeContext';
import { submitFeedback } from '../../src/services/api';
import Header from '../../src/components/common/Header';
import Card from '../../src/components/common/Card';
import Button from '../../src/components/common/Button';

const CATEGORIES = [
  { id: 'bug', label: 'Bug Report', icon: 'bug-outline' },
  { id: 'feature', label: 'Feature Request', icon: 'bulb-outline' },
  { id: 'support', label: 'Support Inquiry', icon: 'help-circle-outline' },
  { id: 'general', label: 'General Feedback', icon: 'chatbubble-outline' },
];

export default function FeedbackScreen() {
  const { theme } = useTheme();
  const router = useRouter();

  const [category, setCategory] = useState('bug');
  const [message, setMessage] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const handleSubmit = async () => {
    if (message.trim().length < 10) {
      Alert.alert('Message Too Short', 'Please provide at least 10 characters describing your feedback.');
      return;
    }

    try {
      setIsSubmitting(true);
      const res = await submitFeedback({
        category,
        message,
      });

      Alert.alert(
        'Thank You!',
        res.message || 'Your feedback has been submitted successfully to the FormFit engineering team.',
        [{ text: 'Close', onPress: () => router.back() }]
      );
    } catch (err) {
      Alert.alert('Submission Notice', err.message || 'Unable to reach backend server. Please try again later.');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.safeArea, { backgroundColor: theme.background }]} edges={['top']}>
      <Header
        title="Send Feedback"
        subtitle="Direct diagnostics — zero files uploaded"
        showBack
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <Card style={styles.infoCard}>
          <View style={styles.infoRow}>
            <Ionicons name="shield-checkmark-outline" size={20} color={theme.primary} />
            <View style={{ flex: 1, marginLeft: 8 }}>
              <Text style={[styles.infoTitle, { color: theme.text }]}>Privacy-Preserving Feedback</Text>
              <Text style={[styles.infoDesc, { color: theme.textSecondary }]}>
                Feedback only transmits your message and basic device OS model. Your documents, photos and signatures are never transmitted.
              </Text>
            </View>
          </View>
        </Card>

        {/* Category Picker */}
        <Text style={[styles.fieldHeading, { color: theme.textSecondary }]}>FEEDBACK CATEGORY</Text>
        <View style={styles.categoriesGrid}>
          {CATEGORIES.map((cat) => {
            const isSelected = category === cat.id;
            return (
              <TouchableOpacity
                key={cat.id}
                onPress={() => setCategory(cat.id)}
                activeOpacity={0.75}
                style={[
                  styles.categoryCard,
                  {
                    backgroundColor: isSelected ? theme.primary : theme.surfaceSubtle,
                    borderColor: isSelected ? theme.primary : theme.border,
                  },
                ]}
              >
                <Ionicons
                  name={cat.icon}
                  size={20}
                  color={isSelected ? '#FFFFFF' : theme.text}
                />
                <Text
                  style={[
                    styles.categoryText,
                    { color: isSelected ? '#FFFFFF' : theme.text },
                  ]}
                >
                  {cat.label}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>

        {/* Message Input Field */}
        <Text style={[styles.fieldHeading, { color: theme.textSecondary }]}>MESSAGE (10 - 2000 CHARACTERS)</Text>
        <Card style={styles.inputCard}>
          <TextInput
            value={message}
            onChangeText={setMessage}
            placeholder="Describe the issue or feature in detail..."
            placeholderTextColor={theme.textMuted}
            multiline
            numberOfLines={6}
            textAlignVertical="top"
            maxLength={2000}
            style={[styles.textArea, { color: theme.text }]}
          />
          <View style={styles.charCountRow}>
            <Text style={[styles.charCountText, { color: theme.textMuted }]}>
              {message.length} / 2000
            </Text>
          </View>
        </Card>

        <Button
          title="Submit Feedback"
          variant="primary"
          size="lg"
          loading={isSubmitting}
          icon={<Ionicons name="paper-plane-outline" size={18} color="#FFFFFF" />}
          onPress={handleSubmit}
          style={{ marginTop: 20 }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
  },
  navBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  closeBtn: {
    padding: 4,
  },
  navTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
  },
  infoCard: {
    padding: 12,
    marginBottom: 20,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  infoTitle: {
    fontSize: 13,
    fontWeight: '700',
    marginBottom: 2,
  },
  infoDesc: {
    fontSize: 11,
    lineHeight: 16,
  },
  fieldHeading: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginLeft: 4,
  },
  categoriesGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 20,
  },
  categoryCard: {
    width: '48.5%',
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
  },
  categoryText: {
    fontSize: 13,
    fontWeight: '600',
  },
  inputCard: {
    padding: 12,
  },
  textArea: {
    height: 140,
    fontSize: 14,
    lineHeight: 20,
  },
  charCountRow: {
    alignItems: 'flex-end',
    marginTop: 8,
  },
  charCountText: {
    fontSize: 11,
  },
});


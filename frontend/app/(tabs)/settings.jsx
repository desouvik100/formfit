import { requireOptionalNativeModule } from 'expo';
import { clearOldCache } from '../../src/services/localStorage';
import { formatFileSize } from '../../src/utils/unitConverter';
import React, { useState, useCallback, useEffect } from 'react';
import { Alert, Platform, ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LanguagePicker, useLanguage } from '../../src/context/Language';
import { useTheme } from '../../src/context/ThemeContext';
import { usePremium } from '../../src/context/PremiumContext';
import { useStorage, AUTO_DELETE_OPTIONS } from '../../src/context/StorageContext';
import { BACKEND_URL } from '../../src/config/api';
import { usageEnabled, setUsageEnabled } from '../../src/services/analyticsService';
import { supportsDownloads } from '../../src/services/downloads';
import { version, published, rateApp, shareApp } from '../../src/services/support';
import { getTempAdFreeRemainingMinutes, showRewardedAd, subscribeAdState,
  hasRewardedAds, needsPrivacyOptions, openAdPrivacy } from '../../src/services/adService';

const tools = requireOptionalNativeModule('DocSahayakTools');
const modes = [{ id: 'system', label: 'System' }, { id: 'light', label: 'Light' }, { id: 'dark', label: 'Dark' }];

function Group({ label, children }) {
  const { theme } = useTheme();
  return <View>
    <Text style={[s.heading, { color: theme.textSecondary }]}>{label}</Text>
    <View style={[s.group, { backgroundColor: theme.surface, borderColor: theme.cardBorder }]}>
      {children}
    </View>
  </View>;
}

function Row({ icon, title, note, action, value, change, expanded, children }) {
  const { theme } = useTheme();
  const Container = action ? TouchableOpacity : View;
  return <View>
    <Container style={s.row} onPress={action} accessibilityRole={action ? 'button' : undefined}
      accessibilityState={children ? { expanded } : undefined}>
      <View style={[s.icon, { backgroundColor: theme.badgeBg }]}>
        <Ionicons name={icon} size={19} color={theme.badgeText} />
      </View>
      <View style={s.copy}>
        <Text style={[s.title, { color: theme.text }]}>{title}</Text>
        {!!note && <Text style={[s.note, { color: theme.textSecondary }]}>{note}</Text>}
      </View>
      {change ? <Switch accessibilityLabel={title} accessibilityHint={typeof note === 'string' ? note : undefined} value={value} onValueChange={change}
        trackColor={{ true: theme.primary, false: theme.borderStrong }} /> :
        action && <Ionicons name={children ? expanded ? 'chevron-up' : 'chevron-down' : 'chevron-forward'}
          size={17} color={theme.textSecondary} />}
    </Container>
    {expanded && <View style={s.detail}>{children}</View>}
  </View>;
}

function Options({ choices, current, select }) {
  const { theme } = useTheme();
  return <View style={s.options}>{choices.map(({id, label}) =>
    <TouchableOpacity key={id} onPress={() => select(id)} accessibilityRole="button"
      accessibilityState={{ selected: current === id }}
      style={[s.option, { backgroundColor: current === id ? theme.primary : theme.surfaceSubtle }]}>
      <Text style={[s.choice, { color: current === id ? '#fff' : theme.text }]}>{label}</Text>
    </TouchableOpacity>)}</View>;
}

export default function SettingsScreen() {
  const { t, index } = useLanguage();
  const { theme, themeMode, setThemeMode } = useTheme();
  const { isPremium, isLoading, planLabel } = usePremium();
  const { autoDeletePolicy, setAutoDeletePolicy, storageStats, clearAllRecentFiles,
    autoDownload, changeDownloads } = useStorage();
  const router = useRouter();
  const [section, setSection] = useState('');
  const [analytics, setAnalytics] = useState(null);
  const [analyticsError, setAnalyticsError] = useState(false);
  const readAnalytics = useCallback(async () => {
    if (!tools?.analyticsEnabled || !tools?.setAnalyticsEnabled) return;
    try {
      const value = await tools.analyticsEnabled();
      if (typeof value !== 'boolean') throw new Error('Invalid analytics preference');
      setAnalytics(value);
      setAnalyticsError(false);
    } catch { setAnalyticsError(true); }
  }, []);
  useEffect(() => { readAnalytics(); }, [readAnalytics]);
  const [diagnostics, setDiagnostics] = useState(false);
  const [watching, setWatching] = useState(false);
  const [ads, setAds] = useState({});
  const refresh = useCallback(() => setAds({ privacy: needsPrivacyOptions(),
    video: hasRewardedAds(), minutes: getTempAdFreeRemainingMinutes() }), []);
  useEffect(() => { usageEnabled().then(setDiagnostics).catch(() => {}); }, []);
  useFocusEffect(useCallback(() => {
    refresh();
    const off = subscribeAdState(refresh);
    const timer = setInterval(refresh, 60000);
    return () => { off(); clearInterval(timer); };
  }, [refresh]));
  const fold = key => ({ expanded: section === key, action: () => setSection(section === key ? '' : key) });
  const error = () => Alert.alert('Could not save your preference', 'Please try again.');
  const clear = () => Alert.alert('Clear DocSahayak copies?',
    'This removes all exports stored inside DocSahayak. Copies in Downloads stay on your phone.',
    [{ text: 'Cancel', style: 'cancel' }, { text: 'Clear copies', style: 'destructive', onPress: clearAllRecentFiles }]);
  async function reward() {
    if (watching) return;
    setWatching(true);
    try {
      const result = await showRewardedAd();
      if (result.rewarded) Alert.alert('Pass active', 'Enjoy one hour without ads and 600 DPI for this session.');
      else if (result.unavailable) Alert.alert('No video available', 'Please try again later.');
    } catch { Alert.alert('Could not play video'); }
    finally { refresh(); setWatching(false); }
  }
  return <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: theme.background }}>
    <ScrollView contentContainerStyle={s.content} showsVerticalScrollIndicator={false}>
      <Text style={[s.pageTitle, { color: theme.text }]}>{t('settings')}</Text>
      <TouchableOpacity accessibilityRole="button" activeOpacity={0.88} style={s.plan} onPress={() => router.push('/premium')}>
        <View pointerEvents="none" style={s.planGlow} />
        <View style={s.planTop}>
          <Ionicons name={isPremium ? 'sparkles' : 'layers-outline'} size={24} color="#BEF5DD" />
          <Text style={s.badge}>{isLoading ? 'Checking' : isPremium ? 'Pro active' : 'Current plan'}</Text>
        </View>
        <Text style={s.planTitle}>{isLoading ? 'DocSahayak' : isPremium ? 'DocSahayak Pro' : 'DocSahayak Free'}</Text>
        <Text style={s.planNote}>{isPremium ? planLabel + ' · Ad-free editing' : 'Photo, signature and PDF tools included'}</Text>
        <View style={s.link}><Text style={s.linkText}>{isPremium ? 'Manage membership' : 'Compare Free and Pro'}</Text>
          <Ionicons name="arrow-forward" size={17} color="#BEF5DD" /></View>
      </TouchableOpacity>
      {!isPremium && !!(ads.video || ads.minutes) &&
        <Row title={ads.minutes ? ads.minutes + ' min ad-free' : watching ? 'Loading video…' : 'One hour without ads'}
          icon="play-circle-outline" note={ads.minutes ? 'Temporary pass' : 'Watch an optional video for 600 DPI this session'}
          action={ads.minutes || watching ? undefined : reward} />}
      <Group label="Preferences">
        <Row icon="contrast-outline" title="Appearance" note={modes.find(m => m.id === themeMode)?.label} {...fold('theme')}>
          <Options choices={modes} current={themeMode} select={setThemeMode} />
        </Row>
        <Row icon="language-outline" title="Language" note={['English', 'বাংলা', 'हिन्दी'][index]} {...fold('language')}>
          <Text style={[s.note, { color: theme.textSecondary }]}>Applies to navigation and form checks.</Text>
          <LanguagePicker />
        </Row>
        <Row icon="options-outline" title="Photo presets" action={() => router.push('/studio/presets')} />
      </Group>
      <Group label="Files and privacy">
        {supportsDownloads && <Row icon="download-outline" title="Auto-download"
          note={autoDownload ? 'Downloads / DocSahayak' : 'Keep new exports in DocSahayak'} value={autoDownload}
          change={next => changeDownloads(next).catch(error)} />}
        <Row icon="folder-outline" title="My files" note={storageStats.totalFiles + ' saved · ' + storageStats.totalFormatted}
          action={() => router.push('/(tabs)/files')} />
        <Row icon="timer-outline" title="Auto-delete app copies"
          note={AUTO_DELETE_OPTIONS.find(o => o.id === autoDeletePolicy)?.label} {...fold('storage')}>
          <Options choices={AUTO_DELETE_OPTIONS} current={autoDeletePolicy} select={setAutoDeletePolicy} />
          <Text style={[s.note, { color: theme.textSecondary, marginTop: 10 }]}>Files in Downloads stay on your phone.</Text>
          {!!storageStats.totalFiles && <TouchableOpacity onPress={clear} style={s.clear}>
            <Text style={{ color: theme.danger, fontWeight: '600' }}>Clear app copies now</Text>
          </TouchableOpacity>}
        </Row>
        <Row icon="sparkles-outline" title={t('cleanCache')} note={t('cacheHint')} action={async () => {
          try {
            const bytes = await clearOldCache();
            Alert.alert(bytes ? formatFileSize(bytes) + ' freed' : 'No old temporary files');
          } catch { Alert.alert('Could not finish cleanup', 'Try again later.'); }
        }} />
        {Platform.OS === 'android' && (__DEV__ || (tools?.analyticsEnabled && tools?.setAnalyticsEnabled)) && analytics === null && <Row icon="bar-chart-outline"
          title="Help improve DocSahayak"
          note={analyticsError ? 'Could not read your preference. Tap to retry.'
            : !tools?.analyticsEnabled || !tools?.setAnalyticsEnabled
              ? (__DEV__ ? 'Missing native analytics support. Rebuild Android with the Firebase configuration.' : 'Unavailable in this version.')
              : 'Checking your preference…'}
          action={analyticsError ? readAnalytics : undefined} />}
        {analytics !== null && <Row icon="bar-chart-outline" title="Help improve DocSahayak"
          note="Share app usage and device details with Google Analytics for Firebase. Excludes documents and file names."
          value={analytics} change={next => tools.setAnalyticsEnabled(next).then(() => setAnalytics(next)).catch(error)} />}
        {!!BACKEND_URL && <Row icon="pulse-outline"  title="Share diagnostics"
          note="Send usage and error reports to DocSahayak. Excludes documents and file names." value={diagnostics}
          change={next => setUsageEnabled(next).then(() => setDiagnostics(next)).catch(error)} />}
        {ads.privacy && <Row icon="shield-outline" title="Ad privacy" action={async () => {
          if (!(await openAdPrivacy())) Alert.alert('Please try again later.');
        }} />}
      </Group>
      <Group label="Help and support">
        <Row icon="help-circle-outline" title="Help and feedback" action={() => router.push('/feedback')} />
        <Row icon="share-social-outline" title="Share DocSahayak" action={shareApp} />
        {published && <Row icon="star-outline" title="Rate on Google Play" action={rateApp} />}
        <Row icon="document-text-outline" title="Privacy and terms" {...fold('privacy')}>
          {['privacy', 'terms'].map(page => <Row key={page} icon="reader-outline"
            title={page === 'privacy' ? 'Privacy policy' : 'Terms of use'}
            action={() => router.push({ pathname: '/policies', params: { page } })} />)}
        </Row>
      </Group>
      <Text style={[s.footer, { color: theme.textSecondary }]}>DocSahayak   ·   v{version}</Text>
    </ScrollView>
  </SafeAreaView>;
}

const s = StyleSheet.create({
  content: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 110 },
  pageTitle: { fontSize: 30, fontWeight: '800', letterSpacing: -0.8, marginBottom: 18 },
  plan: { backgroundColor: '#1E1B4B', padding: 21, borderRadius: 24, overflow: 'hidden', position: 'relative', borderWidth: 1, borderColor: 'rgba(165, 180, 252, 0.22)' },
  planGlow: { position: 'absolute', width: 150, height: 150, borderRadius: 75, backgroundColor: '#6366F1', opacity: 0.22, top: -65, right: -35 },
  planTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  badge: { color: '#C9F8E4', backgroundColor: '#403864', fontWeight: '700', fontSize: 12, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  planTitle: { color: 'white', fontSize: 25, fontWeight: '800', marginTop: 13 },
  planNote: { color: '#DED9FA', fontSize: 14, lineHeight: 21, marginTop: 3 },
  link: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 18 },
  linkText: { color: '#BEF5DD', fontSize: 15, fontWeight: '700' },
  heading: { fontSize: 14, fontWeight: '700', marginTop: 25, marginBottom: 10, marginLeft: 4 },
  group: { borderWidth: 1, borderRadius: 21, paddingHorizontal: 15, paddingVertical: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 13, paddingVertical: 13, minHeight: 64 },
  icon: { width: 38, height: 38, borderRadius: 13, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 3 },
  title: { fontSize: 16, fontWeight: '600' },
  note: { fontSize: 13, lineHeight: 19 },
  detail: { paddingBottom: 14, paddingTop: 2 },
  options: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  option: { flex: 1, borderRadius: 12, paddingVertical: 14, alignItems: 'center' },
  choice: { fontWeight: '600', fontSize: 14 },
  clear: { paddingVertical: 14, marginRight: 12 },
  footer: { textAlign: 'center', marginTop: 25, fontSize: 13 },
});

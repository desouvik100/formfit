import { Alert, Linking, Share } from 'react-native';
import Constants from 'expo-constants';

export const supportEmail = 'desouvik0000@gmail.com';
export const version = Constants.expoConfig?.version || '1.0.0';
export const published = process.env.EXPO_PUBLIC_PLAY_LISTED === 'true';
const packageId = Constants.expoConfig?.android?.package || 'com.souvikde.docsahayak';
const storeUrl = 'https://play.google.com/store/apps/details?id=' + packageId;
export const subscriptionsUrl = 'https://play.google.com/store/account/subscriptions';

export async function openLink(url) {
  try { await Linking.openURL(url); }
  catch { Alert.alert('Could not open this page', 'Check your connection or browser and try again.'); }
}

export async function shareApp() {
  const intro = 'Try DocSahayak to resize photos, clean signatures and prepare PDFs on your phone.';
  try {
    await Share.share({ title: 'DocSahayak', message: published ? intro + '\n' + storeUrl : intro });
  } catch { Alert.alert('Could not open sharing', 'Try again or use another app.'); }
}

export async function rateApp() {
  try { await Linking.openURL('market://details?id=' + packageId); }
  catch { await openLink(storeUrl); }
}

export async function emailFeedback(topic, message) {
  const subject = 'DocSahayak ' + version + ' · ' + topic;
  const body = message.trim();
  try {
    await Linking.openURL('mailto:' + supportEmail + '?subject=' + encodeURIComponent(subject) +
      '&body=' + encodeURIComponent(body));
  } catch {
    Alert.alert('Choose an email app', 'Send your message to ' + supportEmail + '. Your draft is still here.', [
      { text: 'Back', style: 'cancel' },
      { text: 'Share draft', onPress: () => Share.share({ title: subject, message: subject + '\n' + body })
        .catch(() => Alert.alert('Copy the draft and email it to ' + supportEmail)) },
    ]);
  }
}

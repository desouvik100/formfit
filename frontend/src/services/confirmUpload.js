import { Alert } from 'react-native';
import { BACKEND_URL } from '../config/api';

export function confirmUpload(name) {
  if (!BACKEND_URL) {
    Alert.alert('Online conversion unavailable', 'The Word service is not connected. No file was sent. You can still use the offline PDF tools.');
    return false;
  }
  return new Promise(resolve => {
    Alert.alert('Upload for conversion?',
      'DocSahayak will send ' + (name || 'this document') + ' to ' + BACKEND_URL +
      ' for processing. Only continue if you have permission to share its contents.',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Upload and convert', onPress: () => resolve(true) },
      ], { cancelable: true, onDismiss: () => resolve(false) });
  });
}

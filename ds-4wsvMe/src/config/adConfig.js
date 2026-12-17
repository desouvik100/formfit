import Constants from 'expo-constants';

const testUnits = {
  banner: 'ca-app-pub-3940256099942544/9214589741',
  rewarded: 'ca-app-pub-3940256099942544/5224354917',
};

export function getAdUnitId(type) {
  const settings = Constants.expoConfig?.extra?.admob;
  if (__DEV__) return testUnits[type];
  return settings?.live ? settings[type] : null;
}

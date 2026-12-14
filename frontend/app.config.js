// Only opt into live Android ads for explicitly configured release builds.
module.exports = ({ config }) => {
  const appId = process.env.ADMOB_ANDROID_APP_ID;
  const live = process.env.FORMFIT_LIVE_ADS === 'true';
  const publisher = appId?.split('~')[0];
  const units = [process.env.EXPO_PUBLIC_ADMOB_BANNER_ID, process.env.EXPO_PUBLIC_ADMOB_REWARDED_ID];
  if (live && (!/^ca-app-pub-\d{16}~\d{10}$/.test(appId) ||
    publisher === 'ca-app-pub-3940256099942544' ||
    units.some(id => !/^ca-app-pub-\d{16}\/\d{10}$/.test(id) || !id.startsWith(publisher + '/')) ||
    units[0] === units[1])) {
    throw new Error('Live ads require your Android app ID and two distinct ad units from the same publisher.');
  }
  return {
    ...config,
    plugins: config.plugins.map(plugin =>
      live && Array.isArray(plugin) && plugin[0] === 'react-native-google-mobile-ads'
        ? [plugin[0], { ...plugin[1], androidAppId: appId }] : plugin),
    extra: { ...config.extra, admob: { live, banner: live && units[0], rewarded: live && units[1] } },
  };
};

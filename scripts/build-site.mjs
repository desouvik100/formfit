import { readFileSync, writeFileSync } from 'node:fs';
const root = new URL('../', import.meta.url);
const pages = JSON.parse(readFileSync(new URL('frontend/src/config/policies.json', root)));
const output = name => new URL('website/' + name, root);
const names = { privacy: 'Privacy policy', terms: 'Terms of use', support: 'Support', refund: 'Refunds' };
const nav = Object.entries(names).map(([key, name]) => '<a href="/' + key + '">' + name + '</a>').join('');
function page(file, title, content) {
  writeFileSync(output(file + '.html'), '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + title + ' · DocSahayak</title><link rel="icon" href="/mark.svg"><link rel="stylesheet" href="/site.css"><header><a class="brand" href="/">DocSahayak</a><a href="/support">Get help ↗</a></header><main>' + content + '</main><footer><nav>' + nav + '</nav><a href="mailto:desouvik0000@gmail.com">desouvik0000@gmail.com</a></footer></html>\n');
}
const store = process.env.DOCSAHAYAK_PLAY_LISTED === 'true';
page('index', 'PDF and photo tools for Android',
  '<section class="hero"><b>DOCSAHAYAK / ANDROID</b><h1>Get your files<br>ready to submit.</h1><p>Fit a photo to an upload limit, clean a signature or turn scans into a PDF. Use the local tools without an internet connection.</p><a class="button" href="' +
  (store ? 'https://play.google.com/store/apps/details?id=com.souvikde.docsahayak">Get it on Google Play' : '/support">Explore DocSahayak help') +
  ' ↗</a></section><div class="grid"><section><b>01 / PHOTO</b><h2>Meet a size limit</h2><p>Choose a target in KB and compare the result before saving.</p></section><section><b>02 / PDF</b><h2>Organise pages</h2><p>Combine documents or extract just the pages you need.</p></section><section><b>03 / FILES</b><h2>Choose where to save</h2><p>Keep app copies private or send exports to Downloads/DocSahayak.</p></section></div>');
for (const [key, title] of Object.entries(names)) {
  const links = { privacy: ['https://policies.google.com/privacy', 'Google privacy policy'], refund: ['https://support.google.com/googleplay/workflow/9813244', 'Request a refund on Google Play'], terms: ['https://play.google.com/store/account/subscriptions', 'Manage subscriptions'] };
  const link = links[key];
  page(key, title, '<article><b>DOCSAHAYAK / ANDROID</b><h1>' + title + '</h1>' +
    pages[key].map(([h,p]) => '<h2>' + h + '</h2><p>' + p + '</p>').join('') +
    (link ? '<a href="' + link[0] + '">' + link[1] + ' ↗</a>' : '') + '</article>');
}
// Use the same public publisher identity as the production Android app.
const { ADMOB_ANDROID_APP_ID: appId } = JSON.parse(readFileSync(new URL('frontend/eas.json', root))).build.production.env;
const pub = /^ca-app-(pub-\d{16})~\d{10}$/.exec(appId)?.[1];
if (!pub || pub === 'pub-3940256099942544' ||
    (process.env.ADMOB_PUBLISHER_ID && process.env.ADMOB_PUBLISHER_ID !== pub)) {
  throw Error('Check the production AdMob publisher ID before deploying the website.');
}
writeFileSync(output('app-ads.txt'), 'google.com, ' + pub + ', DIRECT, f08c47fec0942fa0\n');

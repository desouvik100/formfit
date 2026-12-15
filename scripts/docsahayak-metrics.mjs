// Local operator dashboard. Only aggregate counts are printed.
const root = new URL(process.env.DOCSAHAYAK_ORIGIN);
if (root.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(root.hostname))
  throw new Error('Use HTTPS outside localhost.');
const token = process.env.DOCSAHAYAK_METRICS_TOKEN;
if (!token || token.length < 32) throw new Error('Set the server metrics token.');
const res = await fetch(new URL('/api/v1/analytics/summary', root), {
  headers: { Authorization: 'Bearer ' + token },
  redirect: 'error',
  signal: AbortSignal.timeout(20000),
});
if (!res.ok) throw new Error('Could not load metrics (' + res.status + ').');
const { data } = await res.json();
console.log('DocSahayak • ' + data.window + ' • ' + data.source + ' • opt-in events');
for (const [title, counts] of Object.entries({
  'Event counts': data.byCategory,
  'Exports by tool': data.conversionsByTool,
})) {
  console.log(title);
  console.table(
    Object.entries(counts)
      .filter(([key, count]) => /^[a-z0-9_-]{1,60}$/i.test(key) && Number.isFinite(count))
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count })),
  );
}

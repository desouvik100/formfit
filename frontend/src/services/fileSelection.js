// The confirmation and delete operation must use the same visible selection.
export function visibleSelection(files, selected) {
  const ids = [];
  let bytes = 0;
  for (const file of files) {
    if (!selected.has(file.id)) continue;
    ids.push(file.id);
    bytes += Number(file.sizeBytes) || 0;
  }
  return { ids, bytes, all: ids.length > 0 && ids.length === files.length };
}

export function fileCategory(item) {
  const format = (item.format || '').toLowerCase();
  if (format === 'pdf' || (!format && item.tool === 'pdf')) return 'pdf';
  if (item.tool === 'signature') return 'signature';
  if (['jpg', 'jpeg', 'png', 'webp'].includes(format) ||
      (!format && ['photo', 'passport'].includes(item.tool))) return 'photo';
  return 'other';
}

export function matchesFilter(item, filter) {
  if (filter === 'all') return true;
  if (filter === 'compressor') return ['compressor', 'pdf-compress'].includes(item.tool);
  return fileCategory(item) === filter;
}

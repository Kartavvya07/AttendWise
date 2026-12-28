export function certificateTitle(value: string, owner = '') {
  const stem = value.trim().replace(/\.(pdf|png|jpe?g)$/i, '');
  const name = owner.trim();
  const suffix = stem.slice(name.length);
  const title = name && stem.toLowerCase().startsWith(name.toLowerCase()) && /^\s*[_-]/.test(suffix)
    ? suffix.replace(/^[\s_-]+/, '') || stem : stem;
  return title.charAt(0).toUpperCase() + title.slice(1);
}

export function playerInitials(name: string): string {
  const clean = name.replace(/[^A-Za-z0-9 ]/g, ' ').trim();
  if (!clean) return '?';
  const parts = clean.split(/\s+/);
  return (parts[0][0] + (parts[1]?.[0] ?? '')).toUpperCase();
}

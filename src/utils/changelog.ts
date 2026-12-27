export type ChangePlatform = 'Web' | 'Android' | 'Ambas';

export interface ChangeNote {
  text: string;
  platform: ChangePlatform;
}

export interface ChangeEntry {
  version: string;
  date: string;
  notes: ChangeNote[];
}

/**
 * Formato obligatorio de cada nota en CHANGELOG.md:
 *   - [Web] ...     solo navegador/PWA (PC y móvil web)
 *   - [Android] ... solo APK Android (incluye push/servidor para la APK)
 *   - [Ambas] ...   Web y Android
 * Notas viejas sin etiqueta se tratan como [Ambas] por compatibilidad.
 */
export function parseChangeNote(raw: string): ChangeNote {
  const m = raw.trim().match(/^\[(Web|Android|Ambas)\]\s*(.*)$/i);
  if (!m) return { text: raw.trim(), platform: 'Ambas' };
  const platform = (m[1][0].toUpperCase() + m[1].slice(1).toLowerCase()) as ChangePlatform;
  return { text: m[2].trim(), platform };
}

export function parseChangelog(raw: string, limit = 6): ChangeEntry[] {
  const out: ChangeEntry[] = [];
  let cur: ChangeEntry | null = null;
  for (const line of raw.split('\n')) {
    const m = line.match(/^##\s+(\S+)\s+—\s+(.+)$/);
    if (m) {
      if (cur) out.push(cur);
      cur = { version: m[1], date: m[2].trim(), notes: [] };
    } else if (cur && line.startsWith('- ')) {
      cur.notes.push(parseChangeNote(line.slice(2)));
    }
  }
  if (cur) out.push(cur);
  return out.slice(0, limit);
}

export function categorizeNotes(notes: Array<string | ChangeNote>): { novedades: ChangeNote[]; correcciones: ChangeNote[] } {
  const novedades: ChangeNote[] = [];
  const correcciones: ChangeNote[] = [];
  for (const raw of notes) {
    const note = typeof raw === 'string' ? parseChangeNote(raw) : raw;
    if (/correg|arregl|fix|duplicad|ya no|fuera el|fuera la|sin banner|error/i.test(note.text)) correcciones.push(note);
    else novedades.push(note);
  }
  return { novedades, correcciones };
}

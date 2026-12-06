/**
 * Configuración de IA en el cliente (BYOK: Bring Your Own Key).
 *
 * Por seguridad, NO se leen claves privadas desde variables de entorno VITE_*
 * en tiempo de compilación, ya que cualquier VITE_* queda incrustada en texto
 * plano dentro del bundle público desplegado en GitHub Pages.
 * Si el usuario desea usar Gemini, puede ingresar su propia clave en el
 * navegador (guardada solo en localStorage). De lo contrario, DotaScope utiliza
 * Pollinations AI o el motor local determinístico.
 */

const GEMINI_STORAGE_KEY = 'dota_gemini_key';

export const GEMINI_DEFAULT_KEY = '';

export function isValidGeminiKeyFormat(key: string): boolean {
  const trimmed = key.trim();
  return trimmed.startsWith('AIza') && trimmed.length >= 20;
}

export function saveGeminiKey(key: string): void {
  const trimmed = key.trim();
  try {
    if (!trimmed) {
      localStorage.removeItem(GEMINI_STORAGE_KEY);
      return;
    }
    localStorage.setItem(GEMINI_STORAGE_KEY, trimmed);
  } catch {
    /* noop */
  }
}

export function clearGeminiKey(): void {
  try {
    localStorage.removeItem(GEMINI_STORAGE_KEY);
  } catch {
    /* noop */
  }
}

export function getStoredGeminiKey(): string {
  try {
    const stored = localStorage.getItem(GEMINI_STORAGE_KEY);
    return stored && stored.trim().length > 0 ? stored.trim() : '';
  } catch {
    return '';
  }
}

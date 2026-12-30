import { registerPlugin } from '@capacitor/core';
import type { NativeShareImageOpts } from '../utils/shareMatchCard';

// Compartir la tarjeta como foto dentro del APK. El WebView de Android no
// expone navigator.share, así que el selector nativo lo abre el plugin
// propio ShareCard (ShareCardPlugin.java, sin dependencias nuevas): escribe
// el PNG en cache/shared/ y lanza ACTION_SEND image/png con FileProvider.
// Requiere APK con el plugin (versionCode 15+); en un APK viejo la llamada
// rechaza como no implementada y la UI avisa de que hay que actualizar.

interface ShareCardPlugin {
  shareImage(opts: {
    base64: string;
    fileName: string;
    text: string;
    title: string;
  }): Promise<{ shared?: boolean }>;
}
const ShareCard = registerPlugin<ShareCardPlugin>('ShareCard');

/** Blob → base64 pelado (sin prefijo data:), por trozos para PNG grandes. */
export async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

/**
 * Abre el selector nativo de Android con la foto de la tarjeta y el texto
 * con enlace público. Lanza si el plugin no existe en este APK (la UI lo
 * convierte en aviso de actualizar) o si Android rechaza el compartir.
 */
export async function shareCardImageNative(blob: Blob, opts: NativeShareImageOpts): Promise<void> {
  const base64 = await blobToBase64(blob);
  await ShareCard.shareImage({
    base64,
    fileName: opts.fileName,
    text: opts.text,
    title: opts.title,
  });
}

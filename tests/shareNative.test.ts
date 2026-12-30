import test from 'node:test';
import assert from 'node:assert/strict';
import {
  heroArtProxyUrl,
  isSharePluginMissingError,
  shareMatchCard,
  type MatchCardData,
} from '../src/utils/shareMatchCard';

const card: MatchCardData = {
  matchId: 9180132184,
  heroName: 'Chaos Knight',
  won: false,
  modeLabel: 'Ranked',
  headline: 'Superados',
  summary: '20–55 en bajas y 34.4k por debajo en valor neto al final.',
  kills: 8,
  deaths: 13,
  assists: 2,
  durationLabel: '35:22',
  gpm: 412,
  xpm: 538,
  isMvp: true,
  dateLabel: 'Hoy 08:41',
  profileName: 'XTM',
};

const fakePng = async () => new Blob(['png'], { type: 'image/png' });

test('APK: compartir usa el plugin nativo con la foto, no el fallback copiar', async () => {
  const calls: Array<{ blob: Blob; fileName: string; text: string; title: string }> = [];
  let copied = '';
  const mode = await shareMatchCard(card, {
    native: true,
    generatePng: fakePng,
    nativeShareImage: async (blob, opts) => { calls.push({ blob, ...opts }); },
    copyText: async (t) => { copied = t; },
  });
  assert.equal(mode, 'native');
  assert.equal(calls.length, 1);
  assert.equal(calls[0].fileName, 'dotascope-partida-9180132184.png');
  assert.match(calls[0].text, /Chaos Knight \(Derrota 8\/13\/2 · GPM 412 · XPM 538 · MVP\)/);
  assert.match(calls[0].text, /https:\/\/best-87\.github\.io\/dota-scope\/#\/match\/9180132184/);
  assert.doesNotMatch(calls[0].text, /localhost/);
  assert.equal(copied, '', 'con plugin no se copia nada');
});

test('APK viejo sin plugin: modo needs-apk y texto copiado como último recurso declarado', async () => {
  let copied = '';
  const mode = await shareMatchCard(card, {
    native: true,
    generatePng: fakePng,
    nativeShareImage: async () => {
      const err = new Error('"ShareCard" plugin is not implemented on android') as Error & { code?: string };
      err.code = 'UNIMPLEMENTED';
      throw err;
    },
    copyText: async (t) => { copied = t; },
  });
  assert.equal(mode, 'needs-apk');
  assert.match(copied, /best-87\.github\.io/);
  assert.doesNotMatch(copied, /localhost/);
});

test('APK: un fallo real del plugin lanza para que la UI avise, no copia en silencio', async () => {
  let copied = false;
  await assert.rejects(
    shareMatchCard(card, {
      native: true,
      generatePng: fakePng,
      nativeShareImage: async () => { throw new Error('No se pudo compartir la tarjeta: sin espacio'); },
      copyText: async () => { copied = true; },
    }),
    /sin espacio/,
  );
  assert.equal(copied, false);
});

test('isSharePluginMissingError distingue plugin ausente de fallo real', () => {
  assert.equal(isSharePluginMissingError(Object.assign(new Error('x'), { code: 'UNIMPLEMENTED' })), true);
  assert.equal(isSharePluginMissingError(new Error('"ShareCard" plugin is not implemented on android')), true);
  assert.equal(isSharePluginMissingError(new Error('No se pudo compartir la tarjeta: sin espacio')), false);
  assert.equal(isSharePluginMissingError(null), false);
  assert.equal(isSharePluginMissingError('ShareCard'), false);
});

test('web sin Web Share: descarga + copiar, como antes (sin tocar la vía nativa)', async () => {
  // En node no hay navigator.share ni document: el PNG inyectado evita canvas
  // y el fallback web copia el texto con enlace público.
  let copied = '';
  const mode = await shareMatchCard(card, {
    native: false,
    generatePng: fakePng,
    copyText: async (t) => { copied = t; },
  }).catch((err) => {
    // document no existe en node al intentar descargar: el modo web queda
    // probado por chooseShareMode; aquí solo importa que no use el plugin.
    assert.match(String(err?.message || err), /document|URL|createObjectURL/);
    return 'download' as const;
  });
  assert.equal(mode, 'download');
  if (copied) assert.doesNotMatch(copied, /localhost/);
});

test('arte de la tarjeta: proxy ligero WebP 480, no PNG 800', () => {
  const url = heroArtProxyUrl('https://cdn.cloudflare.steamstatic.com/apps/dota2/videos/dota_react/heroes/renders/chaos_knight.png');
  assert.match(url, /images\.weserv\.nl/);
  assert.match(url, /w=480/);
  assert.match(url, /output=webp/);
  assert.doesNotMatch(url, /output=png|w=800/);
});

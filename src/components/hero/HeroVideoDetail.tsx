import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowLeftRight, ChevronRight, Clock, Droplets, Eye } from 'lucide-react';
import { getHeroItemPopularity, getHeroLoreConstants, getHeroMatchups, getHeroStats } from '../../api/opendota';
import { getTailoredAntiItemsForHero } from '../guides/HeroCountersSection';

type AnyRec = Record<string, any>;
const CDN = 'https://cdn.cloudflare.steamstatic.com/apps/dota2/images/dota_react';
const ATTR: Record<string, { label: string; color: string }> = {
  str: { label: 'Fuerza', color: '#ec3d06' }, agi: { label: 'Agilidad', color: '#26e030' },
  int: { label: 'Inteligencia', color: '#00d9ff' }, all: { label: 'Universal', color: '#c084fc' },
};
const ROLE_ES: Record<string, string> = { Carry: 'Carry', Support: 'Apoyo', Nuker: 'Nuker', Disabler: 'Incapacitador', Initiator: 'Iniciador', Durable: 'Tanque', Escape: 'Evasivo', Pusher: 'Presionador', Jungler: 'Jungla' };
const fmtGames = (n: number) => (n >= 1000 ? `${(n / 1000).toFixed(1)}K` : String(n));
const tierOf = (wr: number, picks: number) => (picks < 1000 ? '—' : wr >= 54 ? 'S' : wr >= 52 ? 'A' : wr >= 50 ? 'B' : wr >= 48 ? 'C' : 'D');

export const HeroVideoDetail: React.FC<{
  hero: AnyRec; heroesDict: Record<number, AnyRec>; abilitiesDict: Record<string, AnyRec>;
  heroAbilitiesDict: Record<string, AnyRec>; itemsDict: Record<string, AnyRec>; itemIdsDict: Record<string, string>;
  onBack: () => void;
}> = ({ hero, heroesDict, abilitiesDict, heroAbilitiesDict, itemsDict, itemIdsDict, onBack }) => {
  const [tab, setTab] = useState<'bio' | 'stats' | 'skills' | 'matchups'>('bio');
  const [lore, setLore] = useState('');
  const [showMore, setShowMore] = useState(false);
  const [stats, setStats] = useState<AnyRec[]>([]);
  const [matchups, setMatchups] = useState<AnyRec[]>([]);
  const [popularity, setPopularity] = useState<AnyRec | null>(null);
  const [compareId, setCompareId] = useState<number | ''>('');
  const [showCompare, setShowCompare] = useState(false);
  const [buildView, setBuildView] = useState(false);
  const [enemies, setEnemies] = useState<number[]>([]);
  const buildRef = useRef<HTMLDivElement>(null);

  const heroKey = String(hero.name || '').replace(/^npc_dota_hero_/, '');
  const name = hero.localized_name || heroKey;
  const attr = ATTR[hero.primary_attr] || ATTR.all;
  const mapping = heroAbilitiesDict[hero.name] || heroAbilitiesDict[heroKey] || {};
  const abilityKeys: string[] = (mapping.abilities || []).filter((a: string) => !/special_bonus/.test(a));
  const talents: AnyRec[] = mapping.talents || [];

  useEffect(() => {
    let alive = true;
    getHeroLoreConstants().then((d) => { if (alive) setLore(d?.[heroKey] || ''); }).catch(() => {});
    getHeroStats().then((d: any) => { if (alive && Array.isArray(d)) setStats(d); }).catch(() => {});
    getHeroMatchups(hero.id).then((d: any) => { if (alive && Array.isArray(d)) setMatchups(d); }).catch(() => {});
    getHeroItemPopularity(hero.id).then((d: any) => { if (alive) setPopularity(d); }).catch(() => {});
    return () => { alive = false; };
  }, [hero.id, heroKey]);

  const metaOf = (id: number) => {
    const s = stats.find((x) => x.id === id);
    if (!s) return null;
    let picks = 0, wins = 0;
    for (let b = 1; b <= 8; b++) { picks += s[`${b}_pick`] || 0; wins += s[`${b}_win`] || 0; }
    if (!picks) { picks = s.pro_pick || 0; wins = s.pro_win || 0; }
    const wr = picks ? (wins / picks) * 100 : 0;
    return { picks, wr, tier: tierOf(wr, picks) };
  };
  const meta = metaOf(hero.id);
  const compareMeta = compareId ? metaOf(Number(compareId)) : null;
  const compareHero = compareId ? heroesDict[Number(compareId)] : null;

  const matchupRows = useMemo<any[]>(() => matchups
    .filter((m) => m.games_played >= 15 && heroesDict[m.hero_id])
    .map((m) => ({ ...m, wr: (m.wins / m.games_played) * 100, hero: heroesDict[m.hero_id] })), [matchups, heroesDict]);
  const strong = [...matchupRows].sort((a, b) => b.wr - a.wr).slice(0, 8);
  const struggles = [...matchupRows].sort((a, b) => a.wr - b.wr).slice(0, 8);

  const antiItems = useMemo(() => {
    try { return getTailoredAntiItemsForHero(name, heroKey, hero.primary_attr || 'all', hero.roles || []).slice(0, 3); } catch { return []; }
  }, [name, heroKey, hero.primary_attr, hero.roles]);

  const primaryBonus = hero.primary_attr === 'all'
    ? Math.floor(((hero.base_str || 0) + (hero.base_agi || 0) + (hero.base_int || 0)) * 0.7)
    : (hero[`base_${hero.primary_attr}`] || 0);
  const baseStats = (
    <section className="space-y-3">
      <h3 className="text-lg font-black text-white">Estadísticas base</h3>
      <div className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 p-4 space-y-3">
        {([['FUE', hero.base_str, hero.str_gain, '#ec3d06'], ['AGI', hero.base_agi, hero.agi_gain, '#26e030'], ['INT', hero.base_int, hero.int_gain, '#00d9ff']] as const).map(([l, v, g, c]) => (
          <div key={l} className="flex items-center gap-3 text-sm">
            <span className="w-9 font-black" style={{ color: c }}>{l}</span>
            <span className="flex-1 h-1.5 rounded bg-white/10"><span className="block h-1.5 rounded" style={{ width: `${Math.min(100, ((v || 0) / 30) * 100)}%`, background: c }} /></span>
            <span className="font-mono font-bold text-white">{v ?? '—'} <span className="text-gray-400 text-xs">+{g?.toFixed?.(1) ?? g ?? '—'}</span></span>
          </div>
        ))}
        <div className="grid grid-cols-3 gap-2.5 pt-1">
          {[['Daño', `${(hero.base_attack_min || 0) + primaryBonus}–${(hero.base_attack_max || 0) + primaryBonus}`],
            ['Armadura', ((hero.base_armor || 0) + (hero.base_agi || 0) * 0.167).toFixed(1)],
            ['Velocidad', hero.move_speed ?? '—'],
            ['Alcance', hero.attack_range ?? '—'],
            ['Vida', (hero.base_health || 120) + (hero.base_str || 0) * 22],
            ['Maná', (hero.base_mana || 75) + (hero.base_int || 0) * 12]].map(([l, v]) => (
            <div key={l as string} className="rounded-2xl bg-black/40 border border-[#d6ad55]/15 px-3 py-2.5">
              <div className="text-[11px] text-gray-400">{l}</div><div className="font-black text-white font-mono">{v}</div>
            </div>
          ))}
        </div>
      </div>
    </section>
  );

  const watchOut = antiItems.length > 0 && (
    <section className="rounded-3xl overflow-hidden border border-amber-500/40">
      <div className="bg-gradient-to-r from-amber-600/30 to-transparent p-4">
        <div className="text-[10px] font-black tracking-[0.2em] text-amber-400 flex items-center gap-1.5"><Eye className="w-3.5 h-3.5" />CUIDADO</div>
        <div className="font-black text-white mt-1">{name}: cómo frenarlo</div>
        <p className="text-xs text-gray-300 mt-0.5">{antiItems.map((i: AnyRec) => i.nameEs).join(' · ')}</p>
      </div>
      <div className="bg-amber-500 text-black font-black text-sm px-4 py-2.5 flex items-center justify-between">Cómo lidiar con {name}<ChevronRight className="w-4 h-4" /></div>
      <div className="bg-[#100d08] p-4 space-y-2">
        {antiItems.map((i: AnyRec) => (
          <div key={i.itemKey} className="flex gap-3 items-start">
            <img src={`${CDN}/items/${i.itemKey}.png`} alt="" className="w-10 h-8 rounded object-cover border border-[#d6ad55]/25" loading="lazy" />
            <p className="text-xs text-gray-300"><b className="text-white">{i.nameEs}</b> — {i.tacticalWhy}</p>
          </div>
        ))}
      </div>
    </section>
  );

  const skills = (
    <section className="space-y-3">
      <h3 className="text-lg font-black text-white">Habilidades</h3>
      <div className="space-y-2.5">
        {abilityKeys.map((key) => {
          const ab = abilitiesDict[key] || {};
          const cd = Array.isArray(ab.cd) ? ab.cd.join('/') : ab.cd;
          const mc = Array.isArray(ab.mc) ? ab.mc.join('/') : ab.mc;
          return (
            <div key={key} className="flex gap-3 rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 p-3.5">
              <img src={`${CDN}/abilities/${key}.png`} alt="" className="w-12 h-12 rounded-xl object-cover border border-[#d6ad55]/25 shrink-0" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).style.visibility = 'hidden'; }} />
              <div className="min-w-0 flex-1">
                <div className="font-black text-white flex items-center gap-2 flex-wrap">{ab.dname || key}
                  {cd ? <span className="inline-flex items-center gap-1 text-[11px] font-mono text-sky-300"><Clock className="w-3 h-3" />{cd}s</span> : null}
                  {mc ? <span className="inline-flex items-center gap-1 text-[11px] font-mono text-blue-300"><Droplets className="w-3 h-3" />{mc}</span> : null}
                </div>
                {ab.desc && <p className="text-xs text-gray-300 leading-relaxed mt-0.5">{ab.desc}</p>}
              </div>
              <ChevronRight className="w-4 h-4 text-gray-500 shrink-0 mt-1" />
            </div>
          );
        })}
        {abilityKeys.length === 0 && <p className="text-sm text-gray-400">Habilidades no disponibles.</p>}
        {abilityKeys.map((key) => {
          const ab = abilitiesDict[key] || {};
          const scepter = ab.scepter_desc || ab.aghanims_scepter_desc;
          const shard = ab.shard_desc || ab.aghanims_shard_desc;
          if (!scepter && !shard) return null;
          return (
            <React.Fragment key={`agh-${key}`}>
              {scepter && <div className="flex gap-3 rounded-3xl bg-[#100d08] border border-sky-400/30 p-3.5">
                <img src={`${CDN}/items/ultimate_scepter.png`} alt="" className="w-12 h-9 rounded-lg object-cover shrink-0" loading="lazy" />
                <div><div className="font-black text-sky-300">Cetro de Aghanim · {ab.dname || key}</div><p className="text-xs text-gray-300 mt-0.5">{scepter}</p></div>
              </div>}
              {shard && <div className="flex gap-3 rounded-3xl bg-[#100d08] border border-sky-400/30 p-3.5">
                <img src={`${CDN}/items/aghanims_shard.png`} alt="" className="w-12 h-9 rounded-lg object-cover shrink-0" loading="lazy" />
                <div><div className="font-black text-sky-300">Fragmento de Aghanim · {ab.dname || key}</div><p className="text-xs text-gray-300 mt-0.5">{shard}</p></div>
              </div>}
            </React.Fragment>
          );
        })}
      </div>
    </section>
  );

  const talentRows = [25, 20, 15, 10].map((lvl) => ({ lvl, opts: talents.filter((t) => t.level === lvl) })).filter((r) => r.opts.length);
  const talentTree = talentRows.length > 0 && (
    <section className="space-y-3">
      <h3 className="text-lg font-black text-white">Árbol de talentos</h3>
      <div className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 p-4 space-y-2.5">
        {talentRows.map(({ lvl, opts }) => (
          <div key={lvl} className="flex items-stretch gap-2.5">
            {[0, 1].map((i) => (
              <div key={i} className={`flex-1 rounded-2xl border px-3 py-2.5 text-xs font-semibold ${i === 1 ? 'border-[#d6ad55]/50 text-[#e8c15a] bg-[#d6ad55]/5 text-left' : 'border-white/10 text-gray-300 bg-black/30 text-right'}`}>
                {opts[i] ? (abilitiesDict[opts[i].name]?.dname || opts[i].name.replace(/^special_bonus_/, '').replace(/_/g, ' ')) : '—'}
              </div>
            )).reduce((acc: React.ReactNode[], el, i) => i === 0 ? [el, <span key="lvl" className="self-center w-9 h-9 shrink-0 rounded-full border border-[#d6ad55]/50 text-[#e8c15a] font-black flex items-center justify-center text-sm">{lvl}</span>] : [...acc, el], [])}
          </div>
        ))}
      </div>
    </section>
  );

  const buildPhase = (label: string, obj?: Record<string, number>) => {
    if (!obj || !Object.keys(obj).length) return null;
    const entries = Object.entries(obj).sort((a, b) => b[1] - a[1]).slice(0, 6);
    const total = Object.values(obj).reduce((a, b) => a + b, 0) || 1;
    return (
      <div className="flex gap-3 py-3 border-b border-white/5 last:border-0">
        <div className="w-24 shrink-0 text-sm font-bold text-gray-200">{label}</div>
        <div className="flex flex-wrap gap-x-3 gap-y-2">
          {entries.map(([raw, count]) => {
            const key = itemIdsDict[raw] || raw.replace(/^item_/, '');
            return (
              <div key={raw} className="text-center w-14">
                <img src={`${CDN}/items/${key}.png`} alt={itemsDict[key]?.dname || key} title={itemsDict[key]?.dname || key} className="w-14 h-10 rounded-lg object-cover border border-[#d6ad55]/25" loading="lazy" />
                <div className="text-[11px] font-mono text-gray-300 mt-0.5">{Math.round((count / total) * 100)}%</div>
              </div>
            );
          })}
        </div>
      </div>
    );
  };
  const matchupBuild = (
    <section className="space-y-3" ref={buildRef}>
      <div>
        <h3 className="text-lg font-black text-white">Build actual del meta</h3>
        <p className="text-xs text-gray-400">La build más jugada para este héroe · % de elección en OpenDota</p>
      </div>
      <div className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 px-4 py-1">
        {buildPhase('Ítems iniciales', popularity?.start_game_items)}
        {buildPhase('Línea / temprano', popularity?.early_game_items)}
        {buildPhase('Mitad de partida', popularity?.mid_game_items)}
        {buildPhase('Final de partida', popularity?.late_game_items)}
        {!popularity && <p className="text-sm text-gray-400 py-4">Cargando build…</p>}
      </div>
      <div><h3 className="text-lg font-black text-white mb-2">Talentos a tomar</h3>{talentTree}</div>
    </section>
  );

  const matchupGrid = (title: string, rows: AnyRec[], good: boolean) => rows.length > 0 && (
    <div>
      <div className={`text-[11px] font-black tracking-wider ${good ? 'text-emerald-400' : 'text-rose-400'}`}>{title}</div>
      <div className="grid grid-cols-4 gap-2 mt-2">
        {rows.map((m) => {
          const k2 = String(m.hero.name || '').replace(/^npc_dota_hero_/, '');
          return (
            <div key={m.hero_id} className="text-center">
              <img src={`${CDN}/heroes/${k2}.png`} alt={m.hero.localized_name} title={m.hero.localized_name} className="w-full aspect-[16/10] rounded-lg object-cover border border-white/10" loading="lazy" />
              <div className={`text-[11px] font-mono font-bold ${m.wr >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>{m.wr.toFixed(1)}%</div>
            </div>
          );
        })}
      </div>
    </div>
  );

  if (buildView) {
    const hardest = struggles.slice(0, 5);
    return (
      <div className="space-y-5">
        <div className="flex items-center gap-3">
          <button onClick={() => setBuildView(false)} aria-label="Volver" className="p-2.5 rounded-2xl bg-black/60 border border-white/15 text-white"><ArrowLeft className="w-5 h-5" /></button>
          <div>
            <h2 className="text-xl font-black text-white">Build del matchup</h2>
            <p className="text-xs text-gray-400">La build más jugada para este héroe</p>
          </div>
        </div>
        <section className="relative overflow-hidden rounded-3xl border border-[#d6ad55]/30 bg-gradient-to-br from-[#1b1409] to-black min-h-[150px]">
          <img src={`${CDN}/heroes/renders/${heroKey}.png`} alt={name} className="absolute right-0 bottom-0 h-44 object-contain" loading="lazy" onError={(e) => { (e.target as HTMLImageElement).src = `${CDN}/heroes/${heroKey}.png`; }} />
          <div className="relative p-5"><div className="text-2xl font-black text-white">{name}</div>
          <div className="text-xs text-gray-300 font-mono mt-1">Win Rate {meta ? `${meta.wr.toFixed(1)}%` : '—'} · {meta ? fmtGames(meta.picks) : '—'} partidas · Tier {meta?.tier || '—'}</div></div>
        </section>
        <section className="space-y-3">
          <h3 className="text-lg font-black text-white">Enfrentando</h3>
          <p className="text-xs text-gray-400">Agrega los héroes enemigos para ver sus amenazas y tu win rate contra ellos.</p>
          {hardest.length > 0 && <><div className="text-[11px] font-black tracking-wider text-rose-400">HÉROES QUE MÁS CONTRARRESTAN A {name.toUpperCase()}</div>
          <div className="flex gap-2 flex-wrap">{hardest.map((m) => { const k2 = String(m.hero.name || '').replace(/^npc_dota_hero_/, ''); return (
            <button key={m.hero_id} onClick={() => setEnemies((prev) => prev.includes(m.hero_id) ? prev.filter((x) => x !== m.hero_id) : [...prev, m.hero_id])} className={`text-center rounded-xl border p-1 ${enemies.includes(m.hero_id) ? 'border-[#e8c15a] bg-[#d6ad55]/10' : 'border-white/10'}`}>
              <img src={`${CDN}/heroes/${k2}.png`} alt={m.hero.localized_name} className="w-14 aspect-[16/10] rounded-lg object-cover" loading="lazy" />
              <span className="block text-[10px] font-mono text-rose-400">{m.wr.toFixed(1)}%</span>
            </button>); })}</div></>}
          <select value="" onChange={(e) => { const id = Number(e.target.value); if (id && !enemies.includes(id)) setEnemies([...enemies, id]); }}
            className="w-full rounded-2xl bg-[#d6ad55] text-black font-black px-4 py-3.5 text-sm">
            <option value="">+ Elegir héroes enemigos</option>
            {Object.values(heroesDict).sort((a, b) => String(a.localized_name).localeCompare(String(b.localized_name))).map((h) => <option key={h.id} value={h.id}>{h.localized_name}</option>)}
          </select>
          {enemies.length > 0 && <div className="space-y-1.5">{enemies.map((id) => {
            const m = matchupRows.find((x) => x.hero_id === id);
            return <div key={id} className="flex items-center gap-2.5 rounded-xl bg-black/40 border border-white/10 px-3 py-2 text-sm">
              <span className="flex-1 font-bold text-white">{heroesDict[id]?.localized_name || id}</span>
              <span className={`font-mono font-bold ${m && m.wr >= 50 ? 'text-emerald-400' : 'text-rose-400'}`}>{m ? `${m.wr.toFixed(1)}% WR · ${m.games_played} partidas` : 'Sin datos'}</span>
              <button onClick={() => setEnemies(enemies.filter((x) => x !== id))} className="text-gray-400 font-black px-1" aria-label="Quitar">×</button>
            </div>;
          })}</div>}
        </section>
        {matchupBuild}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Cabecera héroe */}
      <section className="relative overflow-hidden rounded-3xl border border-[#d6ad55]/30 bg-gradient-to-b from-[#1b1409] via-black to-[#0a0908]">
        <img src={`${CDN}/heroes/renders/${heroKey}.png`} alt={name} className="absolute right-0 top-0 h-[300px] sm:h-[360px] object-contain pointer-events-none" loading="lazy"
          onError={(e) => { (e.target as HTMLImageElement).src = `${CDN}/heroes/${heroKey}.png`; }} />
        <div className="absolute inset-0 bg-gradient-to-t from-black via-black/30 to-transparent" />
        <div className="relative p-5 pt-4">
          <div className="flex justify-between">
            <button onClick={onBack} aria-label="Volver" className="p-2.5 rounded-2xl bg-black/60 border border-white/15 text-white"><ArrowLeft className="w-5 h-5" /></button>
            <button onClick={() => setShowCompare((v) => !v)} aria-label="Comparar héroe" className="p-2.5 rounded-2xl bg-black/60 border border-[#d6ad55]/40 text-[#e8c15a]"><ArrowLeftRight className="w-5 h-5" /></button>
          </div>
          <div className="mt-36 sm:mt-44">
            <div className="text-sm font-bold" style={{ color: attr.color }}>● {attr.label} · {hero.attack_type === 'Melee' ? 'Cuerpo a cuerpo' : 'A distancia'}</div>
            <h2 className="text-4xl font-black text-white mt-1">{name}</h2>
            <div className="flex flex-wrap items-center gap-1.5 mt-3">
              {(hero.roles || []).map((r: string) => <span key={r} className="px-2.5 py-1 rounded-full bg-white/10 text-xs font-semibold text-gray-200">{ROLE_ES[r] || r}</span>)}
              <span className="ml-auto text-xs text-gray-400 inline-flex items-center gap-1.5">Complejidad
                {[1, 2, 3].map((i) => <span key={i} className={`w-2 h-2 rounded-full ${i <= Math.min(3, Math.max(1, (hero.roles || []).length - 2)) ? 'bg-[#e8c15a]' : 'bg-white/20'}`} />)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2.5 mt-4">
              {[['Win Rate', meta ? `${meta.wr.toFixed(1)}%` : '—', 'text-emerald-400'], ['Partidas', meta ? fmtGames(meta.picks) : '—', 'text-white'], ['Tier meta', meta?.tier || '—', 'text-[#e8c15a]']].map(([l, v, c]) => (
                <div key={l} className="rounded-2xl bg-black/60 border border-[#d6ad55]/20 px-3.5 py-3">
                  <div className="text-[11px] text-gray-400">{l}</div><div className={`text-xl font-black font-mono ${c}`}>{v}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {showCompare && (
        <section className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/25 p-4 space-y-3">
          <h3 className="font-black text-white">Comparar héroe</h3>
          <select value={compareId} onChange={(e) => setCompareId(e.target.value ? Number(e.target.value) : '')} className="w-full rounded-xl bg-black border border-[#d6ad55]/30 text-white px-3 py-2.5 text-sm">
            <option value="">Elige un héroe…</option>
            {Object.values(heroesDict).sort((a, b) => String(a.localized_name).localeCompare(String(b.localized_name))).map((h) => <option key={h.id} value={h.id}>{h.localized_name}</option>)}
          </select>
          {compareHero && (
            <div className="grid grid-cols-2 gap-2.5 text-sm">
              {[[name, meta], [compareHero.localized_name, compareMeta]].map(([n, m]: any) => (
                <div key={n} className="rounded-2xl bg-black/40 border border-white/10 p-3">
                  <div className="font-black text-white">{n}</div>
                  <div className="text-gray-300 font-mono text-xs mt-1">WR {m ? `${m.wr.toFixed(1)}%` : '—'} · {m ? fmtGames(m.picks) : '—'} partidas · Tier {m?.tier || '—'}</div>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Píldoras */}
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label="Secciones del héroe">
        {([['bio', 'Bio'], ['stats', 'Stats'], ['skills', 'Skills'], ['matchups', 'Matchups']] as const).map(([v, l]) => (
          <button key={v} role="tab" aria-selected={tab === v} onClick={() => setTab(v)}
            className={`px-5 py-2.5 rounded-full text-sm font-black shrink-0 border ${tab === v ? 'bg-[#e8c15a] text-black border-[#e8c15a]' : 'bg-black/40 text-gray-200 border-white/20'}`}>{l}</button>
        ))}
      </div>

      {tab === 'bio' && (<>
        <section className="space-y-3">
          <h3 className="text-lg font-black text-white">Bio</h3>
          <div className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 p-5">
            <p className="text-[15px] leading-relaxed text-gray-100">
              {lore ? (showMore ? lore : `${lore.slice(0, 220)}${lore.length > 220 ? '…' : ''}`) : `${name} · ${attr.label} · ${hero.attack_type === 'Melee' ? 'Cuerpo a cuerpo' : 'A distancia'} · Roles: ${(hero.roles || []).map((r: string) => ROLE_ES[r] || r).join(', ') || '—'}.`}
            </p>
            {lore.length > 220 && <button onClick={() => setShowMore((v) => !v)} className="text-[#e8c15a] font-bold text-sm mt-3">{showMore ? 'Mostrar menos' : 'Mostrar más'}</button>}
          </div>
        </section>
        {baseStats}
        {watchOut}
        {skills}
      </>)}
      {tab === 'stats' && (<>{baseStats}{watchOut}{matchupBuild}</>)}
      {tab === 'skills' && (<>{skills}{talentTree}</>)}
      {tab === 'matchups' && (
        <section className="space-y-5">
          <div className="rounded-3xl bg-[#100d08] border border-[#d6ad55]/20 p-4 space-y-5">
            {matchupGrid('FUERTE CONTRA', strong, true)}
            {matchupGrid('SUFRIRÁ CONTRA', struggles, false)}
            {matchupRows.length === 0 && <p className="text-sm text-gray-400">Cargando matchups…</p>}
          </div>
          {matchupBuild}
        </section>
      )}

      {/* Botones inferiores */}
      <div className="sticky bottom-[76px] lg:bottom-4 z-30 flex gap-2.5">
        <button onClick={() => setShowCompare(true)} className="flex-1 px-4 py-3.5 rounded-2xl bg-[#1a1712] border border-[#d6ad55]/30 text-white font-black text-sm shadow-2xl">Comparar</button>
        <button onClick={() => setBuildView(true)}
          className="flex-[1.4] px-4 py-3.5 rounded-2xl bg-[#d6ad55] text-black font-black text-sm shadow-2xl">Armar este héroe</button>
      </div>
    </div>
  );
};
export default HeroVideoDetail;

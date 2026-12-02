// Lituanie — LMKL (Lietuvos moterų krepšinio lyga). Source : lmklyga.lt (robots.txt : tout est permis ; 2 s entre
// deux pages).
// - Calendrier : la page des résultats publie dans son code la liste structurée des matchs de la saison (journée,
//   date, heure, équipes, score, page du match). Elle mêle plusieurs divisions : seule la saison régulière (journée
//   1 et plus) est gardée, et seuls les matchs des clubs suivis sont retenus ensuite.
// - Box score et play-by-play : page du match (lmklyga.lt/matches/<id>/).
// - Vidéo : chaîne YouTube de la ligue (« LMKL: Domicile – Extérieur »), en pratique les matchs à domicile des
//   grands clubs ; retenue si les deux équipes sont dans le titre (domicile en premier) et qu'elle est publiée dans
//   les jours du match.
import * as ytapi from '../lib/ytapi.mjs';
import { fetchText } from '../lib/http.mjs';
import { norm } from '../lib/genius.mjs';

export const code = 'LTU';
export const name = 'LMKL';
const SITE = 'https://lmklyga.lt';
const CHANNEL = 'Lietuvos moterų krepšinio lyga';

// heure de Vilnius → instant UTC
function vilniusToUtc(ymd, hhmm) {
  const [y, m, d] = ymd.split('-').map(Number);
  const [hh, mm] = (hhmm || '12:00').split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const [h2, m2] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Vilnius', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(guess)).split(':').map(Number);
  const off = ((h2 * 60 + m2) - (hh * 60 + mm) + 1440) % 1440;
  return new Date(guess - (off > 720 ? off - 1440 : off) * 60000).toISOString();
}

export async function games() {
  const html = await fetchText(`${SITE}/lmkl-rezultatai/?fseason=2026&fstage=1`, { ttl: 600 });
  const seen = new Map();
  for (const m of html.matchAll(/\{"id":\d+,"season":2026,.*?"overview_url":"[^"]*"\}/g)) {
    let o;
    try { o = JSON.parse(m[0]); } catch { continue; }
    if (o.round_no > 0 && o.stage_type_id === 1) seen.set(o.id, o);
  }
  const out = [...seen.values()].map((o) => ({
    id: `LTU-${o.id}`,
    league: code,
    round: o.round_no,
    date: o.date_label,
    tipoff_utc: vilniusToUtc(o.date_label, o.time),
    home: { name: o.home_name, score: o.home_score },
    away: { name: o.away_name, score: o.away_score },
    played: o.home_score != null && !!o.is_result,
    venue: o.arena,
    links: { game: o.overview_url, pbp: o.overview_url },   // la page du match publie aussi le play-by-play (lu par l'outil)
  }));
  if (out.length < 60) throw new Error(`LMKL : seulement ${out.length} matchs lus (format de lmklyga.lt changé ?)`);
  return out;
}

const txt = (s) => String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
const made = (v) => { const m = /(\d+)\s*\/\s*(\d+)/.exec(v); return m ? [Number(m[1]), Number(m[2])] : [0, 0]; };
const minutes = (v) => { const m = /(\d+):(\d{2})/.exec(v); return m ? Math.round((Number(m[1]) + Number(m[2]) / 60) * 10) / 10 : 0; };

/** Box score de la page du match : deux tableaux (domicile puis extérieur), colonnes
 *  # · Žaidėjas · MIN · TŠK · MŽ · 2TŠK · 3TŠK · BM · AK (rebonds) · RP (passes) · PK (interceptions) · KL (pertes)
 *  · BL (contres) · BA · PF (fautes) · FD · +/- · EF. Le joueur titulaire porte une étoile. */
export async function boxscore(g) {
  const html = await fetchText(g.links.game, { ttl: g.played ? 30 * 86400 : 0 });
  const tables = html.split('<table').filter((t) => t.includes('class=player-name') && /TŠK/.test(t));
  if (tables.length < 2) return null;
  const teams = tables.slice(0, 2).map((t) => {
    const players = t.split('<tr>').slice(1).filter((r) => r.includes('class=player-name')).map((r) => {
      const c = [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((x) => txt(x[1]));
      const rawName = c[1] ?? '';
      const [fgm, fga] = made(c[4]); const [tpm, tpa] = made(c[6]); const [ftm, fta] = made(c[7]);
      const n = (i) => Number(String(c[i] ?? '').replace(/[^\d-]/g, '')) || 0;
      return {
        name: rawName.replace(/\*/g, '').trim(),
        number: c[0],
        starter: rawName.includes('*'),
        stats: { min: minutes(c[2]), pts: n(3), fgm, fga, tpm, tpa, ftm, fta, oreb: 0, dreb: 0, reb: n(8), ast: n(9),
          stl: n(10), to: n(11), blk: n(12), pf: n(14) },
      };
    });
    return { points: players.reduce((a, p) => a + p.stats.pts, 0), players };
  });
  return { teams };
}

/** Nom de la page (« Zoe Wadoux ») ↔ joueuse suivie : nom identique, ou même nom de famille et prénom qui commence par le sien. */
export function findPlayer(name, roster) {
  const w = norm(name).split(' ');
  return roster.find((p) => [p.name, ...(p.aliases ?? [])].some((n) => {
    const v = norm(n).split(' ');
    return norm(n) === norm(name) || (v.slice(1).join(' ') === w.slice(1).join(' ') && w[0].startsWith(v[0]));
  })) ?? null;
}

const GENERIC = new Set(['VILNIAUS', 'KAUNO', 'KLAIPEDOS', 'SIAULIU', 'ALYTAUS', 'RYGOS', 'LIEPOJOS', 'ROKISKIO', 'BC', 'KM']);
const words = (s) => norm(s).split(' ').filter((x) => x.length >= 3 && !GENERIC.has(x));
const mentions = (title, team) => { const t = new Set(words(title)); const w = words(team); return w.length && w.filter((x) => t.has(x)).length / w.length >= 0.5; };

function ageDays(text) {
  const m = /(\d+)\s*(mo|months?|y|yrs?|years?|w|wks?|weeks?|d|days?|h|hrs?|hours?|min|minutes?)\s+ago/i.exec(text ?? '');
  if (!m) return null;
  const u = m[2].toLowerCase();
  const per = /^mo/.test(u) ? 30 : /^y/.test(u) ? 365 : /^w/.test(u) ? 7 : /^d/.test(u) ? 1 : /^h/.test(u) ? 1 / 24 : 1 / 1440;
  return { min: Number(m[1]) * per, max: (Number(m[1]) + 1) * per };
}

export async function video(g) {
  const query = `LMKL ${g.home.name} ${g.away.name}`;
  const viaApi = ytapi.hasApi();   // API YouTube : vidéos de la chaîne LMKL des 10 derniers jours
  const html = viaApi ? '' : await fetchText(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
    ttl: 300, headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en;q=0.8', Cookie: 'CONSENT=YES+1; SOCS=CAI' },
  });
  const m = viaApi ? null : /var ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  if (!m && !viaApi) return null;
  const vids = viaApi
    ? (await ytapi.channelVideos('UCabAC2dAifpseXOnwiHq6Bw', `${new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10)}T00:00:00Z`))
      .map((v) => ({ ...v, channel: CHANNEL, age: { min: v.age_days, max: v.age_days } }))
    : [];
  const walk = (o) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    const v = o.videoRenderer;
    if (v) {
      const len = v.lengthText?.simpleText ?? '';
      vids.push({ id: v.videoId, title: (v.title?.runs ?? []).map((r) => r.text).join(''), channel: v.ownerText?.runs?.[0]?.text ?? '',
        duration_s: /^\d+(:\d{2}){1,2}$/.test(len) ? len.split(':').reduce((a, x) => a * 60 + Number(x), 0) : null,
        age: ageDays(v.publishedTimeText?.simpleText) });
    }
    Object.values(o).forEach(walk);
  };
  if (m) walk(JSON.parse(m[1]));
  const since = (Date.now() - Date.parse(`${g.date}T12:00:00Z`)) / 86400000;
  const hit = vids.find((v) => {
    if (v.channel !== CHANNEL || !(v.duration_s >= 45 * 60) || !/^LMKL:/i.test(v.title)) return false;
    if (!v.age || v.age.max < since - 1 || v.age.min > since + 0.5) return false;
    const teams = norm(v.title.replace(/^LMKL:/i, ''));
    if (!mentions(teams, g.home.name) || !mentions(teams, g.away.name)) return false;
    return teams.indexOf(words(g.home.name)[0]) < teams.indexOf(words(g.away.name)[0]);
  });
  return hit ? { url: `https://www.youtube.com/watch?v=${hit.id}`, kind: 'full', title: hit.title, channel: 'LMKL (YouTube)' } : null;
}

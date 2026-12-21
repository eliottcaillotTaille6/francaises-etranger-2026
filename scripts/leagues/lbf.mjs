// Italie — Serie A1 (Lega Basket Femminile). Source : legabasketfemminile.it (robots.txt : les pages des équipes et
// des joueuses sont interdites aux robots d'IA, celles du championnat sont permises ; seules ces dernières sont lues,
// 2 s entre deux pages).
// - Calendrier : une page par journée (/it/serie-a1/2026-27/<N>-giornata). La page publie dans son code la liste
//   structurée des matchs : date, équipes, score, numéro FIBA LiveStats.
// - Feuilles de match : FIBA LiveStats (code LBF), comme en Tchéquie et en Turquie.
// - Vidéo : matchs complets payants (Flima) ; résumé publié par le club de la Française sur YouTube.
import { fetchText } from '../lib/http.mjs';
import * as ytapi from '../lib/ytapi.mjs';
import { sheetUrl, norm } from '../lib/genius.mjs';
import { channelVideos } from './zbl.mjs';

export const code = 'ITA';
export const name = 'Serie A1';
const SITE = 'https://www.legabasketfemminile.it';
const SEASON = '2026-27';
const ROUNDS = 22;   // 12 équipes, aller-retour

const romeDate = (iso) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Rome' }).format(new Date(iso));

/** Matchs d'une journée, lus dans les données structurées de la page. */
export function parseRound(html) {
  for (const m of html.matchAll(/<script type="application\/json"[^>]*>([\s\S]*?)<\/script>/g)) {
    let b;
    try { b = JSON.parse(JSON.parse(m[1]).body); } catch { continue; }
    if (!Array.isArray(b?.matches) || !b.round) continue;
    return b.matches.map((x) => {
      const played = x.status === 'final' && x.home_points != null && x.away_points != null;
      const genius = Number(x.genius_id) || null;
      return {
        id: `ITA-${x.id.slice(0, 8)}`,
        league: code,
        round: x.round.number,
        date: romeDate(x.start_at),
        tipoff_utc: x.start_at,
        home: { name: x.home.name, score: played ? x.home_points : null },
        away: { name: x.away.name, score: played ? x.away_points : null },
        played,
        genius_id: genius,
        genius_code: 'LBF',
        links: { game: `${SITE}/it/serie-a1/${SEASON}/${x.slug}`, ...(genius ? { livestats: sheetUrl('LBF', genius) } : {}) },
      };
    });
  }
  return [];
}

export async function games() {
  const all = [];
  for (let k = 1; k <= ROUNDS; k++) {
    all.push(...parseRound(await fetchText(`${SITE}/it/serie-a1/${SEASON}/${k}-giornata`, { ttl: 600 })));
  }
  if (all.length < ROUNDS * 5) throw new Error(`Serie A1 : seulement ${all.length} matchs lus (format de legabasketfemminile.it changé ?)`);
  return all;
}

// Résumés publiés par le club de la Française (jamais ceux de l'adversaire). Chaîne vérifiée le 21/12/2026 : la Reyer
// publie « LBF 26/27 | <équipe> - <équipe> | HIGHLIGHTS » ; ses matchs masculins (LBA, EuroCup) sont sur la même
// chaîne, et ceux d'EuroCup Women portent un autre début de titre.
const CLUB_CHANNELS = {
  'Umana Reyer Venezia': { channel: 'channel/UC-Z6sKTKSSpCCFgvQ06kH0A', id: 'UC-Z6sKTKSSpCCFgvQ06kH0A', title: /^LBF\b.*HIGHLIGHTS/i },
};
const GENERIC = new Set(['BASKET', 'SAN', 'BCC', 'UMANA', 'REYER', 'VENEZIA', 'LADIES', 'HIGHLIGHTS', 'LBF']);
const words = (s) => norm(s).split(' ').filter((w) => w.length >= 3 && !GENERIC.has(w));
const mentions = (title, team) => { const t = new Set(words(title)); return words(team).some((x) => t.has(x)); };

export async function highlights(g) {
  const since = (Date.now() - Date.parse(`${g.date}T12:00:00Z`)) / 86400000;
  for (const club of [g.home.name, g.away.name].filter((t) => CLUB_CHANNELS[t])) {
    const { channel, id, title } = CLUB_CHANNELS[club];
    const opponent = club === g.home.name ? g.away.name : g.home.name;
    const vids = ytapi.hasApi()   // API YouTube : vidéos du club des 10 derniers jours
      ? (await ytapi.channelVideos(id, `${new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10)}T00:00:00Z`))
        .map((v) => ({ ...v, age: { min: v.age_days, max: v.age_days } }))
      : await channelVideos(channel);
    const hit = vids.find((v) => title.test(v.title) && mentions(v.title, opponent)
      && v.age && v.age.max >= since - 1 && v.age.min <= since + 1);
    if (hit) return { url: `https://www.youtube.com/watch?v=${hit.id}`, kind: 'highlights', title: hit.title, channel: `${club} (YouTube)` };
  }
  return null;
}

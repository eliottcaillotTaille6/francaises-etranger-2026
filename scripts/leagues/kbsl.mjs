// Turquie — Halkbank Kadınlar Basketbol Süper Ligi.
// Le site de la fédération (tbf.org.tr) est protégé contre les robots : on ne le lit pas.
// - Calendrier : data/kbsl-schedule.json, tiré de l'export Excel du calendrier fait par l'éditeur.
// - Feuilles de match : data/tbf-ids.json (code du match → numéro FIBA LiveStats), voir scripts/tbf-ids.mjs.
// - Vidéo : chaînes YouTube de la fédération (TBF) et de HT Spor (matchs diffusés par HT Spor), recherche par titre :
//   les deux équipes (domicile en premier), la compétition, la journée pour TBF, et publiée dans les jours du match.
import fs from 'node:fs';
import { fetchText } from '../lib/http.mjs';
import * as ytapi from '../lib/ytapi.mjs';

const CHANNEL_IDS = { TBF: 'UC0BH4JA92bO7AOtqOWBNqdg', 'HT Spor': 'UCK3mI2lsk3LSo8PBUc8JTSw' };   // API YouTube
import { sheetUrl, norm } from '../lib/genius.mjs';

export const code = 'TUR';
export const name = 'Kadınlar Basketbol Süper Ligi';

const GENERIC = new Set(['BASKETBOL', 'SPOR', 'KULUBU', 'BELEDIYESPOR', 'BELEDIYESI', 'BASKET', 'SK', 'BK']);
const words = (s) => norm(s).split(' ').filter((w) => w.length >= 3 && !GENERIC.has(w));
const mentions = (title, team) => { const t = new Set(words(title)); const w = words(team); return w.length && w.filter((x) => t.has(x)).length / w.length >= 0.5; };

export async function games() {
  const schedule = JSON.parse(fs.readFileSync('data/kbsl-schedule.json', 'utf8')).games;
  const ids = fs.existsSync('data/tbf-ids.json') ? JSON.parse(fs.readFileSync('data/tbf-ids.json', 'utf8')) : {};
  return schedule.map((g) => {
    const [hh, mm] = g.time_local.split(':').map(Number);
    const genius = ids[g.code] ?? null;
    return {
      id: `TUR-${g.code}`,
      league: code,
      round: g.round,
      date: g.date,
      // heure de Türkiye (UTC+3 toute l'année)
      tipoff_utc: new Date(Date.parse(`${g.date}T00:00:00Z`) + ((hh * 60 + mm) - 180) * 60000).toISOString(),
      home: { name: g.home, score: g.home_score },
      away: { name: g.away, score: g.away_score },
      played: g.home_score != null,
      genius_id: genius,
      genius_code: 'TBF',
      tv: g.tv,
      venue: g.venue,
      links: genius ? { livestats: sheetUrl('TBF', genius) } : {},
    };
  });
}

// « Streamed 2 days ago », « 3 weeks ago » → âge en jours, sous forme d'intervalle (YouTube arrondit)
function ageDays(text) {
  // formes longues (« 3 weeks ago ») et abrégées (« 2w ago », « 9mo ago », « 2h ago »)
  const m = /(\d+)\s*(mo|months?|y|yrs?|years?|w|wks?|weeks?|d|days?|h|hrs?|hours?|min|minutes?)\s+ago/i.exec(text ?? '');
  if (!m) return null;
  const u = m[2].toLowerCase();
  const per = /^mo/.test(u) ? 30 : /^y/.test(u) ? 365 : /^w/.test(u) ? 7 : /^d/.test(u) ? 1 : /^h/.test(u) ? 1 / 24 : 1 / 1440;
  return { min: Number(m[1]) * per, max: (Number(m[1]) + 1) * per };
}

function results(html) {
  const m = /var ytInitialData = (\{.*?\});<\/script>/s.exec(html);
  if (!m) return [];
  const out = [];
  const walk = (o) => {
    if (Array.isArray(o)) return o.forEach(walk);
    if (!o || typeof o !== 'object') return;
    const v = o.videoRenderer;
    if (v) {
      const len = v.lengthText?.simpleText ?? '';
      out.push({
        id: v.videoId,
        title: (v.title?.runs ?? []).map((r) => r.text).join(''),
        channel: v.ownerText?.runs?.[0]?.text ?? '',
        duration_s: /^\d+(:\d{2}){1,2}$/.test(len) ? len.split(':').reduce((a, x) => a * 60 + Number(x), 0) : null,
        age: ageDays(v.publishedTimeText?.simpleText),
      });
    }
    Object.values(o).forEach(walk);
  };
  walk(JSON.parse(m[1]));
  return out;
}

export async function video(g) {
  const query = `${g.home.name} ${g.away.name} Kadınlar Basketbol Süper Ligi ${g.round}.Hafta`;
  // API YouTube : vidéos des chaînes TBF et HT Spor des 10 derniers jours (titres complets, durées exactes)
  const viaApi = ytapi.hasApi();
  const html = viaApi ? '' : await fetchText(`https://www.youtube.com/results?search_query=${encodeURIComponent(query)}`, {
    ttl: 300, headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en;q=0.8', Cookie: 'CONSENT=YES+1; SOCS=CAI' },
  });
  // publiée entre le jour du match et 3 jours après (le même « A - B » existe aussi la saison précédente)
  const since = (Date.now() - Date.parse(`${g.date}T12:00:00Z`)) / 86400000;
  const fresh = (v) => v.age && v.age.max >= since - 1 && v.age.min <= since + 0.5;
  const ok = (v) => {
    if (!(v.duration_s >= 45 * 60) || !fresh(v)) return false;
    let teamsPart;
    if (v.channel === 'TBF') {
      // titres en turc (« … Halkbank Kadınlar Basketbol Süper Ligi 8.Hafta ») ou en anglais
      // (« … - Halkbank Women's Basketball Super League Week 7 »)
      if (!/Kad[ıi]nlar Basketbol S[üu]per Ligi|Women'?s Basketball Super League/i.test(v.title)) return false;
      if (!new RegExp(`\\b(${g.round}\\.\\s*Hafta|Week\\s*${g.round})\\b`, 'i').test(v.title)) return false;
      teamsPart = v.title.split(/Halkbank|Kad[ıi]nlar|Women'?s/i)[0];
    } else if (v.channel === 'HT Spor') {
      // matchs diffusés par HT Spor : « Fenerbahçe Tarfin - Emlak Konut | Halkbank Kadınlar Basketbol Süper Ligi »
      if (!/\|\s*Halkbank Kad[ıi]nlar Basketbol S[üu]per Ligi\s*$/i.test(v.title)) return false;
      teamsPart = v.title.split('|')[0];
    } else return false;
    const teams = norm(teamsPart);   // « Domicile - Extérieur »
    if (!mentions(teams, g.home.name) || !mentions(teams, g.away.name)) return false;
    return teams.indexOf(words(g.home.name)[0]) < teams.indexOf(words(g.away.name)[0]);   // domicile cité en premier
  };
  // titres longs coupés dans les résultats (« …Super Lea... ») : titre complet lu sur la page de la vidéo
  const full = async (v) => {
    if (!/\.\.\.$|…$/.test(v.title)) return v;
    const page = await fetchText(`https://www.youtube.com/watch?v=${v.id}`, { ttl: 7 * 86400, headers: { 'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'en-US,en;q=0.8', Cookie: 'CONSENT=YES+1; SOCS=CAI' } });
    const t = /<meta name="title" content="([^"]+)"/.exec(page)?.[1];
    return t ? { ...v, title: t.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"') } : v;
  };
  let hit = null;
  if (viaApi) {
    const since = `${new Date(Date.now() - 10 * 86400000).toISOString().slice(0, 10)}T00:00:00Z`;
    for (const [channel, id] of Object.entries(CHANNEL_IDS)) {
      for (const v of await ytapi.channelVideos(id, since)) {
        const c = { ...v, channel, age: { min: v.age_days, max: v.age_days } };
        if (ok(c)) { hit = c; break; }
      }
      if (hit) break;
    }
    return hit ? { url: `https://www.youtube.com/watch?v=${hit.id}`, kind: 'full', title: hit.title, channel: `${hit.channel} (YouTube)` } : null;
  }
  for (const v of results(html).slice(0, 8)) {
    if (!['TBF', 'HT Spor'].includes(v.channel)) continue;
    const c = await full(v);
    if (ok(c)) { hit = c; break; }
  }
  return hit ? { url: `https://www.youtube.com/watch?v=${hit.id}`, kind: 'full', title: hit.title, channel: `${hit.channel} (YouTube)` } : null;
}

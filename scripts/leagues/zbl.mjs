// Tchéquie — Chance ŽBL. Calendrier : zbl.basketball/zapasy?k=<journée> (robots.txt : 100 requêtes / 15 min,
// d'où 10 s entre deux pages, voir lib/http.mjs). Chaque ligne donne la date, les équipes, le score, le lien FIBA
// LiveStats (CBFFE) et le lecteur tvcom.cz du match. Vidéo : l'API publique du lecteur tvcom (celle que la page du
// lecteur appelle) donne le flux du match, en accès libre une fois diffusé (« archive »).
import { fetchText, fetchJSON } from '../lib/http.mjs';
import { sheetUrl } from '../lib/genius.mjs';

export const code = 'CZE';
export const name = 'Chance ŽBL';
const ROUNDS = 18;
const SITE = 'https://zbl.basketball';

const decode = (s) => String(s ?? '').replace(/&amp;/g, '&').replace(/&#039;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

// heure de Prague → instant UTC
function pragueToUtc(y, m, d, hh, mm) {
  const guess = Date.UTC(y, m - 1, d, hh, mm);
  const [h2, m2] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Prague', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(new Date(guess)).split(':').map(Number);
  const off = ((h2 * 60 + m2) - (hh * 60 + mm) + 1440) % 1440;
  return new Date(guess - (off > 720 ? off - 1440 : off) * 60000).toISOString();
}

function parseRound(html, round) {
  const out = [];
  for (const row of html.split('<tr>').slice(1)) {
    const id = /href="\/zapas\/(\d+)/.exec(row)?.[1];
    const dt = /data-sort="(\d{4})-(\d{2})-(\d{2})-(\d{2})-(\d{2})"/.exec(row);
    if (!id || !dt) continue;
    const teams = [...row.matchAll(/<div class="text-nowrap[^"]*">([^<]+)<\/div>/g)].map((m) => decode(m[1]));
    if (teams.length < 2) continue;
    const sc = /<a href="\/zapas\/\d+#tab-pane-one"[^>]*>\s*<div class="font-weight-bold">\s*(\d+)\s*<\/div>\s*(\d+)\s*<\/a>/.exec(row);
    const [y, mo, d, hh, mi] = dt.slice(1).map(Number);
    const genius = /fibalivestats\.com\/webcast\/CBFFE\/(\d+)/.exec(row)?.[1] ?? null;
    out.push({
      id: `CZE-${id}`,
      league: code,
      round,
      date: `${dt[1]}-${dt[2]}-${dt[3]}`,
      tipoff_utc: pragueToUtc(y, mo, d, hh, mi),
      home: { name: teams[0], score: sc ? Number(sc[1]) : null },
      away: { name: teams[1], score: sc ? Number(sc[2]) : null },
      played: !!sc,
      genius_id: genius ? Number(genius) : null,
      genius_code: 'CBFFE',
      tvcom: /embed\.tvcom\.cz\/([0-9a-f-]{36})/.exec(row)?.[1] ?? null,
      links: { game: `${SITE}/zapas/${id}`, ...(genius ? { livestats: sheetUrl('CBFFE', genius) } : {}) },
    });
  }
  return out;
}

export async function games() {
  const all = [];
  for (let k = 1; k <= ROUNDS; k++) {
    const html = await fetchText(`${SITE}/zapasy?d_od=&d_do=&k=${k}`, { ttl: 6 * 3600 });
    all.push(...parseRound(html, k));
  }
  if (all.length < ROUNDS * 4) throw new Error(`ŽBL : seulement ${all.length} matchs lus (format de zbl.basketball changé ?)`);
  return all;
}

/** Match complet sur tvcom.cz : flux du lecteur, une fois le match en archive. */
export async function video(g) {
  if (!g.tvcom) return null;
  const d = await fetchJSON(`https://hybrid.tvcom.cz/Api3/embed/${g.tvcom}`, { ttl: 6 * 3600, headers: { Origin: 'http://embed.tvcom.cz' } });
  const stream = JSON.stringify(d.stream ?? '').match(/https:[^"]+?playlist\.m3u8/)?.[0]?.replace(/\\\//g, '/');
  if (d.state !== 'archive' || !d.playable || d.restricted || !stream) return null;
  return { url: stream, kind: 'full', title: d.title, page: `http://embed.tvcom.cz/${g.tvcom}/`, channel: 'tvcom.cz' };
}

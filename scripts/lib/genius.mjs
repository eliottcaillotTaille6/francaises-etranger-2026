// Feuilles de match FIBA LiveStats (Genius Sports) : box score de chaque joueuse.
import { fetchJSON } from './http.mjs';

export const LIVESTATS = 'https://fibalivestats.dcd.shared.geniussports.com';
export const sheetUrl = (code, id) => `${LIVESTATS}/u/${code}/${id}/`;

export const norm = (s) => String(s ?? '').replace(/İ/g, 'I').replace(/ı/g, 'i').normalize('NFD')
  .replace(/[̀-ͯ]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim();

const STAT = {
  min: 'sMinutes', pts: 'sPoints', fgm: 'sFieldGoalsMade', fga: 'sFieldGoalsAttempted', tpm: 'sThreePointersMade',
  tpa: 'sThreePointersAttempted', ftm: 'sFreeThrowsMade', fta: 'sFreeThrowsAttempted', oreb: 'sReboundsOffensive',
  dreb: 'sReboundsDefensive', reb: 'sReboundsTotal', ast: 'sAssists', stl: 'sSteals', blk: 'sBlocks', to: 'sTurnovers',
  pf: 'sFoulsPersonal',
};
const minutes = (v) => {
  const m = /^(\d+):(\d{2})$/.exec(String(v ?? ''));
  return m ? Number(m[1]) + Number(m[2]) / 60 : Number(v) || 0;
};

/** Feuille FIBA LiveStats ; null si pas encore publiée. Les feuilles des matchs terminés sont gardées 30 jours. */
export async function sheet(id, { final = false } = {}) {
  try {
    return await fetchJSON(`${LIVESTATS}/data/${id}/data.json`, { ttl: final ? 30 * 86400 : 0, retries: 2 });
  } catch {
    return null;
  }
}

/** Points de chaque équipe d'après les joueuses (contrôle avec le score officiel). */
export const teamPoints = (d, tno) => Object.values(d?.tm?.[tno]?.pl ?? {}).reduce((a, p) => a + (Number(p.sPoints) || 0), 0);

/**
 * Lignes des joueuses suivies dans une feuille. players : [{ id, name, aliases? }] du championnat.
 * Une joueuse est reconnue si son prénom et son nom (sans accents) sont ceux de la feuille, dans un sens ou dans l'autre.
 */
export function playerLines(d, players, sides = { 1: 'home', 2: 'away' }) {
  const out = {};
  for (const tno of ['1', '2']) {
    for (const p of Object.values(d?.tm?.[tno]?.pl ?? {})) {
      const full = norm(`${p.firstName ?? ''} ${p.familyName ?? ''}`);
      const inter = norm(`${p.internationalFirstName ?? ''} ${p.internationalFamilyName ?? ''}`);
      const rev = norm(`${p.familyName ?? ''} ${p.firstName ?? ''}`);
      // nom identique, ou même nom de famille avec un prénom qui commence par le nôtre (deuxième prénom sur la
      // feuille : « Tima Bintou Pouye », « Marine Lucie Fauthoux »)
      const fam = norm(p.familyName), first = norm(p.firstName).split(' ')[0];
      const same = (n) => {
        const w = norm(n).split(' ');
        return [full, inter, rev].includes(norm(n)) || (fam === w.slice(1).join(' ') && first === w[0]);
      };
      const who = players.find((x) => [x.name, ...(x.aliases ?? [])].some(same));
      if (!who) continue;
      const s = Object.fromEntries(Object.entries(STAT).map(([k, f]) => [k, k === 'min' ? Math.round(minutes(p[f]) * 10) / 10 : Number(p[f]) || 0]));
      const played = s.min > 0 || s.pts > 0 || s.reb > 0 || s.fga > 0 || s.fta > 0;
      out[who.id] = {
        player_id: who.id,
        team: d.tm[tno].name,
        side: sides[tno],
        jersey: String(p.shirtNumber ?? ''),
        starter: !!Number(p.starter),
        status: played ? 'played' : 'dnp',
        stats: played ? s : null,
      };
    }
  }
  return out;
}

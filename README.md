# Les Françaises à l'étranger

Site statique, sur le modèle des sites des Françaises (NCAA, coupes d'Europe, LFB), qui suit dans leur **championnat
national** les Françaises de coupe d'Europe qui jouent à l'étranger (saison 2026-27). Contour vert à 14 points ou en
double-double, bouton Clipper vers l'outil de clipping du Mac.

## Joueuses

`data/players.json` (19 joueuses). Liste tirée du site Europe (club hors de France), réduite à la demande de l'éditeur
(Turquie, Espagne, Tchéquie, Grèce, plus Zoé Wadoux en Lituanie et Alexia Chery en Italie), plus Aminata Gueye (USK
Praha, arrivée à l'été 2026). `aliases` : autres noms sous lesquels une joueuse figure sur les feuilles (« Mamignan
Touré » pour Migna Touré). Une joueuse est reconnue sur une feuille par son nom complet, ou par son nom de famille et un
prénom qui commence par le sien (deuxième prénom : « Tima Bintou Pouye »).

## Championnats en place (`scripts/leagues/`)

| Championnat | Calendrier | Feuilles de match | Vidéo (Clipper) |
|---|---|---|---|
| **Tchéquie**, Chance ŽBL (`zbl.mjs`) | zbl.basketball, liste par journée (`/zapasy?k=N`) | FIBA LiveStats (CBFFE), lien sur chaque ligne du calendrier | tvcom.cz : flux du lecteur une fois le match en archive (accès libre, après les publicités) ; préréglage `zbl` |
| **Lituanie**, LMKL (`lmkl.mjs`) | lmklyga.lt : la page des résultats publie la liste structurée des matchs | page du match (box score + play-by-play lu par l'outil, source `lmkl`) | chaîne YouTube de la ligue (matchs à domicile des grands clubs) ; préréglage `lmkl` |
| **Espagne**, LF Endesa (`feb.mjs`) | baloncestoenvivo.feb.es (calendrier) | page du match FEB (box score) | aucune : diffusion Movistar Plus+ (payant) ; pas de Clipper |
| **Turquie**, KBSL (`kbsl.mjs`) | `data/kbsl-schedule.json`, export Excel du calendrier fait par l'éditeur sur tbf.org.tr | FIBA LiveStats (TBF) : numéros dans `data/tbf-ids.json` | YouTube : chaîne TBF (titre avec la journée) ou HT Spor (matchs diffusés par HT Spor), publiée dans les jours du match ; préréglage `kbsl` (TBF TV ou HT Spor) |
| **Italie**, Serie A1 (`lbf.mjs`) | legabasketfemminile.it, une page par journée (jamais les pages équipes et joueuses, interdites aux robots) | FIBA LiveStats (LBF), numéro publié sur la page de la journée | matchs complets payants (Flima) ; résumé « LBF … HIGHLIGHTS » de la chaîne YouTube de la Reyer Venezia (le Clipper ne retrouve que les paniers montrés) |

Chaque match des clubs des joueuses n'est publié que si les points des joueuses de chaque équipe égalent le score
officiel (et celui de la feuille) ; sinon il est listé dans `data/missing-games.md`. Joueuse du club absente de la
feuille : « absente de la feuille de match » (en Turquie, le nombre d'étrangères par match est limité).

### Turquie : numéros des feuilles

Le site de la fédération turque est protégé contre les robots : aucun script ne le lit. La page d'un match par journée
est ouverte dans un navigateur, à la main ou par Claude (accord de l'éditeur, 30/12/2026 : une ou deux pages quand c'est
nécessaire, jamais en automatique, arrêt si une vérification s'affiche) ; le numéro FIBA LiveStats (`genuisId`) qu'elle
contient va dans `config/tbf-seeds.json`, puis `node scripts/tbf-ids.mjs` relie les matchs voisins de la même journée,
chacun vérifié avec le calendrier officiel (équipe à domicile, équipe à l'extérieur, score). `team_aliases` : noms qui
diffèrent entre FIBA LiveStats et le calendrier (« MELİKGAZİ KAYSERİ BASKETBOL » = « MELİKGAZİ BASKETBOL »).
Une feuille déjà jouée alors que le match du calendrier est à venir vient d'une autre compétition entre les mêmes clubs
(réserves, jeunes) : elle est écartée et son numéro gardé dans `_ecartees` (`data/tbf-ids.json`).
Au 21/11/2026 : journées 1, 5, 6, 7 complètes, J4 et J8 en partie ; J2 et J3 attendent une page.

### Tchéquie : politesse

robots.txt de zbl.basketball : 100 requêtes par 15 min au plus ; 10 s entre deux pages (`scripts/lib/http.mjs`).
Une mise à jour lit les 18 pages du calendrier (3 min), en cache 6 h.

## À venir

Grèce (source à trouver).

## Mises à jour

Dimanche à 23 h et lundi à 8 h (heure de Paris), après les matchs du week-end. C'est le Mac de l'éditeur qui les lance
(agent `com.clipspaniers.prefetch-etranger` de l'outil de clipping) : il déclenche l'Action, attend la publication,
télécharge les matchs complets où une ligne est encadrée (14 points ou double-double) et lance leur analyse avec le
préréglage du championnat (ŽBL, KBSL TBF TV / HT Spor, LMKL). Les horaires GitHub de `.github/workflows/update.yml`
restent en secours.

## Commandes

```bash
node scripts/update.mjs                # tous les championnats ; --league CZE pour un seul
node scripts/tbf-ids.mjs               # Turquie : relie les feuilles à partir de config/tbf-seeds.json
node scripts/build-site.mjs            # assemble le site dans _site/
PORT=4324 node scripts/serve.mjs       # site local
```

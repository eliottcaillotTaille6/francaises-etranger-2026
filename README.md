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
| **Turquie**, KBSL (`kbsl.mjs`) | `data/kbsl-schedule.json`, export Excel du calendrier fait par l'éditeur sur tbf.org.tr | FIBA LiveStats (TBF) : numéros dans `data/tbf-ids.json` | YouTube : chaîne TBF (titre avec la journée) ou HT Spor (matchs diffusés par HT Spor), publiée dans les jours du match ; préréglage `kbsl` (TBF TV ou HT Spor) |

Chaque match des clubs des joueuses n'est publié que si les points des joueuses de chaque équipe égalent le score
officiel (et celui de la feuille) ; sinon il est listé dans `data/missing-games.md`. Joueuse du club absente de la
feuille : « absente de la feuille de match » (en Turquie, le nombre d'étrangères par match est limité).

### Turquie : numéros des feuilles

Le site de la fédération turque est protégé contre les robots : il n'est jamais lu. L'éditeur y enregistre, dans son
navigateur, la page d'un match (Fichier → Enregistrer la page sous…) ; le numéro FIBA LiveStats (`genuisId`) qu'elle
contient va dans `config/tbf-seeds.json`, puis `node scripts/tbf-ids.mjs` relie les matchs voisins de la même journée,
chacun vérifié avec le calendrier officiel (équipe à domicile, équipe à l'extérieur, score). `team_aliases` : noms qui
diffèrent entre FIBA LiveStats et le calendrier (« MELİKGAZİ KAYSERİ BASKETBOL » = « MELİKGAZİ BASKETBOL »).
Au 21/11/2026 : journées 1, 5, 6, 7 complètes, J4 et J8 en partie ; J2 et J3 attendent une page.

### Tchéquie : politesse

robots.txt de zbl.basketball : 100 requêtes par 15 min au plus ; 10 s entre deux pages (`scripts/lib/http.mjs`).
Une mise à jour lit les 18 pages du calendrier (3 min), en cache 6 h.

## À venir

Espagne (FEB, feuilles de match lisibles, matchs complets sur la chaîne YouTube « Baloncesto España »), Lituanie
(lmklyga.lt, chaîne YouTube de la ligue), Italie (FIBA LiveStats, vidéo payante sur Flima : pas de Clipper), Grèce
(source à trouver).

## Commandes

```bash
node scripts/update.mjs                # tous les championnats ; --league CZE pour un seul
node scripts/tbf-ids.mjs               # Turquie : relie les feuilles à partir de config/tbf-seeds.json
node scripts/build-site.mjs            # assemble le site dans _site/
PORT=4324 node scripts/serve.mjs       # site local
```

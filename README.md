# Écart au vote national — Présidentielle 2022 (1er tour)

Page web interactive : une carte choroplèthe par **commune de France métropolitaine**
montrant l'**écart absolu** entre le score de chaque candidat dans la commune et son
**score national**, ainsi qu'un **écart global** de représentativité (distance du profil
des 12 candidats à la moyenne nationale).

![aperçu](shot_default.png)
![écart global](shot_global.png)

## Utilisation

Ouvrez simplement `index.html` dans un navigateur récent (double‑clic).

- La page fonctionne **hors ligne** : les données et la bibliothèque cartographique
  sont embarquées dans le dossier.
- Aucun serveur n'est nécessaire. Si vous préférez en servir un :
  `python3 -m http.server` puis <http://localhost:8000/>.

### Contrôles

| Contrôle | Effet |
|---|---|
| **Candidat** | sélectionne l'un des 12 candidats ; la carte, la légende et les statistiques se mettent à jour. |
| **Mesure → Écart absolu** | colorie les communes selon `\|score commune − score national\|`. |
| **Mesure → Écart signé** | échelle divergente : bleu = sous le score national, rouge = au‑dessus. |
| **Mesure → Écart global** | colorie chaque commune selon sa distance au **profil national** sur les 12 candidats, `√(Σ (score commune − score national)²)`. Revient à choisir « Aucun candidat ». |
| **Référence nationale** | `France entière` (résultats officiels) ou `Métropole + OM` (agrégat du jeu de données). |
| **Menu ‹ / ☰** | replie / déplie le panneau des réglages. |
| **Stats › / 📊** | replie / déplie le panneau de statistiques (histogramme, classement). |
| **Survol d'une commune** (souris) | infobulle avec le détail de la commune. |
| **Clic / appui sur une commune** | **épingle une fiche** (nom, département, exprimés, scores) posée **à côté de la commune**, au milieu de la carte ; elle suit la commune quand vous déplacez ou zoomez, choisit le côté où elle ne rogne rien ni ne recouvre la commune, et reste affichée jusqu'à ce que vous la fermiez (✕ ou `Échap`). Sur mobile, elle s'affiche en bas de l'écran. La commune est cerclée de bleu sur la carte ; la loupe de la fiche zoome dessus. Indispensable en tactile, où il n'y a pas de survol. |
| **Aucun candidat (vue globale)** | **sélectionné par défaut à l'ouverture** ; première puce de la liste, ne sélectionne personne. La carte montre alors l'**écart global**, et l'infobulle comme la fiche affichent **les 12 candidats d'un coup** : score dans la commune, score national et écart, triés par score communal. Équivalent du mode « Écart global ». Choisir un candidat (ou « Écart absolu / signé ») revient à la vue par candidat. |
| **Zoom +/− et 🏠** | toujours dans le coin inférieur gauche. |
| **Commune** (champ de recherche, sous « Référence nationale ») | tapez **au moins 3 lettres** : une liste déroulante propose les communes (insensible aux accents, aux tirets et à la casse ; département et nombre d'exprimés pour distinguer les homonymes). Choisissez avec la souris, le doigt ou le clavier (`↑` `↓` `Entrée`, `Échap` ferme la liste). La commune est alors **épinglée et centrée sur la carte**, dans la zone laissée libre par les panneaux et par la fiche, **avec le filtre en cours** (un candidat, ou « Aucun candidat »). |
| **Bouton ◎ à côté du champ** | recentre la carte sur la commune choisie ; sans commune choisie, prend le premier résultat de la recherche. |
| **✕ du champ / ✕ de la fiche** | équivalents : l'un comme l'autre efface la commune (champ vidé, fiche fermée, contour retiré). |
| **Effacer tout** | en bas du menu (toujours visible) : remet tous les filtres à zéro — « Aucun candidat (vue globale) », référence « France entière », aucune commune, France entière à l'écran. |

La **légende** reste toujours visible au bas de la carte, même quand les panneaux sont repliés,
et la France est **recadrée dans la zone libre** (à côté des panneaux, ou au‑dessus d'une
*sheet* sur mobile) tant que vous n'avez pas déplacé la carte vous‑même. Le bouton 🏠
recadre à tout moment.

### Affichage adaptatif

| Écran | Comportement |
|---|---|
| **≥ 1100 px** | menu à gauche et statistiques à droite, ouverts ensemble. |
| **821 – 1099 px** | menu ouvert, statistiques repliées ; **un seul panneau à la fois** (deux panneaux couvriraient plus de la moitié de la carte). |
| **≤ 820 px** (téléphone, portrait) | les panneaux deviennent des *bottom sheets* : fermés par défaut, une seule ouverte à la fois, refermées par un appui sur la carte, `Échap`, le bouton ⌄ ou un **glissement vers le bas** sur l'en‑tête. Boutons **Menu** / **Stats** flottants en bas. |
| **Téléphone en paysage** (≤ 480 px de haut) | panneaux latéraux (une sheet couvrirait presque toute la hauteur). |

Autres points d'accessibilité : zoom de la page non bloqué, zones de sécurité (encoche, barre de
geste) respectées, `prefers-reduced-motion` pris en compte, focus clavier visible,
boutons `aria-pressed`, cibles tactiles ≥ 38 px sur mobile.

### Écart global (représentativité)

Le mode « Écart global » mesure à quel point le **profil politique** d'une commune
(ses 12 scores) s'écarte du profil national :

```
écart global = √( Σ_candidats (score_commune − score_national)² )
```

- valeur **faible** → commune proche de la moyenne nationale (la plus « représentative ») ;
- valeur **élevée** → commune atypique.

Le panneau de droite classe alors les communes les plus et les moins représentatives
(communes de ≥ 1 000 exprimés, pour écarter le bruit des très petites communes) ;
un clic recentre la carte sur la commune.

Avec la référence *France entière* : les plus représentatives sont Bar‑le‑Duc (1,1),
Langres (1,7), Beaugency (1,7)… ; les moins représentatives Villetaneuse (47,9),
La Courneuve (46,6), Saint‑Denis (43,9)…

## Données

- **Résultats** : `resultats-par-niveau-subcom-t1-france-entiere.xlsx`
  (Ministère de l'Intérieur — résultats définitifs du 1er tour, data.gouv.fr).
  Le fichier couvre la métropole **et** l'outre‑mer (codes `ZA`…`ZX`), mais **pas**
  les Français de l'étranger.
- **Contours communaux** : [france-geojson](https://github.com/gregoiredavid/france-geojson) (codes INSEE).
- **Scores nationaux de référence** (France entière, Conseil constitutionnel) :

  | Candidat | % | Candidat | % |
  |---|---:|---|---:|
  | Arthaud | 0,56 | Mélenchon | 21,95 |
  | Roussel | 2,28 | Hidalgo | 1,74 |
  | Macron | 27,85 | Jadot | 4,63 |
  | Lassalle | 3,13 | Pécresse | 4,78 |
  | Le Pen | 23,15 | Poutou | 0,76 |
  | Zemmour | 7,07 | Dupont-Aignan | 2,06 |

### Périmètre

- **France métropolitaine uniquement** : 34 782 communes représentées sur les
  35 035 du fichier source. Les 217 communes d'outre‑mer et les Français de
  l'étranger ne figurent pas sur la carte (choix de lisibilité).
- Le score d'un candidat dans une commune = *voix du candidat / suffrages exprimés*
  de la commune.
- L'échelle de couleur est **adaptative par candidat** : elle est tronquée au
  99ᵉ centile des écarts (les communes au‑delà sont en couleur maximale), afin de
  ne pas être écrasée par les très petites communes.

## Fichiers

```
index.html                 page (structure + styles)
app.js                     logique : chargement, carte MapLibre, couleurs, infobulles
data/communes.js           géométries + scores, compressés (gzip/base64)
vendor/maplibre-gl.js|css  bibliothèque cartographique (MapLibre GL JS 5.24.1, corrigée de CVE-2026-85061)
resultats-...xlsx          fichier source
```

## Méthode de construction des données

1. Lecture du `.xlsx` (openpyxl) → pour chaque commune : code INSEE, nom, exprimés,
   et le score (% des exprimés) des 12 candidats.
2. Jonction avec les contours communaux par code INSEE ; simplification légère et
   arrondi des coordonnées (~110 m).
3. Compression gzip puis encodage base64 de l'ensemble `{communes, départements}`
   dans `data/communes.js` ; le navigateur décompresse via `DecompressionStream`.

Le score national « France entière » est celui proclamé par le Conseil
constitutionnel ; l'option `Métropole + OM` recalcule la moyenne sur le périmètre
du jeu de données (métropole + outre‑mer).

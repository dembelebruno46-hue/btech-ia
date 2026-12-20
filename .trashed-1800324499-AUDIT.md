# B-TECH IA — Rapport d'audit technique (19 décembre 2026)

## 1. Architecture analysée
- `public/index.html` : application monopage (HTML+CSS+JS, ~700 lignes), programme officiel du 1er cycle intégré (classes 1 à 6, disciplines, centres d'intérêt, listes ECM/histoire/géographie/sciences).
- Avant audit, la version existante ne marchait **que dans Claude** : génération via `window.claude.use("sample")`, téléchargement via `window.claude.use("downloads")`. Hors Claude, tous les boutons « Générer » et « Télécharger » échouaient.
- Version prête au déploiement (ce dossier) : `public/` (site + PWA) + `src/worker.js` (Worker Cloudflare qui garde la clé API secrète) + `wrangler.jsonc`.

## 2. Problèmes trouvés
| # | Gravité | Problème | État |
|---|---|---|---|
| 1 | Bloquant | Génération et téléchargement dépendaient de Claude (`window.claude`) | Corrigé : appel à `/api/generate` (Worker) ; téléchargement par lien Blob standard |
| 2 | Élevé | Bibliothèques Word/PDF chargées depuis des CDN (panne ou réseau coupé = export impossible) | Corrigé en partie : docx embarqué dans `public/vendor` ; html2pdf copié par `npm run vendor` (sinon CDN) ; **repli** : impression PDF du navigateur |
| 3 | Moyen | Nom de fichier téléchargé avec accents : Chrome le remplaçait par « download » (bug reproduit en test) | Corrigé : noms sans accents, espaces → « _ » |
| 4 | Moyen | Documents stockés seulement dans le navigateur (perdus si les données sont effacées ou si le téléphone change) | Atténué : boutons Sauvegarder / Restaurer (fichier .json) dans Réglages |
| 5 | Moyen | Pas d'usage hors ligne, pas d'installation | Corrigé : manifest, service worker, icônes, bouton « Installer » |
| 6 | Moyen | Aucune protection d'un futur point d'accès IA (abus, coûts) | Worker : même origine, limite de débit par IP, taille maximale, plafond de tokens, prompt reconnu, message système restreint |
| 7 | Info | Aucune clé API dans le code front-end (vérifié par test : la clé de test n'apparaît ni dans la page ni dans les réponses) | OK |
| 8 | Info | Liste « sciences d'observation 4e » : deux éléments « arbres utiles » fusionnés | Non corrigé (cosmétique) |
| 9 | Info | Mise en page de la fiche = description de mes notes, pas comparée au PDF « FICHE DE PRÉPARATION » (jamais reçu) | **À faire : renvoyer le PDF** |

## 3. Résultats des tests (réellement exécutés)
- `npm test` : 16 tests du Worker (méthodes, origine, JSON invalide, prompt vide/long/hors application, absence de clé, limite de débit, flux Anthropic simulé, troncature, erreurs amont sans fuite de détail, flux Workers AI simulé) → **16/16 OK**.
- `node test/e2e.mjs` (Chrome headless, taille téléphone 390 px, Worker réel + faux modèle) :
  chargement, manifest, service worker, génération d'une fiche en flux, clé absente du HTML, **Word téléchargé (10 Ko, ouvert avec succès plus tôt via LibreOffice)**, repli PDF par impression, enregistrement, persistance après rechargement, sauvegarde/suppression/restauration, ouverture **hors connexion**, message clair hors ligne, ouverture des 4 formulaires → **tous OK**.
- Repli PDF par impression : PDF A4 paysage généré par Chrome, texte vectoriel, fiche sur 1 page.

## 4. Ce qui n'a PAS pu être testé (à vérifier après publication)
- Appel réel à l'API Anthropic ou à Workers AI (pas de clé ni de réseau ici). Le flux est testé avec des réponses simulées au format documenté.
- Export PDF direct par html2pdf (non téléchargeable dans mon environnement) : seul le repli par impression est testé.
- `wrangler deploy`, liaison de limite de débit (`ratelimits`), installation PWA sur un vrai Android.
- Qualité pédagogique réelle des documents produits par le modèle (calculs de maths, exactitude). **L'enseignant doit relire chaque document.**
- Boutons « ✨ Plus d'idées (IA) » et génération des 3 autres types de documents via le Worker : même code `aiGenerate`, mais pas rejoués de bout en bout ici.

## 5. Sécurité
- La clé n'existe que comme secret Cloudflare (`wrangler secret put` ou tableau de bord). Fichier `.dev.vars` ignoré par git.
- Limites : le Worker n'a pas de compte utilisateur ; toute personne qui ouvre le site peut générer jusqu'à 8 documents/minute/IP. Le contrôle « prompt reconnu » est un simple filtre, pas une garantie contre un abus déterminé. **Fixer un plafond de dépense dans la console Anthropic.**
- En-têtes de sécurité de base dans `public/_headers`. Pas de CSP stricte (le script est en ligne et la compatibilité avec html2pdf n'est pas testée).

## 6. Services payants ou limités (important : « gratuit pour les utilisateurs » a un coût pour toi)
- **Cloudflare Workers + hébergement du site** : plan gratuit suffisant au départ (limites quotidiennes de requêtes). Disponibilité du binding de limite de débit sur ton plan : à vérifier ; sinon retire le bloc `ratelimits`.
- **API Anthropic (par défaut) : payante**, facturée à l'usage avec des crédits à acheter. Chaque fiche coûte des tokens ; le tarif exact est à consulter dans ta console.
- **Option gratuite : Workers AI** (10 000 « neurones »/jour gratuits au total, tous utilisateurs confondus, d'après la documentation Cloudflare). Avec le modèle Llama 3.3 70B (≈ 205 000 neurones par million de tokens générés), cela représente seulement quelques dizaines de documents par jour pour tout le monde, avec une qualité en français inférieure. Utilisable pour un test, pas pour de nombreux enseignants.

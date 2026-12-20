# Publier B-TECH IA sur Cloudflare Workers

Contenu du dossier : `public/` (site, PWA), `src/worker.js`, `wrangler.jsonc`, `package.json`, `scripts/`, `test/`.

## A. Avec un ordinateur (le plus simple)
1. Installe Node.js 20+ (nodejs.org). Dans le dossier du projet : `npm install`
2. Connecte-toi : `npx wrangler login`
3. Crée le secret (la clé est demandée, jamais écrite dans un fichier) : `npx wrangler secret put ANTHROPIC_API_KEY`
4. Essai local (facultatif) : copie `.dev.vars.example` en `.dev.vars`, mets la clé, puis `npm run dev`
5. Publie : `npm run deploy` → Wrangler affiche l'adresse `https://btech-ia.<ton-compte>.workers.dev`

## B. Depuis le téléphone (GitHub + Cloudflare)
1. Crée un compte GitHub, un dépôt **privé**, et envoie-y le contenu de ce dossier (site github.com en « version ordinateur », bouton « Add file → Upload files »). Ne pas envoyer `.dev.vars`.
2. Sur dash.cloudflare.com : Workers & Pages → Create → Import a repository → choisis le dépôt.
3. Build command : `npm run vendor` — Deploy command : `npx wrangler deploy` (nom du Worker : `btech-ia`).
4. Après le premier déploiement : Worker `btech-ia` → Settings → Variables and Secrets → Add → type **Secret**, nom `ANTHROPIC_API_KEY`, valeur = ta clé → Deploy.
5. Ouvre l'adresse `workers.dev`.

## Réglages (wrangler.jsonc, section vars)
- `ANTHROPIC_MODEL` : modèle utilisé (par défaut `claude-sonnet-5-5`). Un modèle plus petit coûte moins cher mais écrit moins bien.
- `MAX_OUTPUT_TOKENS` : taille maximale d'un document (6000).
- Limite : 8 générations/minute/IP (`ratelimits`). Si le déploiement refuse ce bloc, supprime-le.
- Option gratuite limitée : ajouter `"ai": {"binding":"AI"}` et mettre `AI_PROVIDER` à `workersai` (voir AUDIT.md §6).

## Avant d'ouvrir à d'autres enseignants
- Dans la console Anthropic : fixer une **limite de dépense mensuelle**.
- Dérouler `TESTS-APRES-PUBLICATION.md`.
- Nom de domaine personnalisé (facultatif) : Worker → Settings → Domains & Routes.

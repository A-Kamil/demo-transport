# Démo : pilotage des livraisons

Démo front uniquement : aucun serveur, aucune connexion. Tout reste dans le navigateur.

**Données fictives.** Les noms d'enseignes et de quartiers existent, mais les livreurs, les tarifs et les distances sont inventés et les volumes sont illustratifs. Ne pas y lire l'activité réelle d'une enseigne : les enseignes citées n'ont aucun lien avec cette démo.

```bash
npm install
npm run dev      # lancer la démo
npm test         # règles de calcul
npm run build    # contrôle des types, puis version à héberger dans dist/
```

- **Noms, couleur, tarifs d'exemple, date figée** : `src/config/demo.ts`, puis « Réinitialiser la démo ».
- **Apparence** : direction artistique « Aurore », jetons dans `src/index.css`, composants dans `src/components/ui.tsx`. Changer la couleur dans `demo.ts` change les boutons et les liens ; le dégradé, les fonds violets et le graphique se changent dans `src/index.css`.
  - Écarts avec Aurore : un rouge ajouté pour « faible » et les erreurs ; barre latérale à partir de 1024 px au lieu de 800 px.
  - Écart avec la spec : un dégradé, dans la barre de menu seulement.
  - Polices Geist et Roboto Condensed servies en local, licence SIL OFL jointe dans `src/assets/fonts/`.
- **Règles de calcul** : `src/domain/`, sans React. Montants en centimes entiers.
- **Écrans** : `src/pages/`. **État et enregistrement local** : `src/state/store.ts`.

## Choix faits, à valider

- L'historique s'arrête **hier**. Le fichier d'exemple porte sur aujourd'hui : l'import remplit la journée en direct.
- Tarifs, volumes, objectif de 12 livraisons, prix de préparation et TVA à 20 % sont des **hypothèses**.
- Un prix dépend du mode de transport, du délai (1H, 2H, RDV 1H, H+3), de la distance et du nombre de bacs. Ce que la grille ne prévoit pas est **hors grille**. Les tranches sont dans `src/domain/pricing.ts`, les prix dans `src/config/demo.ts`.
- Aucune commande n'est préparée dans les données de départ. La préparation reste possible à la saisie et à l'import.
- Les totaux par jour de décembre 2026 sont fixés dans `demo.ts` (`dayVolumes`). Les autres jours sont calculés.
- Paye : livraisons du mois × montant par livraison, saisi pour chaque livreur (4,50 € au départ). Changer un montant recalcule tous ses mois, passés compris. Charges et cotisations non comprises.
- La majoration du dimanche s'applique aussi aux jours fériés : à confirmer.
- Un livreur qui passe par plusieurs magasins le même jour n'a qu'un objectif, réparti selon ses livraisons dans chacun.
- La saisie rapide est séparée : les livreurs (paye, activité) et les magasins (chiffre d'affaires, factures). Chaque saisie remplace son côté seulement. Le nombre de livraisons affiché est celui des magasins ; un écart avec le total des livreurs est signalé.
- Une saisie est dite oubliée si le livreur était prévu au planning ce jour-là. Un jour sans aucun créneau, tous les livreurs actifs sont attendus.
- L'import attend deux colonnes de plus : « Mode » et « Délai ».
- Un prix saisi pour une livraison hors grille est repris tel quel, sans majoration.
- Une nouvelle grille tarifaire ne peut pas commencer dans le passé. Si une grille commence déjà le même jour, elle est remplacée.
- Un numéro de commande est unique par magasin : une commande déjà enregistrée ailleurs est refusée à l'import, tant que sa première saisie n'est pas supprimée dans le bilan du jour. Un magasin qui recommence sa numérotation chaque jour verrait donc ses imports refusés : à confirmer.
- Si l'activité change après le calcul d'une facture, la démo le signale ; elle ne régularise pas une facture déjà payée.
- Un jour se compare au même jour de la semaine précédente ; un mois entamé, au même nombre de jours du mois précédent.
- Jours fériés : les 11 jours du cas général, sans les deux jours propres à l'Alsace-Moselle ([source officielle](https://www.service-public.gouv.fr/particuliers/vosdroits/F2405), lue le 25/12/2026).

## Données exactes, en local

`npm run dev` lit `src/config/local/donnees.json` s'il existe, à la place des livreurs, tarifs et volumes de la démo. Ce fichier est ignoré par Git. Ni `npm run build`, ni les tests, ni le site publié ne le lisent. Ne jamais l'ajouter au dépôt : il est public.

## Téléphone et tablette

- Sous 1024 px, le menu passe en bas : cinq cases au plus, le reste dans « Plus ».
- Sous 640 px : fenêtres en feuille depuis le bas, planning un jour à la fois, saisie par tranche ouverte en premier.
- Le site peut s'ajouter à l'écran d'accueil (`public/manifest.webmanifest`). Il a besoin du réseau pour s'ouvrir.

## Limites

- Le sélecteur de profil illustre les rôles. Ce n'est **pas** un contrôle d'accès.
- Les mentions obligatoires d'une facture n'ont pas été vérifiées : le document est marqué « sans valeur ».

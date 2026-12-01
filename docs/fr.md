# Harvia

Pilotez vos saunas Harvia (contrôleurs Xenio WiFi) depuis Gladys via le cloud MyHarvia.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Harvia** et cliquez sur **Installer**.
3. Attendez que le conteneur démarre : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** et saisissez l'e-mail et le mot de passe de votre compte MyHarvia (celui de l'application mobile MyHarvia). Réglez si besoin l'intervalle de rafraîchissement (60 secondes minimum). Cliquez sur **Tester la connexion**, puis enregistrez. L'intégration passe uniquement par le cloud MyHarvia : le sauna doit être connecté à Internet, aucune connexion locale n'est disponible.

## Utilisation

Ouvrez **Appareils → Découverte** : chaque sauna de votre compte apparaît avec son interrupteur, sa lumière, la température de la cabine, la température cible (40–110 °C), un capteur « température cible atteinte » et un capteur de porte. Ajoutez-le à vos tableaux de bord et à vos scènes. Les valeurs sont rafraîchies à l'intervalle choisi ; une commande part tout de suite vers le cloud.

## Scènes et tableaux de bord

- **Déclencheurs** : _Sauna démarré_, _Sauna prêt_ (température cible atteinte) et _Sauna éteint_, avec un filtre par sauna et les variables `temperature` et `target_temperature`.
- **Actions** : _Démarrer un sauna_ (température cible et durée facultatives) et _Éteindre un sauna_.
- **Widget** : _Saunas_ affiche la température de la cabine et l'état de chaque sauna, avec un bouton marche/arrêt.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/gboulvin/gladys-harvia/issues). Cette intégration est non officielle et n'est pas affiliée à Harvia.

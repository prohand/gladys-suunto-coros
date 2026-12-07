# Suunto / COROS

Séances, sommeil et activité de vos montres de sport Suunto et COROS dans Gladys.

L'intégration lit votre compte Suunto, votre compte COROS, ou les deux, dans le cloud du fabricant. Chaque compte devient un appareil Gladys avec votre dernière séance, vos totaux sur 7 jours et vos données du jour. Vous pouvez en faire des graphiques, déclencher une scène à chaque nouvelle séance ou afficher un résumé sur le tableau de bord.

## Installation

1. Dans Gladys, ouvrez **Intégrations**, puis le store des intégrations externes.
2. Cherchez **Suunto / COROS** et cliquez sur **Installer**.
3. Attendez le démarrage du conteneur : l'intégration apparaît dans la liste.

## Configuration

Ouvrez l'onglet **Configuration** de l'intégration. Ne remplissez que la marque que vous utilisez.

### Suunto

Suunto passe par son API officielle, la **Suunto Cloud API**, qui demande une application à votre nom :

1. Créez un compte sur la [Suunto API Zone](https://apizone.suunto.com/how-to-start), abonnez-vous à la **Developer API** et créez une application (nom, secret client, URI de redirection).
2. Dans Gladys, renseignez l'**identifiant client**, le **secret client** et la **clé d'abonnement** (profil API Zone → abonnements), puis **enregistrez**.
3. Cliquez sur **Connecter** à côté de « Compte Suunto » et identifiez-vous avec votre compte de l'appli Suunto.
4. Si Suunto refuse l'URI de redirection, cliquez sur **Tester la connexion** : le message affiche l'URI exacte à déclarer dans votre application API Zone. Déclarez-la, puis cliquez à nouveau sur **Connecter**.

La Developer API limite le nombre d'appels par semaine. L'intégration lit donc les séances Suunto au plus toutes les 2 heures et les données du jour (pas, sommeil, ressources) au plus toutes les 6 heures.

### COROS

COROS n'a pas d'API publique pour les particuliers : l'intégration se connecte au **Training Hub** avec votre e-mail et votre mot de passe COROS, comme le site training.coros.com.

1. Renseignez votre **e-mail** et votre **mot de passe** COROS.
2. Choisissez la **région** de votre compte (Europe, Amériques et reste du monde, Chine). Une session d'une région est refusée par les autres.
3. Enregistrez.

COROS n'autorise qu'une session Training Hub par compte : vous connecter au site Training Hub ferme la session de l'intégration, qui se reconnecte seule au rafraîchissement suivant (et vous déconnecte du site). L'appli mobile COROS n'est pas concernée. Si COROS refuse le mot de passe, l'intégration ne le renvoie plus tant que la configuration ne change pas, pour ne pas bloquer votre compte.

### Intervalle de rafraîchissement

Fréquence de lecture des comptes, en secondes : une heure par défaut, 15 minutes au minimum. Le bouton **Tester la connexion** synchronise tout de suite et résume chaque compte.

## Appareils

Chaque compte connecté apparaît dans l'onglet **Découverte** sous le nom « Suunto (votre nom d'utilisateur) » ou « COROS (votre pseudo) ». Ajoutez-le pour en garder l'historique.

| Fonctionnalité                                                                                    | Suunto | COROS |
| ------------------------------------------------------------------------------------------------- | :----: | :---: |
| Dernière séance : sport, distance (km), durée (min), calories (kcal), fréquence cardiaque moyenne |   ✔    |   ✔   |
| 7 derniers jours : nombre de séances, distance (km), temps d'entraînement (h)                     |   ✔    |   ✔   |
| Pas et calories actives du jour                                                                   |   ✔    |       |
| Sommeil de la nuit (h) et qualité du sommeil (%)                                                  |   ✔    |       |
| Ressources (énergie du corps, %)                                                                  |   ✔    |       |
| VFC nocturne (ms) : dernière nuit et moyenne des 7 dernières nuits                                |        |   ✔   |

Une valeur que le cloud ne fournit pas (une montre sans mesure de la VFC, une donnée hors de votre abonnement Suunto) reste simplement vide.

## Scènes et tableaux de bord

### Déclencheurs

- **Nouvelle séance** : une séance enregistrée sur la montre est arrivée dans le cloud. Filtres : le compte montre et les sports (course, trail, vélo, natation…). Variables pour la scène : marque, sport, nom de la séance, distance (km), durée (min), calories, fréquence cardiaque moyenne, heure de début. Seules les séances de moins de 7 jours sont annoncées ; la toute première synchronisation apprend l'historique sans rien annoncer.
- **Compte déconnecté** : Suunto ou COROS a refusé la connexion (autorisation révoquée, mot de passe changé). Filtres : la marque et le compte montre. Variables : marque et raison. Il n'est émis qu'une fois, jusqu'à ce que la connexion refonctionne.

Exemple : « Quand une nouvelle séance de course arrive, m'envoyer un message : bravo pour ces {{triggerEvent.data.distance_km}} km ! ».

### Actions

- **Synchroniser les données de la montre** : lit Suunto ou COROS tout de suite (un compte, ou tous si le champ est vide). Résultats : nombre de nouvelles séances, sport et distance de la dernière séance.
- **Lire la dernière séance** : dernière séance d'un compte et totaux sur 7 jours, pour les actions suivantes de la scène (sport, nom, distance, durée, calories, fréquence cardiaque, heure de début, séances et distance sur 7 jours, et « séance trouvée »).

### Widget

**Résumé d'entraînement** : choisissez un compte montre (le premier par défaut). Le widget affiche la distance et le nombre de séances sur 7 jours, les pas et le sommeil (Suunto) ou le temps d'entraînement et la VFC (COROS), les 5 dernières séances, l'état de la connexion et l'heure de la dernière synchronisation, avec un bouton **Synchroniser**.

## Confidentialité

Les jetons Suunto et la session COROS restent dans votre Gladys (configuration de l'intégration et volume `/data`). Le mot de passe COROS ne part que vers COROS, haché comme le fait le site Training Hub. L'intégration ne parle qu'aux serveurs de Suunto et de COROS.

## Aide

Une question ou un problème ? Posez-la sur le [forum de la communauté Gladys](https://community.gladysassistant.com) ou ouvrez une issue sur le [dépôt GitHub](https://github.com/prohand/gladys-suunto-coros/issues).

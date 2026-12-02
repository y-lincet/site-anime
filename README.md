# 🌌 Infiniverse - Catalogue & Liste Personnelle d'Animes

Application web full-stack (**HTML/CSS/JS** multipage + **Node.js / Express / SQLite**) dédiée à l'exploration d'un catalogue d'animes avec gestion de comptes utilisateurs et liste personnelle.

## ✨ Fonctionnalités

- **Navigation & pages dédiées** : accueil (`index.html`), catalogue (`catalogue.html`), fiche détaillée (`view.html`), liste personnelle (`ma-liste.html`), connexion (`connexion.html`), inscription (`inscription.html`) et page d'erreur (`404.html`).
- **Catalogue & consultation** : parcours des séries, bannières, affiches (`posters/`), aperçus vidéo et fiches détaillées (`home.js`, `catalogue.js`, `view.js`).
- **Authentification & liste personnelle** : inscription, connexion sécurisée (`auth.js`) et sauvegarde des animes favoris par utilisateur (`mylist.js`), appuyés par des utilitaires partagés (`common.js`).
- **API & initialisation des données** : serveur REST (`server/index.js`) avec peuplement initial de la base SQLite (`server/seed-data.js`), configuration via variables d'environnement (`.env.example`) et suite de tests (`test/smoke.test.js`).

## 🗂️ Architecture du projet

```
infiniverse/
├── public/          
│   ├── css/         
│   ├── js/          
│   ├── images/      
│   ├── videos/      
│   └── *.html       
├── server/          
│   ├── index.js     
│   └── seed-data.js 
├── test/
│   └── smoke.test.js
├── .env.example     
├── .gitignore
├── package.json
└── README.md
```

## 🚀 Installation et exécution en local

1. **Cloner le dépôt** :
   ```bash
   git clone https://github.com/y-lincet/site-anime.git infiniverse
   cd infiniverse
   ```
2. **Installer les dépendances** :
   ```bash
   npm install
   ```
3. **Configurer les variables d'environnement** :
   Copier `.env.example` vers `.env` et renseigner les paramètres nécessaires.
4. **Lancer le serveur / l'application** :
   Consulter les scripts disponibles dans `package.json` (`npm start` ou `npm run dev` selon la configuration) et lancer les tests si besoin :
   ```bash
   npm test
   ```

## 🛠️ Technologies utilisées

- **Front-end** : HTML5, CSS3, JavaScript
- **Back-end** : Node.js, Express
- **Base de données** : SQLite
- **Sécurité & Auth** : JWT (JSON Web Tokens)
````

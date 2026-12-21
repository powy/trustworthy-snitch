// Every text of the interface (BASE-R18). A component never writes a text.
export const messages = {
  app: {
    name: 'Trustworthy Snitch',
  },
  dataSource: {
    loadError: 'La source des données n’a pas pu être lue.',
    sampleBanner:
      'Données d’exemple : les organisations, les personnes et les réunions affichées sont inventées.',
  },
  userSelector: {
    title: 'Choisissez un utilisateur',
    description:
      'Choisissez la personne au nom de laquelle vous utilisez l’application.',
    chooseError: 'Ce choix n’a pas abouti. Rechargez la liste et réessayez.',
    empty: 'Aucun utilisateur n’est chargé.',
  },
  currentUser: {
    changeUser: 'Changer d’utilisateur',
    changeUserError: 'Le changement d’utilisateur a échoué. Réessayez.',
  },
  home: {
    title: 'Accueil',
    description:
      'Les actions et les décisions de vos réunions apparaîtront ici.',
  },
  notFound: {
    title: 'Page introuvable',
    backHome: 'Retour à l’accueil',
  },
  common: {
    loading: 'Chargement…',
    loadError: 'Le chargement a échoué. Rechargez la page pour réessayer.',
  },
} as const;

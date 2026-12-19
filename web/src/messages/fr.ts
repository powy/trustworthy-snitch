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
  meetings: {
    title: 'Mes réunions',
    empty: 'Aucune réunion ne vous est accessible.',
    reasonParticipant: 'Vous y avez participé',
    reasonShared: 'Partagée avec vous',
    reasonSharedOutside: (organizationName: string) =>
      `Partagée avec vous par ${organizationName}`,
  },
  meeting: {
    backToList: 'Retour à mes réunions',
    notFound: 'Cette réunion est introuvable.',
    owner: 'Organisée par',
    participants: 'Participants',
    externalParticipants: 'Participants externes',
    transcript: 'Transcription',
    emptyTranscript: 'La transcription est vide.',
    outsideNotice:
      'Cette réunion appartient à une autre organisation. Ses actions et ses décisions ne vous sont pas accessibles.',
    shares: 'Partagée avec',
    sharedOutsideOrganization: 'Partagé hors de l’organisation',
    revokeShare: (name: string) => `Retirer le partage avec ${name}`,
    revokeShareConfirm: (name: string) =>
      `Retirer le partage avec ${name} ? Cette personne n’aura plus accès à la réunion.`,
    revokeShareError: 'Le retrait du partage a échoué. Réessayez.',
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

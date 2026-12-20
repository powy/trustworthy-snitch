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
  extraction: {
    title: 'Extraction des actions et des décisions',
    start: 'Lancer l’extraction',
    retry: 'Relancer',
    notStarted: 'Aucune extraction n’a encore été lancée pour cette réunion.',
    status: {
      pending: 'Extraction en attente',
      running: 'Extraction en cours',
      done: 'Extraction terminée',
      failed: 'Extraction en échec',
    },
    nothingDetected: 'Aucune action ni décision détectée',
    errors: {
      no_recorded_result:
        'Aucun résultat enregistré n’existe pour cette réunion.',
      simulated_failure: 'L’extraction a échoué (échec simulé). Relancez-la.',
      invalid_output:
        'Le résultat de l’extraction n’était pas valide : aucun élément n’a été enregistré.',
      internal_error: 'Une erreur interne a interrompu l’extraction.',
    },
    startError: 'Le lancement de l’extraction a échoué. Réessayez.',
  },
  items: {
    actions: 'Actions',
    decisions: 'Décisions',
    noActions: 'Aucune action.',
    noDecisions: 'Aucune décision.',
    owner: 'Responsable :',
    dueDate: 'Échéance :',
    noDueDate: 'Sans échéance',
    toValidate: 'À valider',
    validated: 'Validé',
    rejected: 'Rejeté',
    origin: {
      machine: 'Origine : extraction',
      human: 'Origine : ajout manuel',
    },
    defaultOwner: 'Responsable attribué par défaut',
    newerExtraction: 'Une extraction plus récente existe',
    showRejected: 'Afficher les rejetés',
    sources: 'Lignes de la transcription :',
    sourceTurn: (speaker: string, time: string) => `${speaker} (${time})`,
    edit: 'Modifier',
    save: 'Enregistrer',
    cancel: 'Annuler',
    validate: 'Valider',
    reject: 'Rejeter',
    textLabel: 'Texte',
    ownerLabel: 'Responsable',
    colleagues: 'Collègues',
    externalParticipants: 'Participants externes',
    otherName: 'Autre nom…',
    otherNameLabel: 'Nom du responsable',
    saveError: 'La modification a échoué. Réessayez.',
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

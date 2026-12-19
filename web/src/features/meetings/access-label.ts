export type AccessLabelMeeting = Readonly<{
  access: 'member' | 'outside';
  accessReason: 'participant' | 'shared';
  organizationName: string;
}>;

export function accessLabelOf(_meeting: AccessLabelMeeting): string {
  throw new Error('not implemented');
}

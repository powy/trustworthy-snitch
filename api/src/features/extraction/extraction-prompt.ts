export type OrganizationLanguage = 'fr';

export type PromptTurn = Readonly<{
  index: number;
  speaker: string;
  text: string;
}>;

export type PromptInput = Readonly<{
  meetingStartedAt: Date;
  organizationLanguage: OrganizationLanguage;
  turns: readonly PromptTurn[];
}>;

export const TRANSCRIPT_OPENING_MARKER = '<transcript>';
export const TRANSCRIPT_CLOSING_MARKER = '</transcript>';

// EXT-R20 and the spec's "The prompt".
export function buildExtractionPrompt(input: PromptInput): string {
  throw new Error('not implemented');
}

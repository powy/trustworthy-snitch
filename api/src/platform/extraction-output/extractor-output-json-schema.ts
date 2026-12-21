// Format version 1 as a JSON schema for the provider's structured output. It
// only guides the model: the zod schema validates (EXT-R10). It uses only the
// keywords the structured outputs accept (no length or range limits), and has
// no field for a status, a review state or an origin (EXT-R12, LLM-R5).
const nullableString = { anyOf: [{ type: 'string' }, { type: 'null' }] };

const sourceTurns = { type: 'array', items: { type: 'integer' } };

const actionItem = {
  type: 'object',
  properties: {
    type: { const: 'action' },
    text: { type: 'string' },
    owner: nullableString,
    dueText: nullableString,
    dueDate: {
      anyOf: [{ type: 'string', format: 'date' }, { type: 'null' }],
    },
    sourceTurns,
  },
  required: ['type', 'text', 'owner', 'sourceTurns'],
  additionalProperties: false,
};

const decisionItem = {
  type: 'object',
  properties: {
    type: { const: 'decision' },
    text: { type: 'string' },
    owner: nullableString,
    sourceTurns,
  },
  required: ['type', 'text', 'owner', 'sourceTurns'],
  additionalProperties: false,
};

export const extractorOutputJsonSchema: Readonly<Record<string, unknown>> = {
  type: 'object',
  properties: {
    formatVersion: { const: 1 },
    items: { type: 'array', items: { anyOf: [actionItem, decisionItem] } },
  },
  required: ['formatVersion', 'items'],
  additionalProperties: false,
};

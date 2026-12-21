import { parseExtractorOutput } from './extractor-output.js';
import { extractorOutputJsonSchema } from './extractor-output-json-schema.js';

const REFUSED_KEYWORDS = [
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
];
const FORBIDDEN_FIELDS = ['status', 'actionStatus', 'reviewState', 'origin'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Every object node of the schema, however deep.
function nodesOf(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.flatMap(nodesOf);
  }
  if (!isRecord(value)) {
    return [];
  }
  return [value, ...Object.values(value).flatMap(nodesOf)];
}

function propertiesOf(node: Record<string, unknown> | undefined) {
  const properties = node?.['properties'];
  return isRecord(properties) ? properties : {};
}

function itemBranchesOf(schema: Record<string, unknown>) {
  const itemsProperty = propertiesOf(schema)['items'];
  const element = isRecord(itemsProperty) ? itemsProperty['items'] : undefined;
  const branches = isRecord(element) ? element['anyOf'] : undefined;
  return Array.isArray(branches) ? branches.filter(isRecord) : [];
}

function branchOfType(type: string) {
  return itemBranchesOf(extractorOutputJsonSchema).find((branch) => {
    const typeProperty = propertiesOf(branch)['type'];
    return isRecord(typeProperty) && typeProperty['const'] === type;
  });
}

describe('extractorOutputJsonSchema', () => {
  it('LLM-R5: the schema has no status, review state or origin field and only accepted keywords', () => {
    const nodes = nodesOf(extractorOutputJsonSchema);
    const propertyNames = nodes.flatMap((node) =>
      Object.keys(propertiesOf(node)),
    );
    const objectNodes = nodes.filter((node) => node['type'] === 'object');
    const action = branchOfType('action');
    const decision = branchOfType('decision');

    expect(propertyNames).toEqual(
      expect.arrayContaining(['formatVersion', 'items', 'sourceTurns']),
    );
    for (const forbidden of FORBIDDEN_FIELDS) {
      expect(propertyNames).not.toContain(forbidden);
    }
    for (const keyword of REFUSED_KEYWORDS) {
      expect(
        nodes.some((node) => keyword in node),
        keyword,
      ).toBe(false);
    }
    expect(objectNodes.length).toBeGreaterThanOrEqual(3);
    for (const node of objectNodes) {
      expect(node['additionalProperties']).toBe(false);
    }
    expect(extractorOutputJsonSchema['required']).toEqual(
      expect.arrayContaining(['formatVersion', 'items']),
    );
    expect(propertiesOf(extractorOutputJsonSchema)['formatVersion']).toEqual(
      expect.objectContaining({ const: 1 }),
    );
    expect(action?.['required']).toEqual(
      expect.arrayContaining(['type', 'text', 'owner', 'sourceTurns']),
    );
    expect(Object.keys(propertiesOf(action))).toEqual(
      expect.arrayContaining(['dueText', 'dueDate']),
    );
    expect(JSON.stringify(propertiesOf(action)['dueDate'])).toContain(
      '"format":"date"',
    );
    expect(decision?.['required']).toEqual(
      expect.arrayContaining(['type', 'text', 'owner', 'sourceTurns']),
    );
  });

  it('LLM-R4: an answer with every field, null ones included, parses with the output format', () => {
    const document = {
      formatVersion: 1,
      items: [
        {
          type: 'action',
          text: 'Transmettre la fiche des fournisseurs',
          owner: 'Ismaël Testeur',
          dueText: 'vendredi',
          dueDate: '2026-03-06',
          sourceTurns: [1, 2],
        },
        {
          type: 'action',
          text: 'Nettoyer les cuves',
          owner: null,
          dueText: null,
          dueDate: null,
          sourceTurns: [0],
        },
        {
          type: 'decision',
          text: 'Reporter le brassage à avril',
          owner: null,
          sourceTurns: [3],
        },
      ],
    };

    expect(parseExtractorOutput(document)).toEqual(document);
  });
});

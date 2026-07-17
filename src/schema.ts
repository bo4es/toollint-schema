export type JsonValue = null | boolean | number | string | JsonValue[] | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };

export type IssueLevel = 'error' | 'warning';

export interface LintIssue {
  level: IssueLevel;
  code: string;
  path: string;
  message: string;
}

export interface LintOptions {
  strict?: boolean;
}

function isObject(value: JsonValue): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function asObject(value: JsonValue): JsonObject | undefined {
  return isObject(value) ? value : undefined;
}

function pathFor(base: string, key: string): string {
  return base ? `${base}.${key}` : key;
}

function push(issues: LintIssue[], level: IssueLevel, code: string, path: string, message: string): void {
  issues.push({ level, code, path, message });
}

function lintRequired(node: JsonObject, path: string, issues: LintIssue[]): void {
  const required = node.required;
  if (required === undefined) return;
  if (!Array.isArray(required)) {
    push(issues, 'error', 'required_not_array', pathFor(path, 'required'), 'required must be an array of property names');
    return;
  }
  const seen = new Set<string>();
  const properties = asObject(node.properties);
  for (const [index, entry] of required.entries()) {
    const entryPath = `${pathFor(path, 'required')}[${index}]`;
    if (typeof entry !== 'string' || entry.length === 0) {
      push(issues, 'error', 'required_entry_invalid', entryPath, 'required entries must be non-empty strings');
      continue;
    }
    if (seen.has(entry)) {
      push(issues, 'warning', 'required_duplicate', entryPath, `duplicate required entry: ${entry}`);
    }
    seen.add(entry);
    if (properties && !(entry in properties)) {
      push(issues, 'error', 'missing_required_property', entryPath, `required property '${entry}' is not declared in properties`);
    }
  }
  if (!properties && node.type === 'object') {
    push(issues, 'warning', 'required_without_properties', pathFor(path, 'required'), 'object schema declares required fields but no properties map');
  }
}

function lintSchemaNode(value: JsonValue, path: string, issues: LintIssue[], options: LintOptions): void {
  const node = asObject(value);
  if (!node) {
    push(issues, 'error', 'schema_not_object', path, 'schema node must be an object');
    return;
  }
  const type = node.type;
  if (type !== undefined) {
    const validType = typeof type === 'string' || (Array.isArray(type) && type.every((item) => typeof item === 'string'));
    if (!validType) push(issues, 'error', 'type_invalid', pathFor(path, 'type'), 'type must be a string or array of strings');
  }
  const properties = node.properties;
  if (properties !== undefined) {
    const map = asObject(properties);
    if (!map) {
      push(issues, 'error', 'properties_not_object', pathFor(path, 'properties'), 'properties must be an object');
    } else {
      for (const [name, child] of Object.entries(map)) {
        lintSchemaNode(child, pathFor(pathFor(path, 'properties'), name), issues, options);
      }
    }
  }
  lintRequired(node, path, issues);
  const items = node.items;
  if (items !== undefined) {
    if (Array.isArray(items)) {
      items.forEach((child, index) => lintSchemaNode(child, `${pathFor(path, 'items')}[${index}]`, issues, options));
    } else {
      lintSchemaNode(items, pathFor(path, 'items'), issues, options);
    }
  }
  for (const keyword of ['oneOf', 'anyOf', 'allOf'] as const) {
    const branch = node[keyword];
    if (branch === undefined) continue;
    if (!Array.isArray(branch)) {
      push(issues, 'error', `${keyword}_not_array`, pathFor(path, keyword), `${keyword} must be an array of schemas`);
      continue;
    }
    branch.forEach((child, index) => lintSchemaNode(child, `${pathFor(path, keyword)}[${index}]`, issues, options));
  }
  for (const keyword of ['$defs', 'definitions'] as const) {
    const defsValue = node[keyword];
    if (defsValue === undefined) continue;
    const defs = asObject(defsValue);
    if (!defs) {
      push(issues, 'error', `${keyword}_not_object`, pathFor(path, keyword), `${keyword} must be an object`);
      continue;
    }
    for (const [name, child] of Object.entries(defs)) {
      lintSchemaNode(child, pathFor(pathFor(path, keyword), name), issues, options);
    }
  }
  if (options.strict && node.type === 'object' && node.properties === undefined) {
    push(issues, 'warning', 'object_without_properties', path, 'object schema has no properties map');
  }
}

function extractSchema(doc: JsonObject): { schema: JsonValue; path: string; name?: string } {
  const fn = asObject(doc.function);
  if (fn) {
    const name = typeof fn.name === 'string' ? fn.name : typeof doc.name === 'string' ? doc.name : undefined;
    if (fn.parameters !== undefined) return { schema: fn.parameters, path: 'function.parameters', name };
    return { schema: doc, path: '', name };
  }
  if (doc.parameters !== undefined) {
    return { schema: doc.parameters, path: 'parameters', name: typeof doc.name === 'string' ? doc.name : undefined };
  }
  if (doc.input_schema !== undefined) {
    return { schema: doc.input_schema, path: 'input_schema', name: typeof doc.name === 'string' ? doc.name : undefined };
  }
  return { schema: doc, path: '', name: typeof doc.name === 'string' ? doc.name : undefined };
}

export function lintToolDocument(value: JsonValue, options: LintOptions = {}): LintIssue[] {
  const issues: LintIssue[] = [];
  const doc = asObject(value);
  if (!doc) {
    push(issues, 'error', 'document_not_object', '', 'tool document must be a JSON object');
    return issues;
  }
  const extracted = extractSchema(doc);
  if (extracted.name !== undefined && extracted.name.trim().length === 0) {
    push(issues, 'error', 'tool_name_empty', 'name', 'tool name must not be empty');
  }
  const schema = asObject(extracted.schema);
  if (schema && schema.type !== undefined && schema.type !== 'object') {
    push(issues, 'warning', 'tool_schema_not_object', pathFor(extracted.path, 'type'), 'tool parameters usually describe an object');
  }
  lintSchemaNode(extracted.schema, extracted.path, issues, options);
  return issues;
}

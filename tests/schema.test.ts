import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lintToolDocument } from '../src/schema.ts';

test('accepts a schema with matching required fields', () => {
  const issues = lintToolDocument({
    type: 'object',
    properties: { query: { type: 'string' } },
    required: ['query']
  });
  assert.deepEqual(issues, []);
});

test('flags required field missing from properties', () => {
  const issues = lintToolDocument({
    type: 'object',
    properties: { query: { type: 'string' } },
    required: ['query', 'limit']
  });
  const missing = issues.find((issue) => issue.code === 'missing_required_property');
  assert.ok(missing);
  assert.match(missing.message, /limit/);
});

test('traverses nested schemas', () => {
  const issues = lintToolDocument({
    type: 'object',
    properties: {
      filter: {
        type: 'object',
        properties: { field: { type: 'string' } },
        required: ['field', 'value']
      }
    }
  });
  assert.ok(issues.some((issue) => issue.code === 'missing_required_property'));
});

test('reads function wrapper parameters', () => {
  const issues = lintToolDocument({
    type: 'function',
    function: {
      name: 'search',
      parameters: {
        type: 'object',
        properties: { q: { type: 'string' } },
        required: ['q', 'limit']
      }
    }
  });
  assert.ok(issues.some((issue) => issue.code === 'missing_required_property'));
});

test('warns on duplicate required entries', () => {
  const issues = lintToolDocument({
    type: 'object',
    properties: { q: { type: 'string' } },
    required: ['q', 'q']
  });
  assert.ok(issues.some((issue) => issue.code === 'required_duplicate'));
});

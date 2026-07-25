#!/usr/bin/env node
import { readFileSync, readdirSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { pathToFileURL } from 'node:url';
import { lintToolDocument, type JsonValue, type LintIssue } from './schema.ts';

export interface CliResult {
  code: number;
  output: string;
}

const newline = String.fromCharCode(10);

const helpText = `Usage: toollint [options] <files...>

Lint tool-calling JSON schemas for missing required fields.

Options:
  --json     print machine-readable report
  --strict   fail on warnings as well as errors
  --quiet    suppress ok lines
  --help     show this help
`;

function matchGlob(name: string, pattern: string): boolean {
  let nameIndex = 0;
  let patternIndex = 0;
  let starIndex = -1;
  let matchIndex = 0;
  while (nameIndex < name.length) {
    if (patternIndex < pattern.length && (pattern[patternIndex] === '?' || pattern[patternIndex] === name[nameIndex])) {
      nameIndex += 1;
      patternIndex += 1;
    } else if (patternIndex < pattern.length && pattern[patternIndex] === '*') {
      starIndex = patternIndex;
      matchIndex = nameIndex;
      patternIndex += 1;
    } else if (starIndex !== -1) {
      patternIndex = starIndex + 1;
      matchIndex += 1;
      nameIndex = matchIndex;
    } else {
      return false;
    }
  }
  while (patternIndex < pattern.length && pattern[patternIndex] === '*') patternIndex += 1;
  return patternIndex === pattern.length;
}

function expandPattern(pattern: string): string[] {
  if (!pattern.includes('*') && !pattern.includes('?')) return [pattern];
  const directory = dirname(pattern);
  const base = basename(pattern);
  let entries: string[];
  try {
    entries = readdirSync(directory);
  } catch {
    return [];
  }
  return entries.filter((entry) => matchGlob(entry, base)).map((entry) => join(directory, entry));
}

function formatHuman(file: string, issues: LintIssue[], quiet: boolean): string[] {
  if (issues.length === 0) return quiet ? [] : [`${file}: ok`];
  return issues.map((issue) => `${file}:${issue.path || '<root>'}: ${issue.level} ${issue.code}: ${issue.message}`);
}

export function runCli(argv: string[]): CliResult {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: {
        json: { type: 'boolean' },
        strict: { type: 'boolean' },
        quiet: { type: 'boolean' },
        help: { type: 'boolean' }
      }
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return { code: 2, output: `argument error: ${message}${newline}` };
  }
  if (parsed.values.help) return { code: 0, output: helpText };
  const files = [...new Set(parsed.positionals.flatMap(expandPattern))].sort();
  if (files.length === 0) return { code: 2, output: `no files matched${newline}` };
  const report: Array<{ file: string; issues: LintIssue[] }> = [];
  const lines: string[] = [];
  let errors = 0;
  let warnings = 0;
  for (const file of files) {
    try {
      const text = readFileSync(file, 'utf8');
      const doc = JSON.parse(text) as JsonValue;
      const issues = lintToolDocument(doc, { strict: Boolean(parsed.values.strict) });
      report.push({ file, issues });
      for (const issue of issues) {
        if (issue.level === 'error') errors += 1;
        else warnings += 1;
      }
      lines.push(...formatHuman(file, issues, Boolean(parsed.values.quiet)));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      report.push({ file, issues: [{ level: 'error', code: 'file_error', path: '', message }] });
      errors += 1;
      lines.push(`${file}: error file_error: ${message}`);
    }
  }
  const output = parsed.values.json
    ? `${JSON.stringify(report, null, 2)}${newline}`
    : lines.length > 0
      ? `${lines.join(newline)}${newline}`
      : '';
  const code = errors > 0 || (parsed.values.strict && warnings > 0) ? 1 : 0;
  return { code, output };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const result = runCli(process.argv.slice(2));
  process.stdout.write(result.output);
  process.exitCode = result.code;
}

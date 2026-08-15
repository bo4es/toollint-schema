# toollint-schema

Tool-calling JSON schemas often drift: a `required` entry names a property that no longer exists in `properties`, or a wrapper omits its parameter schema. This linter checks those structural invariants before a model-facing tool is deployed.

## What it checks

- Every `required` entry is a non-empty string and exists in the sibling `properties` map.
- `properties`, `required`, `items`, `oneOf`, `anyOf`, `allOf`, `$defs`, and `definitions` have the expected JSON types.
- Duplicate `required` entries are reported as warnings.
- Nested object schemas are traversed, including arrays and composition branches.
- OpenAI-style `{ function: { parameters: ... } }`, Anthropic-style `input_schema`, and bare parameter schemas are accepted.
- `--strict` also fails on warnings such as an object schema without a `properties` map.

## Usage

```sh
node --experimental-strip-types src/cli.ts tools/*.json
```

For a file with a missing field:

```text
tools/search.json:parameters.required[1]: error missing_required_property: required property 'limit' is not declared in properties
```

Use `--json` for a machine-readable report and `--quiet` to suppress `ok` lines.

## Caveats

- The linter validates structural consistency, not JSON Schema draft semantics.
- Remote `$ref` targets are not fetched.
- Shell expansion is used first; the built-in `*` and `?` matcher is a fallback for a single directory.
- Exit code `1` means errors were found, or warnings were found with `--strict`.

## Tests

```sh
node --experimental-strip-types --test
```

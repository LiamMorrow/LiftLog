#!/usr/bin/env node

const tsj = require('ts-json-schema-generator');
const fs = require('fs');
const { join, dirname } = require('node:path');

const modelsDir = join(__dirname, '../packages/models/src');
const docsSchemasPath = join(__dirname, '../../docs/schemas/');
const planBuilderSkillDir = join(__dirname, '../../plugins/liftlog-plan-builder/skills/create-liftlog-plan');
// Create schemas for storage

// Create schema for workout-worker - one file per definition
createSplitSchemas(join(modelsDir, 'workout-worker-messages.ts'), join(docsSchemasPath, 'workout-worker'));

// Create schema for the AI plan generator - a single self-contained file
// rooted at AiPlan, with referenced types under `definitions`.
createSingleSchema(
  join(modelsDir, 'storage/versions/latest/ai-plan.ts'),
  join(docsSchemasPath, 'ai-plan/AiPlan.json'),
  'AiPlan',
);

// Create schema for an importable/exportable program blueprint file. The docs
// copy is published for users to author plans against; the app copy is bundled
// so it can be loaded at runtime for validation (Metro can't reach docs/); the
// skill copy ships inside the plan-builder skill, which is installed standalone
// into ~/.claude or a claude.ai container and so can reach neither of the above.
createSingleSchema(
  join(modelsDir, 'storage/versions/latest/blueprint.ts'),
  [
    join(docsSchemasPath, 'program-blueprint/ProgramBlueprint.json'),
    join(modelsDir, 'generated/program-blueprint.schema.json'),
    join(planBuilderSkillDir, 'reference/ProgramBlueprint.json'),
  ],
  'ProgramBlueprint',
);

// Create schemas for the other records that the CLI can edit. The docs copy is published for users to write
// scripts against, and the CLI validates staged records with the other copy.
createSingleSchema(
  join(modelsDir, 'storage/versions/latest/session.ts'),
  [join(docsSchemasPath, 'session/Session.json'), join(modelsDir, 'generated/session.schema.json')],
  'Session',
);
createSingleSchema(
  join(modelsDir, 'storage/versions/latest/exercise-descriptor.ts'),
  [
    join(docsSchemasPath, 'exercise-descriptor/ExerciseDescriptor.json'),
    join(modelsDir, 'generated/exercise-descriptor.schema.json'),
  ],
  'ExerciseDescriptor',
);

/**
 * Write a single self-contained JSON Schema file rooted at `rootType`.
 * The root definition's body becomes the top-level schema; every other
 * definition is kept under `definitions` with internal `#/definitions/...`
 * refs preserved (as produced by `buildSchema`).
 *
 * `outputPath` may be a single path or an array of paths to write the same
 * schema to.
 */
function createSingleSchema(inputFile, outputPath, rootType) {
  const schema = buildSchema(inputFile);
  const { definitions } = schema;

  if (!definitions || !definitions[rootType]) {
    console.warn(`No definition "${rootType}" found in schema for ${inputFile}`);
    return;
  }

  const { [rootType]: root, ...restDefs } = definitions;
  const fileSchema = {
    $schema: schema.$schema,
    ...root,
    definitions: restDefs,
  };

  const contents = JSON.stringify(fileSchema, null, 2);
  for (const path of Array.isArray(outputPath) ? outputPath : [outputPath]) {
    fs.mkdirSync(dirname(path), { recursive: true });
    fs.writeFileSync(path, contents);
    console.log(`Wrote schema to ${path}`);
  }
}

/**
 * Write one JSON Schema file per top-level definition.
 * Each file is named `<DefinitionName>.json` and lives in `outputDir`.
 * Cross-definition $refs are rewritten from `#/definitions/Foo` to `./Foo.json`.
 */
function createSplitSchemas(inputFile, outputDir) {
  const schema = buildSchema(inputFile);
  const { definitions } = schema;

  if (!definitions || Object.keys(definitions).length === 0) {
    console.warn(`No definitions found in schema for ${inputFile}`);
    return;
  }

  const definitionNames = new Set(Object.keys(definitions));

  /**
   * Rewrite $ref values:
   *   #/definitions/Foo  ->  ./Foo.json
   * Any ref that doesn't point at a known definition is left untouched.
   */
  function rewriteRefs(node) {
    if (Array.isArray(node)) {
      return node.map(rewriteRefs);
    }
    if (node && typeof node === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        if (k === '$ref' && typeof v === 'string') {
          const defName = v.replace('#/definitions/', '');
          out.$ref = definitionNames.has(defName) ? `./${defName}.json` : v;
        } else {
          out[k] = rewriteRefs(v);
        }
      }
      return out;
    }
    return node;
  }

  if (fs.existsSync(outputDir)) {
    fs.rmSync(outputDir, { recursive: true });
  }
  fs.mkdirSync(outputDir, { recursive: true });

  for (const [name, def] of Object.entries(definitions)) {
    // Build a self-contained schema for this definition.
    // We keep $schema and any top-level metadata, drop `definitions` (replaced
    // by file-level refs), and set the definition body as the root.
    const { definitions: _dropped, ...topLevel } = schema;
    const fileSchema = {
      ...rewriteRefs(topLevel),
      ...rewriteRefs(def),
    };

    const outputPath = join(outputDir, `${name}.json`);
    fs.writeFileSync(outputPath, JSON.stringify(fileSchema, null, 2));
    console.log(`Wrote schema to ${outputPath}`);
  }
}

/**
 * Shared logic: compile TypeScript -> JSON Schema, then apply the
 * FooJSON / Branded<...> rename + collapse transforms.
 */
function buildSchema(inputFile) {
  /** @type {import('ts-json-schema-generator/dist/src/Config').Config} */
  const config = {
    path: inputFile,
    tsconfig: join(__dirname, '../tsconfig.json'),
    type: '*',
    additionalProperties: true,
    discriminatorType: 'open-api',
    skipTypeCheck: true,
  };

  const schema = tsj.createGenerator(config).createSchema(config.type);

  const defs = schema.definitions;

  // Step 1: Build rename map (oldKey -> newKey)
  //   "FooJSON"                    -> "Foo"
  //   'Branded<string,"Foo">'      -> "Foo"  (will be inlined, not kept)
  const renameMap = {};

  for (const key of Object.keys(defs)) {
    if (key.endsWith('JSON')) {
      renameMap[key] = key.slice(0, -4);
    } else if (key.startsWith('Branded<')) {
      const match = key.match(/Branded<[^,]+,"([^"]+)">/);
      if (match) {
        renameMap[key] = match[1];
      }
    }
  }

  // Step 2: Identify Branded wrapper definitions to drop.
  const brandedWrappers = new Set();
  const brandedWrapperExtras = {};

  for (const [key, def] of Object.entries(defs)) {
    if (!key.endsWith('JSON')) continue;
    if (def.$ref) {
      const target = def.$ref.replace('#/definitions/', '');
      if (target.startsWith('Branded<') || target.startsWith('Branded%3C')) {
        brandedWrappers.add(key);
        const { $ref, ...extras } = def;
        if (Object.keys(extras).length > 0) {
          brandedWrapperExtras[renameMap[key]] = extras;
        }
      }
    }
  }

  function renameRef(ref) {
    const key = decodeURIComponent(ref.replace('#/definitions/', ''));
    const newKey = renameMap[key] ?? key;
    return `#/definitions/${newKey}`;
  }

  function transformNode(node) {
    if (Array.isArray(node)) {
      return node.map(transformNode);
    }
    if (node && typeof node === 'object') {
      const out = {};
      for (const [k, v] of Object.entries(node)) {
        if (k === '$ref' && typeof v === 'string') {
          out.$ref = renameRef(v);
        } else {
          out[k] = transformNode(v);
        }
      }
      return out;
    }
    return node;
  }

  const newDefs = {};

  for (const [key, def] of Object.entries(defs)) {
    if (brandedWrappers.has(key)) continue;
    if (key.startsWith('Branded<')) {
      const newKey = renameMap[key];
      if (newKey) {
        newDefs[newKey] = transformNode(def);
      }
      continue;
    }

    const newKey = renameMap[key] ?? key;
    newDefs[newKey] = transformNode(def);
  }

  for (const [targetKey, extras] of Object.entries(brandedWrapperExtras)) {
    if (newDefs[targetKey]) {
      Object.assign(newDefs[targetKey], extras);
    }
  }

  const { definitions: _dropped, ...rest } = schema;
  return {
    ...transformNode(rest),
    definitions: newDefs,
  };
}

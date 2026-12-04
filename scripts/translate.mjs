// Finds the words in the websites that have no Telugu yet, and can fill them in
// with Google Cloud Translation.
//
//   npm run translate            lists what is missing (nothing is sent anywhere)
//   npm run translate -- --check exits with an error if anything is missing
//   npm run translate -- --live  translates the missing words with Google
//
// Live needs GOOGLE_TRANSLATE_API_KEY in backend/.env. Only the website's own
// words are sent, never a customer's name, address or typed text. Results go
// to shared/te-auto.json; hand-written words in shared/te.js always win, so a
// word can be corrected there.
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join, relative } from 'node:path';
import { pathToFileURL } from 'node:url';
import { parseEnv } from 'node:util';
import { root } from './apps.mjs';

const { parseAst } = createRequire(join(root, 'frontend/package.json'))('rolldown/parseAst');

// What is read: both websites, the pieces they share, and the old screens the
// admin website still borrows.
const FOLDERS = ['ecomService/src', 'frontend/src/admin', 'shared'];
const FILES = [
  'frontend/src/App.jsx',
  'frontend/src/platform/JobWork.jsx',
  'frontend/src/platform/Calculator.jsx',
  'frontend/src/platform/MaterialRules.jsx',
  'frontend/src/platform/AdminServices.jsx',
  'frontend/src/platform/ui.jsx',
];
const WORDS = new Set(['placeholder', 'aria-label', 'title', 'label', 'button', 'hint', 'text', 'alt']);
const SKIP_FILES = /(^|[\\/])(te|te-admin|te-auto|dictionary)\.(js|json)$|i18n[\\/]|api\.js$/;
// Text that is not for readers: a business name, a message for WhatsApp, and
// notes for the developer.
const IGNORE = new Set([
  'English',
  'Fencing & Wood Works',
  'Hello, I need a quotation.',
  'You signed in as',
  'This page is only for',
  'The admin number is ADMIN_PHONE in backend/.env. After changing it, restart the backend, sign out and sign in again.',
]);
const IGNORE_START = /^(Dear |Hello \{|Photo \{|Remove \{|Design \{|Bearer)/;

function sources() {
  const found = [];
  const walk = (folder) => {
    for (const name of readdirSync(folder)) {
      const path = join(folder, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.jsx?$/.test(name) && !SKIP_FILES.test(path)) found.push(path);
    }
  };
  for (const folder of FOLDERS) walk(join(root, folder));
  for (const file of FILES) found.push(join(root, file));
  return found;
}

/** Text that a person reads: it starts with a capital and is not a code word. */
const readable = (text) =>
  text.length >= 2 &&
  text.length <= 300 &&
  /^[A-Z0-9←·.]/.test(text) &&
  /[a-z]/.test(text) &&
  !/\$\{|=>|:\/\/|^\/|\.js$|\.jsx$/.test(text);

export function collect() {
  const words = new Map();
  const interpolated = new Map();
  const add = (map, text, file) => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean || !readable(clean) || IGNORE.has(clean) || IGNORE_START.test(clean)) return;
    if (!map.has(clean)) map.set(clean, new Set());
    map.get(clean).add(relative(root, file).replaceAll('\\', '/'));
  };

  for (const file of sources()) {
    const code = readFileSync(file, 'utf8');
    const lang = file.endsWith('.jsx') ? 'jsx' : 'js';
    const tree = parseAst(code, { lang });

    const visit = (node, parent, key) => {
      if (!node || typeof node !== 'object') return;
      if (Array.isArray(node)) return node.forEach((child) => visit(child, parent, key));
      switch (node.type) {
        case 'JSXText':
          add(words, node.value, file);
          return;
        case 'Literal':
          if (typeof node.value !== 'string') return;
          if (parent?.type === 'ImportDeclaration' || parent?.type === 'ExportAllDeclaration') return;
          if (parent?.type === 'Property' && key === 'key') return;
          // Attributes such as className or type are not words.
          if (parent?.type === 'JSXAttribute' && !WORDS.has(parent.name.name)) return;
          add(words, node.value, file);
          return;
        case 'TemplateLiteral': {
          const text = node.quasis.map((q) => q.value.cooked).join('{}');
          if (node.expressions.length === 0) add(words, text, file);
          else if (/[A-Za-z]{3}/.test(node.quasis.map((q) => q.value.cooked).join(' '))) {
            add(interpolated, text, file);
          }
          node.expressions.forEach((e) => visit(e, node, 'expressions'));
          return;
        }
        default:
      }
      for (const [name, child] of Object.entries(node)) {
        if (name === 'type' || name === 'start' || name === 'end') continue;
        visit(child, node, name);
      }
    };
    visit(tree.body, tree, 'body');
  }
  return { words, interpolated };
}

async function known() {
  // Words written by hand, and words Google translated earlier.
  const hand = (await import(pathToFileURL(join(root, 'shared/te.js')).href)).TE;
  const admin = (await import(pathToFileURL(join(root, 'shared/te-admin.js')).href)).TE_ADMIN;
  const autoFile = join(root, 'shared/te-auto.json');
  const auto = existsSync(autoFile) ? JSON.parse(readFileSync(autoFile, 'utf8')) : {};
  return { hand: { ...admin, ...hand }, auto, autoFile };
}

const TEXT_LIMIT = 100; // texts in one request

async function translateAll(texts, key) {
  const base = process.env.GOOGLE_TRANSLATE_URL || 'https://translation.googleapis.com/language/translate/v2';
  const out = new Map();
  for (let i = 0; i < texts.length; i += TEXT_LIMIT) {
    const batch = texts.slice(i, i + TEXT_LIMIT);
    const response = await fetch(`${base}?key=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ q: batch, source: 'en', target: 'te', format: 'text' }),
      signal: AbortSignal.timeout(30_000),
    });
    const body = await response.json().catch(() => null);
    if (!response.ok) {
      // The error text can mention the key: show only Google's own message.
      throw new Error(`Google answered ${response.status}: ${body?.error?.message ?? 'no details'}`);
    }
    batch.forEach((text, index) => out.set(text, body.data.translations[index]?.translatedText ?? ''));
  }
  return out;
}

async function main() {
  const flags = new Set(process.argv.slice(2));
  const { words, interpolated } = collect();
  const { hand, auto, autoFile } = await known();
  const missing = [...words.keys()].filter((text) => !(text in hand) && !(text in auto)).sort();

  console.log(`${words.size} texts found; ${words.size - missing.length} already have Telugu, ${missing.length} do not.`);
  if (missing.length) {
    for (const text of missing) console.log(`  - ${text}   (${[...words.get(text)].join(', ')})`);
  }
  // Text with numbers or names inside needs tr() in the screen, to fit Telugu word order.
  const unfixed = [...interpolated.keys()].filter((text) => !(text in hand) && !(text in auto));
  if (unfixed.length) {
    console.log(`\n${unfixed.length} texts have a number or name inside. Use tr('... {0} ...', value) in the screen so they can be translated:`);
    for (const text of unfixed) console.log(`  ! ${text}   (${[...interpolated.get(text)].join(', ')})`);
  }

  if (flags.has('--check')) process.exit(missing.length || unfixed.length ? 1 : 0);
  if (!missing.length) return;

  const envFile = join(root, 'backend/.env');
  const settings = existsSync(envFile) ? parseEnv(readFileSync(envFile, 'utf8')) : {};
  const key = process.env.GOOGLE_TRANSLATE_API_KEY || settings.GOOGLE_TRANSLATE_API_KEY;
  if (!flags.has('--live')) {
    console.log('\nTest mode: nothing was sent. Run with --live to translate them with Google.');
    return;
  }
  if (!key) {
    console.error('\nSet GOOGLE_TRANSLATE_API_KEY in backend/.env first (see README, "Telugu").');
    process.exit(1);
  }

  const result = await translateAll(missing, key);
  let added = 0;
  const refused = [];
  for (const [text, telugu] of result) {
    // Numbers and names in {0} must come back untouched, or the text is not used.
    const holes = text.match(/\{\d\}/g) ?? [];
    if (!telugu.trim() || holes.some((hole) => !telugu.includes(hole))) refused.push(text);
    else {
      auto[text] = telugu;
      added++;
    }
  }
  const sorted = Object.fromEntries(Object.entries(auto).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(autoFile, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`\nAdded ${added} translations to shared/te-auto.json.`);
  if (refused.length) console.log(`Left in English (placeholder lost or empty answer): ${refused.join(' | ')}`);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) await main();

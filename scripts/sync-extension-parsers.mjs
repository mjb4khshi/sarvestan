import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const SOURCE_PATH = path.join(rootDir, 'src', 'services', 'behestan', 'sharedReportParsers.js');
const ANDROID_MIRROR_PATH = path.join(rootDir, 'sarvestan-android', 'src', 'services', 'behestan', 'sharedReportParsers.js');
const INTERCEPTOR_PATH = path.join(rootDir, 'public', 'behestanInterceptor.js');

export const BEGIN_MARKER = '// === BEGIN GENERATED SHARED REPORT PARSERS (DO NOT EDIT MANUALLY) ===';
export const END_MARKER = '// === END GENERATED SHARED REPORT PARSERS ===';

export function buildEmbeddedParserBlock(sourceCode) {
  const body = sourceCode
    .replace(/^\/\*\*[\s\S]*?\*\/\s*/m, '')
    .replace(/^\s*export\s+(?=(?:function|const|let|var)\s)/gm, '');

  const exportedNames = [...sourceCode.matchAll(/export\s+function\s+([a-zA-Z0-9_]+)/g)].map((m) => m[1]);
  const indented = body
    .trim()
    .split('\n')
    .map((line) => (line ? `  ${line}` : ''))
    .join('\n');

  return [
    BEGIN_MARKER,
    `  const __SARVESTAN_SHARED_PARSERS__ = (() => {`,
    indented,
    `    return { ${exportedNames.join(', ')} };`,
    `  })();`,
    `  ${END_MARKER}`.trimStart(),
  ].join('\n');
}

export function syncExtensionParsers({ checkOnly = false } = {}) {
  const sourceCode = fs.readFileSync(SOURCE_PATH, 'utf8');
  const interceptorCode = fs.readFileSync(INTERCEPTOR_PATH, 'utf8');

  const beginIdx = interceptorCode.indexOf(BEGIN_MARKER);
  const endIdx = interceptorCode.indexOf(END_MARKER);
  if (beginIdx === -1 || endIdx === -1 || endIdx <= beginIdx) {
    throw new Error('Markers for shared report parsers not found in public/behestanInterceptor.js');
  }

  const eol = interceptorCode.includes('\r\n') ? '\r\n' : '\n';
  const generatedBlock = buildEmbeddedParserBlock(sourceCode).replace(/\r?\n/g, eol);
  const before = interceptorCode.slice(0, beginIdx);
  const after = interceptorCode.slice(endIdx + END_MARKER.length);
  const nextInterceptor = `${before}${generatedBlock}${after}`.replace(/\r?\n/g, eol);

  const androidCode = fs.existsSync(ANDROID_MIRROR_PATH) ? fs.readFileSync(ANDROID_MIRROR_PATH, 'utf8') : '';
  const androidSynced = androidCode === sourceCode;
  const interceptorSynced = nextInterceptor === interceptorCode;

  if (checkOnly) {
    return { inSync: androidSynced && interceptorSynced, androidSynced, interceptorSynced };
  }

  if (!androidSynced) {
    fs.writeFileSync(ANDROID_MIRROR_PATH, sourceCode, 'utf8');
  }
  if (!interceptorSynced) {
    fs.writeFileSync(INTERCEPTOR_PATH, nextInterceptor, 'utf8');
  }
  return { inSync: true, updatedInterceptor: !interceptorSynced, updatedAndroid: !androidSynced };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const checkOnly = process.argv.includes('--check');
  const res = syncExtensionParsers({ checkOnly });
  if (checkOnly && !res.inSync) {
    console.error('[sync-extension-parsers] Out of sync:', res);
    process.exit(1);
  }
  console.log('[sync-extension-parsers]', res);
}

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import * as ui from '@lines-db/studio/ui';

const runtime = [
  'StudioProvider',
  'StudioDefaultLayout',
  'StudioTableList',
  'StudioTableSearch',
  'StudioSidebarToggle',
  'StudioSidebar',
  'StudioTableTitle',
  'StudioRowCount',
  'StudioRowFilter',
  'StudioViewSwitch',
  'StudioSchemaButton',
  'StudioReloadButton',
  'StudioAddRowButton',
  'StudioDeleteSelectedButton',
  'StudioSaveBar',
  'StudioSaveButton',
  'StudioDiscardButton',
  'StudioDataGrid',
  'StudioRowFormToggle',
  'StudioRowForm',
  'StudioNotifications',
  'StudioThemeToggle',
  'StudioSchemaDialog',
  'StudioSchemaPanel',
  'StudioNewRecordDialog',
  'StudioNewRecordForm',
  'useStudioState',
  'useStudioActions',
  'useStudioRowForm',
  'useStudioNewRecord',
  'useStudioCell',
  'useStudioTheme',
  'hashNavigation',
];

const types = [
  'StudioProviderProps',
  'Navigation',
  'Place',
  'PlaceState',
  'StudioState',
  'StudioActions',
  'RowRef',
  'StudioActionResult',
  'StudioRowFormModel',
  'StudioNewRecordModel',
  'StudioCellModel',
  'StudioThemeModel',
  'StudioCapabilities',
  'StudioChanges',
  'StudioRow',
  'StudioButtonProps',
  'StudioConditionalButtonProps',
  'StudioSearchProps',
  'StudioSearchText',
  'StudioTableListText',
  'StudioDataGridProps',
  'StudioNewRecordText',
  'StudioButtonText',
  'StudioDraft',
  'StudioEmptyReason',
  'StudioNotice',
  'StudioPartProps',
  'StudioRowCounts',
  'StudioStatus',
  'StudioVisibility',
  'Theme',
  'ValueView',
  'FieldModel',
  'FieldState',
  'RowFormText',
  'SchemaText',
];
assert.deepEqual(Object.keys(ui).sort(), [...runtime].sort());

const importer = fileURLToPath(new URL('./package-consumer.ts', import.meta.url));
for (const [module, moduleResolution] of [
  [ts.ModuleKind.ESNext, ts.ModuleResolutionKind.Bundler],
  [ts.ModuleKind.NodeNext, ts.ModuleResolutionKind.NodeNext],
]) {
  const options = {
    module,
    moduleResolution,
    target: ts.ScriptTarget.ES2022,
    strict: true,
    skipLibCheck: false,
    paths: { react: [fileURLToPath(new URL('../node_modules/@types/react/index.d.ts', import.meta.url))] },
    noEmit: true,
  };
  const resolved = ts.resolveModuleName(
    '@lines-db/studio/ui',
    importer,
    options,
    ts.sys,
    undefined,
    undefined,
    ts.ModuleKind.ESNext,
  ).resolvedModule;
  assert.ok(resolved?.resolvedFileName.endsWith('/ui-lib/types/entry.d.ts'));
  const program = ts.createProgram([resolved.resolvedFileName], options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  assert.equal(
    diagnostics.length,
    0,
    ts.formatDiagnosticsWithColorAndContext(diagnostics, {
      getCanonicalFileName: (file) => file,
      getCurrentDirectory: ts.sys.getCurrentDirectory,
      getNewLine: () => '\n',
    }),
  );

  const checker = program.getTypeChecker();
  const entry = checker.getSymbolAtLocation(program.getSourceFile(resolved.resolvedFileName));
  const exports = new Map(checker.getExportsOfModule(entry).map((symbol) => [symbol.name, symbol]));
  for (const name of [...runtime, ...types]) {
    assert.ok(exports.has(name), `Missing declaration export: ${name}`);
  }
  for (const name of ['Studio', 'StudioProps']) {
    assert.ok(!exports.has(name), `Unexpected declaration export: ${name}`);
  }
}
console.log('Verified Studio UI JavaScript and declaration exports');

const dom = new JSDOM(`
  <style>
    @layer theme {
      :root { --font-sans: Georgia, serif; --font-mono: Courier, monospace; }
    }
    @layer utilities {
      .font-sans { font-family: var(--font-sans); }
      .font-mono { font-family: var(--font-mono); }
    }
  </style>
  <article id="outside"><h1>Host heading</h1><button>Host button</button><div class="hidden">Host content</div></article>
  <article class="lines-db-studio" id="inside"><h1>Studio heading</h1><button>Studio button</button><div class="hidden">Studio content</div></article>
  <p class="font-sans">Host sans</p><p class="font-mono">Host mono</p>
  <div class="lines-db-studio"><p class="font-sans">Studio sans</p><p class="font-mono">Studio mono</p></div>
`);
const { document, getComputedStyle } = dom.window;
const stylesOf = (scope) => {
  const heading = getComputedStyle(document.querySelector(`${scope} h1`));
  const button = getComputedStyle(document.querySelector(`${scope} button`));
  const utility = getComputedStyle(document.querySelector(`${scope} .hidden`));
  return [heading.fontWeight, heading.marginBlockStart, button.borderStyle, button.backgroundColor, utility.display];
};
const outside = stylesOf('#outside');
const stylesheet = document.createElement('style');
stylesheet.textContent = readFileSync(new URL(import.meta.resolve('@lines-db/studio/ui/style.css')), 'utf8');
document.head.append(stylesheet);
assert.deepEqual(stylesOf('#outside'), outside);
const fontOf = (selector) => getComputedStyle(document.querySelector(selector)).fontFamily;
assert.equal(fontOf('body > .font-sans'), 'Georgia, serif');
assert.equal(fontOf('body > .font-mono'), 'Courier, monospace');
assert.match(fontOf('.lines-db-studio > .font-sans'), /^ui-sans-serif/);
assert.match(fontOf('.lines-db-studio > .font-mono'), /^ui-monospace/);
assert.equal(stylesOf('#inside')[0], '400');
assert.equal(stylesOf('#inside')[2], 'solid');
assert.equal(stylesOf('#inside')[4], 'none');
assert.equal(getComputedStyle(document.querySelector('#inside')).boxSizing, 'border-box');
dom.window.close();
console.log('Verified Studio stylesheet scope');

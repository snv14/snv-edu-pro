import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readFileSync } from 'node:fs';
import { SmartCorrectorSection } from '../src/components/SmartCorrectorSection';

test('the platform keeps its shell and embeds only the smart corrector in the memo section', () => {
  const html = renderToStaticMarkup(React.createElement(SmartCorrectorSection));
  assert.match(html, /<iframe/);
  assert.match(html, /src="\/mosahheh\.html"/);
  assert.match(html, /المصحح/);

  const appSource = readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
  assert.match(appSource, /<SmartCorrectorSection initialData=\{pendingCorrectionMemo\} \/>/);
  assert.doesNotMatch(appSource, /<CorrectionMemoDrawer/);
});

test('the standalone corrector accepts same-origin drafts and local file reads from the platform', () => {
  const html = readFileSync(new URL('../public/mosahheh.html', import.meta.url), 'utf8');
  const source = readFileSync(new URL('../public/mosahheh.js', import.meta.url), 'utf8');
  assert.match(html, /<script src="\/mosahheh\.js"><\/script>/);
  assert.doesNotMatch(html, /\son(click|change)=/);
  assert.match(source, /snv:load-correction-draft/);
  assert.match(source, /function applyPlatformDraft\(draft\)/);
  assert.match(source, /snv:read-correction-file/);
  assert.match(source, /event\.origin !== window\.location\.origin/);
  assert.match(source, /event\.source !== window\.parent/);
});

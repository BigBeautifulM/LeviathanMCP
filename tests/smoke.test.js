import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ProjectStore } from '../src/store.js';
import {
  validateProject,
  simulateState,
  diagnoseCss,
  newPoint,
  newScene,
  newSection,
  newChoice,
  newStory,
  newVnScene,
} from '../src/schema.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const serverEntry = path.resolve(__dirname, '../src/index.js');

function createFixtureWorkspace() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'leviathan-mcp-test-'));
  const pt = newPoint('가능성', 100);
  pt.id = 'pt_main';

  const sc1 = newScene('진입');
  sc1.id = 'sc_entry';
  const sc2 = newScene('외형');
  sc2.id = 'sc_look';

  const secRace = newSection('종족', sc1.id);
  secRace.id = 's_race';
  const chHuman = newChoice('인간');
  chHuman.id = 'c_human';
  chHuman.delta = { pt_main: 50 };
  const chGhost = newChoice('귀신');
  chGhost.id = 'c_ghost';
  secRace.choices.push(chHuman, chGhost);

  const secTrait = newSection('상제 수혜', sc2.id);
  secTrait.id = 's_trait';
  secTrait.veil = true;
  secTrait.cond = { mode: 'all', rules: [{ t: 'c', id: chHuman.id, not: false }] };

  const vnIntro = newVnScene('인간 진입 연출');
  vnIntro.id = 'vz_human';
  const preStory = newStory('인간 전용 연출', `pre:${sc2.id}`);
  preStory.vn = vnIntro.id;
  preStory.cond = { mode: 'all', rules: [{ t: 'c', id: chHuman.id, not: false }] };

  const doc = {
    format: 'galrim-cyoa',
    v: 2,
    exportedAt: Date.now(),
    project: {
      v: 2,
      id: 'p_test',
      title: '테스트 프로젝트',
      subtitle: '',
      version: 'V0.1',
      theme: {
        preset: 'moonlit',
        css: `.pl-card { --edge: #c4ccd4; }\n#pc-c_human { --edge: #e9b13a; }`,
      },
      points: [pt],
      scenes: [sc1, sc2],
      sections: [secRace, secTrait],
      stories: [preStory],
      endings: [],
      conds: [],
      vn: { v: 1, chars: [], bgs: [], sounds: [], scenes: [vnIntro], start: '', opts: {} },
    },
    images: {},
  };

  fs.writeFileSync(path.join(dir, 'sample.json'), JSON.stringify(doc), 'utf8');
  return dir;
}

test('validates project and simulates conditional section & pre-scene VN story', () => {
  const dir = createFixtureWorkspace();
  try {
    const store = new ProjectStore(dir);
    const info = store.load('sample.json');
    assert.equal(info.title, '테스트 프로젝트');

    const v = validateProject(store.doc);
    assert.equal(v.ok, true, `Validation errors: ${v.errors.join('; ')}`);

    const off = simulateState(store.doc.project, []);
    assert.equal(off.sections.find((s) => s.id === 's_trait').visible, false);
    assert.equal(off.scenes.find((s) => s.id === 'sc_look').preStories.length, 0);
    assert.equal(off.points[0].value, 100);

    const on = simulateState(store.doc.project, ['c_human']);
    assert.equal(on.sections.find((s) => s.id === 's_trait').visible, true);
    assert.equal(on.scenes.find((s) => s.id === 'sc_look').preStories.length, 1);
    assert.equal(on.points[0].value, 150);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('diagnoseCss detects syntax errors and unknown #pc-<id> selectors', () => {
  const dir = createFixtureWorkspace();
  try {
    const store = new ProjectStore(dir);
    store.load('sample.json');
    const p = store.doc.project;

    const okDiag = diagnoseCss(p.theme.css, p);
    assert.equal(okDiag.ok, true);
    assert.deepEqual(okDiag.brokenChoiceIds, []);

    const warnDiag = diagnoseCss('#pc-c_missing { color: red; }', p);
    assert.equal(warnDiag.ok, true);
    assert.deepEqual(warnDiag.brokenChoiceIds, ['c_missing']);

    const errDiag = diagnoseCss('.pl-card { color: red;', p);
    assert.equal(errDiag.ok, false);
    assert.ok(errDiag.errors.length > 0);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('MCP stdio end-to-end: 16 tools including custom CSS get/edit', async () => {
  const dir = createFixtureWorkspace();
  const transport = new StdioClientTransport({
    command: 'node',
    args: [serverEntry],
    env: { ...process.env, LEVIATHAN_WORKSPACE: dir },
  });
  const client = new Client({ name: 'test-client', version: '0.1.0' });
  await client.connect(transport);

  try {
    const { tools } = await client.listTools();
    assert.equal(tools.length, 16);

    await client.callTool({
      name: 'leviathan_load_project',
      arguments: { filePath: 'sample.json' },
    });

    const getCssRes = await client.callTool({
      name: 'leviathan_get_custom_css',
      arguments: {},
    });
    const cssInfo = JSON.parse(getCssRes.content[0].text);
    assert.equal(cssInfo.diagnostics.ok, true);
    assert.equal(cssInfo.choiceSelectors.length, 2);

    const patchRes = await client.callTool({
      name: 'leviathan_edit_custom_css',
      arguments: {
        mode: 'patch',
        target: '#e9b13a',
        replacement: '#f0b840',
        exportPath: 'theme.css',
      },
    });
    const patched = JSON.parse(patchRes.content[0].text);
    assert.equal(patched.applied, true);
    assert.ok(fs.readFileSync(path.join(dir, 'theme.css'), 'utf8').includes('#f0b840'));

    const badRes = await client.callTool({
      name: 'leviathan_edit_custom_css',
      arguments: { mode: 'append', css: '.broken { color: red;' },
    });
    const bad = JSON.parse(badRes.content[0].text);
    assert.equal(bad.applied, false);
    assert.equal(bad.diagnostics.ok, false);
  } finally {
    await client.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

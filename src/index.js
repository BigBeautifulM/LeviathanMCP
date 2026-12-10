#!/usr/bin/env node
import fs from 'node:fs';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import {
  newPoint,
  newScene,
  newSection,
  newChoice,
  newStory,
  newVnScene,
  newVnCmd,
  normCond,
  validateProject,
  simulateState,
  diagnoseCss,
} from './schema.js';
import { ProjectStore } from './store.js';

const workspace = process.env.LEVIATHAN_WORKSPACE || process.cwd();
const store = new ProjectStore(workspace);

const server = new McpServer({
  name: 'leviathan-mcp',
  version: '0.1.0',
});

const ruleSchema = z.object({
  t: z.enum(['c', 'p', 'n', 'q', 'g', 'r']),
  id: z.string().optional(),
  not: z.boolean().optional(),
  op: z.enum(['>=', '<=', '==', '!=', '>', '<']).optional(),
  v: z.number().optional(),
  mode: z.enum(['all', 'any']).optional(),
  n: z.number().optional(),
  rules: z.array(z.any()).optional(),
});

const condSchema = z.object({
  mode: z.enum(['all', 'any']).default('all'),
  rules: z.array(ruleSchema).default([]),
});

function ok(data) {
  return {
    content: [{ type: 'text', text: JSON.stringify(data, null, 2) }],
  };
}

function fail(err) {
  return {
    isError: true,
    content: [{ type: 'text', text: `Error: ${err?.message || String(err)}` }],
  };
}

/* 1. Load project */
server.tool(
  'leviathan_load_project',
  'Load a Leviathan (galrim-cyoa v2) JSON file from LEVIATHAN_WORKSPACE into the active memory session.',
  {
    filePath: z.string().describe('Relative or absolute path inside LEVIATHAN_WORKSPACE'),
  },
  async ({ filePath }) => {
    try {
      return ok(store.load(filePath));
    } catch (e) {
      return fail(e);
    }
  }
);

/* 2. Save project */
server.tool(
  'leviathan_save_project',
  'Validate (optional) and save the active Leviathan project session to disk.',
  {
    targetPath: z.string().optional().describe('Optional output path inside LEVIATHAN_WORKSPACE; defaults to loaded file'),
    skipValidation: z.boolean().optional().default(false),
  },
  async ({ targetPath, skipValidation }) => {
    try {
      const doc = store.requireDoc();
      const validation = validateProject(doc);
      if (!skipValidation && !validation.ok) {
        return ok({ saved: false, validation });
      }
      const saved = store.save(targetPath);
      return ok({ saved: true, ...saved, validation });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 3. Overview */
server.tool(
  'leviathan_get_overview',
  'Return a lightweight overview of the loaded project (scenes, sections, choices count, points, stories, VN scenes) without base64 image blobs.',
  {},
  async () => {
    try {
      const doc = store.requireDoc();
      const p = doc.project;
      return ok({
        filePath: store.filePath,
        revision: store.revision,
        title: p.title,
        subtitle: p.subtitle,
        version: p.version,
        points: (p.points || []).map((pt) => ({
          id: pt.id,
          name: pt.name,
          start: pt.start,
          color: pt.color,
          allowNeg: pt.allowNeg,
          hidden: pt.hidden,
        })),
        scenes: (p.scenes || []).map((sc) => ({
          id: sc.id,
          title: sc.title,
          ambient: sc.ambient,
          cond: sc.cond,
        })),
        sections: (p.sections || []).map((s) => ({
          id: s.id,
          title: s.title,
          scene: s.scene,
          min: s.min,
          max: s.max,
          cols: s.cols,
          ratio: s.ratio,
          veil: !!s.veil,
          keep: !!s.keep,
          cond: s.cond,
          choicesCount: (s.choices || []).length,
        })),
        stories: (p.stories || []).map((st) => ({
          id: st.id,
          title: st.title,
          at: st.at,
          vn: st.vn || null,
          cond: st.cond,
        })),
        vnScenes: ((p.vn && p.vn.scenes) || []).map((v) => ({
          id: v.id,
          title: v.title,
          cmdsCount: (v.cmds || []).length,
          next: v.next || '',
        })),
        imagesCount: Object.keys(doc.images || {}).length,
      });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 4. Get section */
server.tool(
  'leviathan_get_section',
  'Inspect a specific section and all of its choices, conditions, deltas, and image IDs.',
  {
    sectionId: z.string().describe('Section ID (e.g. swodk012g)'),
  },
  async ({ sectionId }) => {
    try {
      const p = store.requireDoc().project;
      const sec = (p.sections || []).find((s) => s.id === sectionId);
      if (!sec) throw new Error(`Section not found: ${sectionId}`);
      return ok(sec);
    } catch (e) {
      return fail(e);
    }
  }
);

/* 5. Get VN scene */
server.tool(
  'leviathan_get_vn_scene',
  'Inspect a specific VN scene and its command list.',
  {
    vnSceneId: z.string().describe('VN scene ID (e.g. vz5au2z7ar)'),
  },
  async ({ vnSceneId }) => {
    try {
      const p = store.requireDoc().project;
      const sc = ((p.vn && p.vn.scenes) || []).find((v) => v.id === vnSceneId);
      if (!sc) throw new Error(`VN scene not found: ${vnSceneId}`);
      return ok(sc);
    } catch (e) {
      return fail(e);
    }
  }
);

/* 6. Upsert scene */
server.tool(
  'leviathan_upsert_scene',
  'Create a new scene or update an existing scene by ID.',
  {
    id: z.string().optional().describe('Existing scene ID to update; omit to create new'),
    title: z.string().optional(),
    text: z.string().optional(),
    ambient: z.string().optional(),
    cond: condSchema.optional(),
  },
  async ({ id, title, text, ambient, cond }) => {
    try {
      const p = store.requireDoc().project;
      p.scenes = p.scenes || [];
      let sc = id ? p.scenes.find((x) => x.id === id) : null;
      let created = false;
      if (!sc) {
        sc = newScene(title || '');
        if (id) sc.id = id;
        p.scenes.push(sc);
        created = true;
      }
      if (title !== undefined) sc.title = title;
      if (text !== undefined) sc.text = text;
      if (ambient !== undefined) sc.ambient = ambient;
      if (cond !== undefined) sc.cond = normCond(cond);
      const revision = store.bump();
      return ok({ created, revision, scene: sc });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 7. Upsert section */
server.tool(
  'leviathan_upsert_section',
  'Create or update a section (supports scene assignment, min/max, layout, cols, ratio, cond, veil, keep).',
  {
    id: z.string().optional(),
    scene: z.string().optional().describe('Parent scene ID'),
    title: z.string().optional(),
    desc: z.string().optional(),
    min: z.number().int().min(0).optional(),
    max: z.number().int().min(0).optional(),
    cols: z.number().int().min(0).max(6).optional(),
    ratio: z.string().optional(),
    size: z.enum(['s', 'm', 'l']).optional(),
    veil: z.boolean().optional().describe('Show locked section with unmet condition hint'),
    keep: z.boolean().optional().describe('Keep picked choices even when section becomes hidden'),
    cond: condSchema.optional(),
  },
  async (args) => {
    try {
      const p = store.requireDoc().project;
      p.sections = p.sections || [];
      let sec = args.id ? p.sections.find((x) => x.id === args.id) : null;
      let created = false;
      if (!sec) {
        const defaultScene = args.scene || (p.scenes[0] && p.scenes[0].id) || '';
        sec = newSection(args.title || '새 섹션', defaultScene);
        if (args.id) sec.id = args.id;
        p.sections.push(sec);
        created = true;
      }
      for (const k of ['scene', 'title', 'desc', 'min', 'max', 'cols', 'ratio', 'size', 'veil', 'keep']) {
        if (args[k] !== undefined) sec[k] = args[k];
      }
      if (args.cond !== undefined) sec.cond = normCond(args.cond);
      const revision = store.bump();
      return ok({ created, revision, section: { ...sec, choicesCount: (sec.choices || []).length } });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 8. Upsert choice */
server.tool(
  'leviathan_upsert_choice',
  'Create or update a choice inside a section (supports desc, delta, req, show, conflicts, after, image).',
  {
    sectionId: z.string().describe('Target section ID'),
    id: z.string().optional().describe('Existing choice ID to update; omit to create new'),
    title: z.string().optional(),
    kind: z.enum(['pick', 'auto', 'info', 'event']).optional(),
    desc: z.string().optional(),
    image: z.string().nullable().optional(),
    delta: z.record(z.number()).optional().describe('Point delta map, e.g. { "ptw1xauotw": -100 }'),
    req: condSchema.optional(),
    show: condSchema.optional(),
    conflicts: z.array(z.string()).optional(),
    afterTexts: z.array(z.string()).optional().describe('Texts shown after selection'),
  },
  async (args) => {
    try {
      const p = store.requireDoc().project;
      const sec = (p.sections || []).find((s) => s.id === args.sectionId);
      if (!sec) throw new Error(`Section not found: ${args.sectionId}`);
      sec.choices = sec.choices || [];
      let ch = args.id ? sec.choices.find((c) => c.id === args.id) : null;
      let created = false;
      if (!ch) {
        ch = newChoice(args.title || '새 선택지', args.kind || 'pick');
        if (args.id) ch.id = args.id;
        sec.choices.push(ch);
        created = true;
      }
      for (const k of ['title', 'kind', 'desc', 'image', 'delta', 'conflicts']) {
        if (args[k] !== undefined) ch[k] = args[k];
      }
      if (args.req !== undefined) ch.req = normCond(args.req);
      if (args.show !== undefined) ch.show = normCond(args.show);
      if (args.afterTexts !== undefined) {
        ch.after = { mode: 'add', texts: args.afterTexts };
      }
      const revision = store.bump();
      return ok({ created, revision, choice: ch });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 9. Upsert story (including conditional VN between scenes) */
server.tool(
  'leviathan_upsert_story',
  'Create or update a story fragment (supports pre:<sceneId>, <sceneId>, sec:<secId>, end, cond, and VN scene attachment).',
  {
    id: z.string().optional(),
    title: z.string().optional(),
    text: z.string().optional(),
    at: z.string().optional().describe('Placement: "pre:<sceneId>", "<sceneId>", "sec:<secId>", or "end"'),
    vn: z.string().nullable().optional().describe('VN scene ID to attach (e.g. vz5au2z7ar)'),
    vnAuto: z.boolean().optional(),
    cond: condSchema.optional(),
  },
  async (args) => {
    try {
      const p = store.requireDoc().project;
      p.stories = p.stories || [];
      let st = args.id ? p.stories.find((x) => x.id === args.id) : null;
      let created = false;
      if (!st) {
        st = newStory(args.title || '', args.at || 'end');
        if (args.id) st.id = args.id;
        p.stories.push(st);
        created = true;
      }
      for (const k of ['title', 'text', 'at']) {
        if (args[k] !== undefined) st[k] = args[k];
      }
      if (args.vn !== undefined) {
        if (args.vn === null || args.vn === '') {
          delete st.vn;
          delete st.vnAuto;
        } else {
          st.vn = args.vn;
        }
      }
      if (args.vnAuto !== undefined) st.vnAuto = args.vnAuto;
      if (args.cond !== undefined) st.cond = normCond(args.cond);
      const revision = store.bump();
      return ok({ created, revision, story: st });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 10. Upsert point */
server.tool(
  'leviathan_upsert_point',
  'Create or update a point type.',
  {
    id: z.string().optional(),
    name: z.string().optional(),
    start: z.number().optional(),
    color: z.string().optional(),
    allowNeg: z.boolean().optional(),
    hidden: z.boolean().optional(),
  },
  async (args) => {
    try {
      const p = store.requireDoc().project;
      p.points = p.points || [];
      let pt = args.id ? p.points.find((x) => x.id === args.id) : null;
      let created = false;
      if (!pt) {
        pt = newPoint(args.name || '포인트', args.start ?? 0);
        if (args.id) pt.id = args.id;
        p.points.push(pt);
        created = true;
      }
      for (const k of ['name', 'start', 'color', 'allowNeg', 'hidden']) {
        if (args[k] !== undefined) pt[k] = args[k];
      }
      const revision = store.bump();
      return ok({ created, revision, point: pt });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 11. Upsert VN scene & append commands */
server.tool(
  'leviathan_upsert_vn_scene',
  'Create or update a VN scene and optionally append commands (SAY, NARRATE, SET_BG, SHOW_CHARACTER, CONDITIONAL_JUMP, etc.).',
  {
    id: z.string().optional(),
    title: z.string().optional(),
    next: z.string().optional(),
    appendCmds: z
      .array(
        z.object({
          t: z.string(),
          data: z.record(z.any()).optional(),
        })
      )
      .optional(),
  },
  async ({ id, title, next, appendCmds }) => {
    try {
      const p = store.requireDoc().project;
      if (!p.vn) {
        p.vn = { v: 1, chars: [], bgs: [], sounds: [], scenes: [], start: '', opts: {} };
      }
      p.vn.scenes = p.vn.scenes || [];
      let sc = id ? p.vn.scenes.find((x) => x.id === id) : null;
      let created = false;
      if (!sc) {
        sc = newVnScene(title || '새 이야기');
        if (id) sc.id = id;
        p.vn.scenes.push(sc);
        created = true;
      }
      if (title !== undefined) sc.title = title;
      if (next !== undefined) sc.next = next;
      if (Array.isArray(appendCmds)) {
        for (const item of appendCmds) {
          sc.cmds.push(newVnCmd(item.t, item.data || {}));
        }
      }
      const revision = store.bump();
      return ok({ created, revision, vnScene: { id: sc.id, title: sc.title, cmdsCount: sc.cmds.length } });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 12. Attach image */
server.tool(
  'leviathan_attach_image',
  'Import a local image file (JPG/PNG/WebP/GIF) as a base64 l:... asset and optionally attach it to a choice or section.',
  {
    imagePath: z.string().describe('Path to image file inside LEVIATHAN_WORKSPACE'),
    targetType: z.enum(['none', 'choice', 'section']).optional().default('none'),
    targetId: z.string().optional().describe('Choice ID or Section ID when targetType is choice/section'),
  },
  async ({ imagePath, targetType, targetId }) => {
    try {
      const imported = store.importImageFile(imagePath);
      const p = store.requireDoc().project;
      let attached = null;
      if (targetType === 'section' && targetId) {
        const sec = (p.sections || []).find((s) => s.id === targetId);
        if (!sec) throw new Error(`Section not found: ${targetId}`);
        sec.image = imported.id;
        attached = { targetType, targetId };
      } else if (targetType === 'choice' && targetId) {
        let found = null;
        for (const s of p.sections || []) {
          const c = (s.choices || []).find((x) => x.id === targetId);
          if (c) { found = c; break; }
        }
        if (!found) throw new Error(`Choice not found: ${targetId}`);
        found.image = imported.id;
        attached = { targetType, targetId };
      }
      return ok({ ...imported, attached, revision: store.revision });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 13. Delete entity */
server.tool(
  'leviathan_delete_entity',
  'Delete a scene, section, choice, story, point, or vn_scene by ID.',
  {
    entityType: z.enum(['scene', 'section', 'choice', 'story', 'point', 'vn_scene']),
    id: z.string(),
  },
  async ({ entityType, id }) => {
    try {
      const p = store.requireDoc().project;
      let removed = false;
      if (entityType === 'scene') {
        const before = (p.scenes || []).length;
        p.scenes = (p.scenes || []).filter((x) => x.id !== id);
        removed = p.scenes.length < before;
      } else if (entityType === 'section') {
        const before = (p.sections || []).length;
        p.sections = (p.sections || []).filter((x) => x.id !== id);
        removed = p.sections.length < before;
      } else if (entityType === 'choice') {
        for (const s of p.sections || []) {
          const before = (s.choices || []).length;
          s.choices = (s.choices || []).filter((c) => c.id !== id);
          if (s.choices.length < before) removed = true;
        }
      } else if (entityType === 'story') {
        const before = (p.stories || []).length;
        p.stories = (p.stories || []).filter((x) => x.id !== id);
        removed = p.stories.length < before;
      } else if (entityType === 'point') {
        const before = (p.points || []).length;
        p.points = (p.points || []).filter((x) => x.id !== id);
        removed = p.points.length < before;
      } else if (entityType === 'vn_scene' && p.vn) {
        const before = (p.vn.scenes || []).length;
        p.vn.scenes = (p.vn.scenes || []).filter((x) => x.id !== id);
        removed = p.vn.scenes.length < before;
      }
      if (!removed) throw new Error(`${entityType} not found: ${id}`);
      const revision = store.bump();
      return ok({ deleted: true, entityType, id, revision });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 14. Validate & Simulate */
server.tool(
  'leviathan_validate_and_simulate',
  'Validate all ID/image/condition references in the loaded project and simulate point values, visible sections, and conditional pre-scene VN stories for given selected choice IDs.',
  {
    selectedChoiceIds: z.array(z.string()).optional().default([]),
  },
  async ({ selectedChoiceIds }) => {
    try {
      const doc = store.requireDoc();
      const validation = validateProject(doc);
      const simulation = simulateState(doc.project, selectedChoiceIds);
      return ok({ validation, simulation });
    } catch (e) {
      return fail(e);
    }
  }
);

/* 15. Get custom CSS & selector diagnostics */
server.tool(
  'leviathan_get_custom_css',
  'Read project.theme.css along with syntax/selector diagnostics and a helper map of #pc-<choiceId> selectors for the loaded project.',
  {
    includeChoiceSelectors: z.boolean().optional().default(true),
  },
  async ({ includeChoiceSelectors }) => {
    try {
      const p = store.requireDoc().project;
      const css = (p.theme && p.theme.css) || '';
      const diagnostics = diagnoseCss(css, p);
      const result = {
        css,
        diagnostics,
        commonSelectors: ['.pl', '.pl-scene', '.pl-sec', '.pl-sec.veiled', '.pl-card', '.pl-card:hover', '.pl-card.on', '.pl-card .im'],
      };
      if (includeChoiceSelectors) {
        result.choiceSelectors = (p.sections || []).flatMap((s) =>
          (s.choices || []).map((c) => ({
            section: s.title,
            choice: c.title,
            selector: `#pc-${c.id}`,
          }))
        );
      }
      return ok(result);
    } catch (e) {
      return fail(e);
    }
  }
);

/* 16. Edit custom CSS */
server.tool(
  'leviathan_edit_custom_css',
  'Edit project.theme.css via replace, append, patch (find/replace), or import_file; optionally export to a CSS file in LEVIATHAN_WORKSPACE and run CSS diagnostics.',
  {
    mode: z.enum(['replace', 'append', 'patch', 'import_file']),
    css: z.string().optional().describe('CSS content for replace or append mode'),
    target: z.string().optional().describe('Exact substring to find for patch mode'),
    replacement: z.string().optional().describe('Replacement string for patch mode'),
    importPath: z.string().optional().describe('CSS file path inside LEVIATHAN_WORKSPACE for import_file mode'),
    exportPath: z.string().optional().describe('Optional CSS file path inside LEVIATHAN_WORKSPACE to write the updated CSS'),
    allowSyntaxErrors: z.boolean().optional().default(false),
  },
  async ({ mode, css, target, replacement, importPath, exportPath, allowSyntaxErrors }) => {
    try {
      const p = store.requireDoc().project;
      if (!p.theme) p.theme = { css: '' };
      const prev = typeof p.theme.css === 'string' ? p.theme.css : '';
      let next = prev;

      if (mode === 'replace') {
        if (typeof css !== 'string') throw new Error('"css" is required for mode="replace".');
        next = css;
      } else if (mode === 'append') {
        if (typeof css !== 'string') throw new Error('"css" is required for mode="append".');
        next = prev ? `${prev.replace(/\s+$/, '')}\n\n${css}` : css;
      } else if (mode === 'patch') {
        if (typeof target !== 'string' || !target.length) {
          throw new Error('"target" is required for mode="patch".');
        }
        if (typeof replacement !== 'string') {
          throw new Error('"replacement" is required for mode="patch".');
        }
        if (!prev.includes(target)) {
          throw new Error('Target substring not found in project.theme.css.');
        }
        next = prev.split(target).join(replacement);
      } else if (mode === 'import_file') {
        if (!importPath) throw new Error('"importPath" is required for mode="import_file".');
        const resolved = store.resolveWorkspacePath(importPath);
        next = fs.readFileSync(resolved, 'utf8');
      }

      const diagnostics = diagnoseCss(next, p);
      if (!allowSyntaxErrors && !diagnostics.ok) {
        return ok({ applied: false, diagnostics });
      }

      p.theme.css = next;
      const revision = store.bump();
      let exportedTo = null;
      if (exportPath) {
        const outPath = store.resolveWorkspacePath(exportPath);
        fs.writeFileSync(outPath, next, 'utf8');
        exportedTo = outPath;
      }

      return ok({
        applied: true,
        mode,
        revision,
        exportedTo,
        diagnostics,
      });
    } catch (e) {
      return fail(e);
    }
  }
);

const transport = new StdioServerTransport();
await server.connect(transport);
console.error(`[leviathan-mcp] Ready (workspace=${workspace})`);

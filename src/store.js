import fs from 'node:fs';
import path from 'node:path';
import { nid } from './schema.js';

export class ProjectStore {
  constructor(workspaceDir) {
    this.workspaceDir = path.resolve(workspaceDir || process.cwd());
    this.filePath = null;
    this.doc = null;
    this.revision = 0;
  }

  resolveWorkspacePath(relOrAbs) {
    const candidate = path.isAbsolute(relOrAbs)
      ? path.resolve(relOrAbs)
      : path.resolve(this.workspaceDir, relOrAbs);
    const rel = path.relative(this.workspaceDir, candidate);
    if (rel.startsWith('..') || path.isAbsolute(rel)) {
      throw new Error(
        `Path "${relOrAbs}" is outside LEVIATHAN_WORKSPACE (${this.workspaceDir}).`
      );
    }
    return candidate;
  }

  load(filePath) {
    const resolved = this.resolveWorkspacePath(filePath);
    const raw = fs.readFileSync(resolved, 'utf8');
    const doc = JSON.parse(raw);
    if (!doc || doc.format !== 'galrim-cyoa' || !doc.project) {
      throw new Error('Not a valid Leviathan (galrim-cyoa v2) JSON file.');
    }
    if (!doc.images || typeof doc.images !== 'object') {
      doc.images = {};
    }
    this.filePath = resolved;
    this.doc = doc;
    this.revision = 1;
    return {
      filePath: this.filePath,
      revision: this.revision,
      title: doc.project.title,
      version: doc.project.version,
      scenes: (doc.project.scenes || []).length,
      sections: (doc.project.sections || []).length,
      stories: (doc.project.stories || []).length,
      images: Object.keys(doc.images).length,
    };
  }

  requireDoc() {
    if (!this.doc || !this.doc.project) {
      throw new Error('No project loaded. Call leviathan_load_project first.');
    }
    return this.doc;
  }

  bump() {
    this.revision += 1;
    if (this.doc && this.doc.project) {
      this.doc.project.updatedAt = Date.now();
    }
    return this.revision;
  }

  save(targetPath) {
    const doc = this.requireDoc();
    const outPath = targetPath
      ? this.resolveWorkspacePath(targetPath)
      : this.filePath;
    if (!outPath) {
      throw new Error('No target path specified for save.');
    }
    doc.exportedAt = Date.now();
    fs.writeFileSync(outPath, JSON.stringify(doc), 'utf8');
    this.filePath = outPath;
    return {
      filePath: outPath,
      revision: this.revision,
      bytes: fs.statSync(outPath).size,
      exportedAt: doc.exportedAt,
    };
  }

  importImageFile(imagePath) {
    const doc = this.requireDoc();
    const resolved = this.resolveWorkspacePath(imagePath);
    const buf = fs.readFileSync(resolved);
    const ext = path.extname(resolved).toLowerCase();
    const mimeMap = {
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png': 'image/png',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
    };
    const mime = mimeMap[ext];
    if (!mime) {
      throw new Error(`Unsupported image extension "${ext}".`);
    }
    const id = 'l:' + nid('i') + Date.now().toString(36);
    doc.images[id] = `data:${mime};base64,${buf.toString('base64')}`;
    this.bump();
    return { id, mime, bytes: buf.length };
  }
}

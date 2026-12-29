const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const need = (file, pattern, message) => {
  if (!pattern.test(read(file))) throw new Error(`${file}: ${message}`);
};
need('src/main/db/index.ts', /CREATE TABLE series\b/, 'series schema missing');
need('src/main/db/index.ts', /series_id TEXT/, 'project series relation missing');
need('src/shared/types.ts', /export interface Series\b/, 'Series type missing');
need('src/shared/types.ts', /seriesId: string \| null/, 'project series link missing');
need('src/main/repo.ts', /export function createNextEpisode\b/, 'episode creation missing');
need('src/main/repo.ts', /export function seriesOverview\b/, 'series overview missing');
need('src/main/ipc.ts', /series:next/, 'series next IPC missing');
need('src/preload/index.ts', /series:/, 'series preload missing');
need('src/main/story.ts', /cliffhanger/, 'series script continuity missing');
need('src/renderer/src/pages/Home.tsx', /Series/, 'dashboard series choice missing');
need('src/renderer/src/pages/project/IdeaStep.tsx', /Episode terakhir/, 'episode final UI missing');
console.log('series contract: ok');

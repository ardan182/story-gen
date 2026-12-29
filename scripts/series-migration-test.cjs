const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const Database = require('better-sqlite3');
const source = fs.readFileSync(path.join(__dirname, '..', 'src', 'main', 'db', 'index.ts'), 'utf8');
const marker = '// Series: each project remains one independently rendered episode.';
const start = source.indexOf(marker);
if (start < 0) throw new Error('series migration not found');
const firstTick = source.indexOf('`', start);
const lastTick = source.indexOf('`', firstTick + 1);
const migration = source.slice(firstTick + 1, lastTick);
const file = path.join(os.tmpdir(), `pabrik-series-${process.pid}.db`);
try {
  const db = new Database(file);
  db.exec("CREATE TABLE projects (id TEXT PRIMARY KEY, title TEXT); INSERT INTO projects VALUES ('old', 'Old project')");
  db.exec(migration);
  const cols = db.prepare('PRAGMA table_info(projects)').all().map((c) => c.name);
  for (const col of ['series_id', 'episode_number', 'series_json']) if (!cols.includes(col)) throw new Error(`missing ${col}`);
  db.prepare("INSERT INTO series (id, title, premise, created_at, updated_at) VALUES ('s1', 'Judul', 'Premis', 1, 1)").run();
  db.prepare("UPDATE projects SET series_id = 's1', episode_number = 1, series_json = '{\"final\":false}' WHERE id = 'old'").run();
  const row = db.prepare('SELECT series_id, episode_number, series_json FROM projects WHERE id = ?').get('old');
  if (row.series_id !== 's1' || row.episode_number !== 1) throw new Error('series linkage did not persist');
  console.log('series migration: ok');
  db.close();
} finally { try { fs.unlinkSync(file); } catch {} }

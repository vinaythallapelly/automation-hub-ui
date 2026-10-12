import express from 'express';
import cors from 'cors';
import * as fs from 'fs';
import * as path from 'path';
import { runTestSuite } from './playwrightRunner';

const app = express();
const PORT = process.env.PORT || 5000;
const DB_PATH = path.join(__dirname, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// Ensure public directory exists
fs.mkdirSync(PUBLIC_DIR, { recursive: true });

app.use(cors());
app.use(express.json());

// Serve Sandbox Storefront and Screenshots static assets
app.use(express.static(PUBLIC_DIR));

// DB helper functions
function readDb(): any {
  try {
    if (!fs.existsSync(DB_PATH)) {
      return {
        environments: [],
        suites: [],
        runs: [],
        schedules: [],
        sapScripts: [],
        apiCollections: [],
        artifacts: [],
        flags: [],
        auditLogs: [],
        notifications: [],
        users: []
      };
    }
    const raw = fs.readFileSync(DB_PATH, 'utf8');
    return JSON.parse(raw);
  } catch (err) {
    console.error('Error reading db.json:', err);
    return {};
  }
}

function writeDb(data: any) {
  try {
    fs.writeFileSync(DB_PATH, JSON.stringify(data, null, 2), 'utf8');
  } catch (err) {
    console.error('Error writing db.json:', err);
  }
}

// REST CRUD Generator Helper
function registerEntityRoutes(entityKey: string, routeName: string) {
  // LIST
  app.get(`/api/${routeName}`, (req, res) => {
    const db = readDb();
    res.json(db[entityKey] || []);
  });

  // CREATE
  app.post(`/api/${routeName}`, (req, res) => {
    const db = readDb();
    const newEntity = {
      id: req.body.id || `${routeName.substring(0, 3)}-${Math.random().toString(36).substr(2, 9)}`,
      ...req.body
    };
    if (!db[entityKey]) db[entityKey] = [];
    db[entityKey].unshift(newEntity);
    writeDb(db);
    res.status(201).json(newEntity);
  });

  // UPDATE
  app.put(`/api/${routeName}/:id`, (req, res) => {
    const { id } = req.params;
    const db = readDb();
    const list = db[entityKey] || [];
    const index = list.findIndex((item: any) => item.id === id);
    if (index === -1) {
      return res.status(404).json({ error: `${entityKey} entity not found` });
    }
    list[index] = { ...list[index], ...req.body };
    writeDb(db);
    res.json(list[index]);
  });

  // DELETE
  app.delete(`/api/${routeName}/:id`, (req, res) => {
    const { id } = req.params;
    const db = readDb();
    const list = db[entityKey] || [];
    db[entityKey] = list.filter((item: any) => item.id !== id);
    writeDb(db);
    res.status(204).send();
  });
}

// Register standard endpoints
registerEntityRoutes('environments', 'environments');
registerEntityRoutes('suites', 'suites');
registerEntityRoutes('schedules', 'schedules');
registerEntityRoutes('sapScripts', 'sapScripts');
registerEntityRoutes('apiCollections', 'apiCollections');
registerEntityRoutes('artifacts', 'artifacts');
registerEntityRoutes('flags', 'flags');
registerEntityRoutes('auditLogs', 'auditLogs');
registerEntityRoutes('notifications', 'notifications');
registerEntityRoutes('users', 'users');

// Health Check
app.get('/api/health', (req, res) => {
  res.json({ status: 'ok', serverTime: new Date().toISOString() });
});

// Runs Endpoint List
app.get('/api/runs', (req, res) => {
  const db = readDb();
  res.json(db.runs || []);
});

// Runs Endpoint Create (Trigger Playwright Test Run!)
app.post('/api/runs', (req, res) => {
  const db = readDb();
  const runId = req.body.id || `run-${Math.random().toString(36).substr(2, 9)}`;
  
  // Resolve Suite & Env info
  const suiteId = req.body.suite_id;
  const suite = db.suites.find((s: any) => s.id === suiteId);
  const suiteName = suite ? suite.name : 'Unknown Suite';
  const environmentId = req.body.environment_id || (suite ? suite.environment_id : 'env-1');
  const env = db.environments.find((e: any) => e.id === environmentId);
  const environmentName = env ? env.name : 'Unknown Environment';
  
  const newRun = {
    id: runId,
    suite_id: suiteId,
    suite_name: suiteName,
    environment_id: environmentId,
    environment_name: environmentName,
    status: 'queued',
    progress: 0,
    total_tests: req.body.total_tests || (suite ? suite.test_count : 10),
    passed_tests: 0,
    failed_tests: 0,
    skipped_tests: 0,
    duration_ms: 0,
    started_at: new Date().toISOString(),
    triggered_by: req.body.triggered_by || 'manual',
    logs: `[${new Date().toLocaleTimeString()}] INFO - Trigger request received. Resolving execution queue...\n`,
    steps: []
  };

  db.runs.unshift(newRun);
  writeDb(db);

  // Return the queued run object immediately to avoid timeouts
  res.status(202).json(newRun);

  // Run the Playwright execution asynchronously in the background (Non-blocking!)
  // This allows concurrent runs to execute in parallel contexts!
  runTestSuite(runId, suiteId, environmentId, DB_PATH, PUBLIC_DIR)
    .then(() => {
      console.log(`Async execution of Run ${runId} finished successfully.`);
    })
    .catch((err) => {
      console.error(`Async execution of Run ${runId} encountered an error:`, err);
    });
});

// Runs Endpoint Delete
app.delete('/api/runs/:id', (req, res) => {
  const { id } = req.params;
  const db = readDb();
  db.runs = (db.runs || []).filter((r: any) => r.id !== id);
  writeDb(db);
  res.status(204).send();
});

// Direct log downloader endpoint
app.get('/artifacts/logs/:filename', (req, res) => {
  const filePath = path.join(PUBLIC_DIR, 'artifacts', 'logs', req.params.filename);
  if (fs.existsSync(filePath)) {
    res.setHeader('Content-Type', 'text/plain');
    res.sendFile(filePath);
  } else {
    res.status(404).send('Log file not found');
  }
});

// App Startup
app.listen(PORT, () => {
  console.log(`==================================================`);
  console.log(`🚀 Automation Backend Server listening on port ${PORT}`);
  console.log(`📁 Static files folder served from: ${PUBLIC_DIR}`);
  console.log(`🔗 Sandbox storefront page: http://localhost:${PORT}/sandbox.html`);
  console.log(`==================================================`);
});

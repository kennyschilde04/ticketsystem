const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 4173;

const DATA_DIR = path.join(__dirname, "data");
const TICKETS_DIR = path.join(DATA_DIR, "tickets");
const IDEAS_DIR = path.join(DATA_DIR, "ideas");
const NODES_DIR = path.join(IDEAS_DIR, "nodes");
const EDGES_FILE = path.join(IDEAS_DIR, "edges.json");

for (const dir of [DATA_DIR, TICKETS_DIR, IDEAS_DIR, NODES_DIR]) {
  fs.mkdirSync(dir, { recursive: true });
}
if (!fs.existsSync(EDGES_FILE)) {
  fs.writeFileSync(EDGES_FILE, "[]\n");
}

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}_${crypto.randomBytes(3).toString("hex")}`;
}

function writeJsonAtomic(filePath, data) {
  const tmp = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data, null, 2) + "\n");
  fs.renameSync(tmp, filePath);
}

function readJsonDir(dir) {
  return fs
    .readdirSync(dir)
    .filter((f) => f.endsWith(".json"))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, f), "utf8")));
}

// ---------- Tickets ----------

app.get("/api/tickets", (req, res) => {
  const tickets = readJsonDir(TICKETS_DIR).sort(
    (a, b) => new Date(b.createdAt) - new Date(a.createdAt)
  );
  res.json(tickets);
});

app.post("/api/tickets", (req, res) => {
  const { title, description, priority, tags, assignee, createdBy } = req.body;
  if (!title || !title.trim()) {
    return res.status(400).json({ error: "Titel ist erforderlich." });
  }
  const now = new Date().toISOString();
  const ticket = {
    id: newId("t"),
    title: title.trim(),
    description: (description || "").trim(),
    status: "todo",
    priority: ["low", "medium", "high"].includes(priority) ? priority : "medium",
    tags: Array.isArray(tags) ? tags.filter(Boolean) : [],
    assignee: (assignee || "").trim(),
    createdBy: (createdBy || "").trim(),
    createdAt: now,
    updatedAt: now,
  };
  writeJsonAtomic(path.join(TICKETS_DIR, `${ticket.id}.json`), ticket);
  res.status(201).json(ticket);
});

app.put("/api/tickets/:id", (req, res) => {
  const file = path.join(TICKETS_DIR, `${req.params.id}.json`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Ticket nicht gefunden." });
  const current = JSON.parse(fs.readFileSync(file, "utf8"));
  const allowed = ["title", "description", "status", "priority", "tags", "assignee"];
  for (const key of allowed) {
    if (key in req.body) current[key] = req.body[key];
  }
  current.updatedAt = new Date().toISOString();
  writeJsonAtomic(file, current);
  res.json(current);
});

app.delete("/api/tickets/:id", (req, res) => {
  const file = path.join(TICKETS_DIR, `${req.params.id}.json`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Ticket nicht gefunden." });
  fs.unlinkSync(file);
  res.status(204).end();
});

// ---------- Ideas / Mindmap ----------

app.get("/api/ideas", (req, res) => {
  const nodes = readJsonDir(NODES_DIR);
  const edges = JSON.parse(fs.readFileSync(EDGES_FILE, "utf8"));
  res.json({ nodes, edges });
});

app.post("/api/ideas/nodes", (req, res) => {
  const { text, x, y, color } = req.body;
  const now = new Date().toISOString();
  const node = {
    id: newId("n"),
    text: (text || "Neue Idee").trim(),
    x: Number.isFinite(x) ? x : 100,
    y: Number.isFinite(y) ? y : 100,
    color: color || "#2f5fdb",
    createdAt: now,
    updatedAt: now,
  };
  writeJsonAtomic(path.join(NODES_DIR, `${node.id}.json`), node);
  res.status(201).json(node);
});

app.put("/api/ideas/nodes/:id", (req, res) => {
  const file = path.join(NODES_DIR, `${req.params.id}.json`);
  if (!fs.existsSync(file)) return res.status(404).json({ error: "Notiz nicht gefunden." });
  const current = JSON.parse(fs.readFileSync(file, "utf8"));
  const allowed = ["text", "x", "y", "color"];
  for (const key of allowed) {
    if (key in req.body) current[key] = req.body[key];
  }
  current.updatedAt = new Date().toISOString();
  writeJsonAtomic(file, current);
  res.json(current);
});

app.delete("/api/ideas/nodes/:id", (req, res) => {
  const file = path.join(NODES_DIR, `${req.params.id}.json`);
  if (fs.existsSync(file)) fs.unlinkSync(file);
  const edges = JSON.parse(fs.readFileSync(EDGES_FILE, "utf8"));
  const remaining = edges.filter((e) => e.from !== req.params.id && e.to !== req.params.id);
  writeJsonAtomic(EDGES_FILE, remaining);
  res.status(204).end();
});

app.post("/api/ideas/edges", (req, res) => {
  const { from, to } = req.body;
  if (!from || !to || from === to) {
    return res.status(400).json({ error: "Ungültige Verbindung." });
  }
  const edges = JSON.parse(fs.readFileSync(EDGES_FILE, "utf8"));
  const exists = edges.some(
    (e) => (e.from === from && e.to === to) || (e.from === to && e.to === from)
  );
  if (exists) return res.status(200).json(edges);
  edges.push({ id: newId("e"), from, to });
  writeJsonAtomic(EDGES_FILE, edges);
  res.status(201).json(edges);
});

app.delete("/api/ideas/edges/:id", (req, res) => {
  const edges = JSON.parse(fs.readFileSync(EDGES_FILE, "utf8"));
  const remaining = edges.filter((e) => e.id !== req.params.id);
  writeJsonAtomic(EDGES_FILE, remaining);
  res.status(204).end();
});

// ---------- Git Sync ----------

const { execFile } = require("child_process");

function runGit(args) {
  return new Promise((resolve) => {
    execFile("git", args, { cwd: __dirname }, (error, stdout, stderr) => {
      resolve({ ok: !error, stdout: stdout || "", stderr: stderr || "", error: error ? error.message : null });
    });
  });
}

app.get("/api/sync/status", async (req, res) => {
  const status = await runGit(["status", "--porcelain"]);
  const branch = await runGit(["rev-parse", "--abbrev-ref", "HEAD"]);
  let ahead = 0, behind = 0;
  const counts = await runGit(["rev-list", "--left-right", "--count", "HEAD...@{u}"]);
  if (counts.ok) {
    const parts = counts.stdout.trim().split(/\s+/).map(Number);
    if (parts.length === 2) [ahead, behind] = parts;
  }
  res.json({
    changed: status.ok ? status.stdout.split("\n").filter(Boolean).length : 0,
    branch: branch.stdout.trim(),
    ahead,
    behind,
    hasUpstream: counts.ok,
  });
});

app.post("/api/sync/pull", async (req, res) => {
  const result = await runGit(["pull", "--ff-only"]);
  res.json(result);
});

app.post("/api/sync/push", async (req, res) => {
  const message = (req.body && req.body.message) || "Update Tickets & Ideen";
  await runGit(["add", "data"]);
  const commit = await runGit(["commit", "-m", message]);
  const push = await runGit(["push"]);
  res.json({ commit, push });
});

app.listen(PORT, () => {
  console.log(`Ticketsystem läuft auf http://localhost:${PORT}`);
});

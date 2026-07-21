"use strict";

/* ---------------- helpers ---------------- */

const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => Array.from(document.querySelectorAll(sel));

async function api(method, url, body) {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok && res.status !== 204) {
    let msg = res.statusText;
    try { msg = (await res.json()).error || msg; } catch (_) {}
    throw new Error(msg);
  }
  if (res.status === 204) return null;
  return res.json();
}

let toastTimer = null;
function toast(message) {
  const el = $("#toast");
  el.textContent = message;
  el.classList.add("is-visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2600);
}

/* ---------------- theme ---------------- */

function initTheme() {
  const saved = localStorage.getItem("ticketsystem-theme");
  if (saved) document.documentElement.setAttribute("data-theme", saved);
  $("#btn-theme").addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme")
      || (matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
    const next = current === "dark" ? "light" : "dark";
    document.documentElement.setAttribute("data-theme", next);
    localStorage.setItem("ticketsystem-theme", next);
  });
}

/* ---------------- tabs ---------------- */

function initTabs() {
  $$(".tab").forEach((tab) => {
    tab.addEventListener("click", () => {
      $$(".tab").forEach((t) => { t.classList.remove("is-active"); t.setAttribute("aria-selected", "false"); });
      tab.classList.add("is-active");
      tab.setAttribute("aria-selected", "true");
      const view = tab.dataset.view;
      $$(".view").forEach((v) => v.classList.remove("is-active"));
      $(`#view-${view}`).classList.add("is-active");
      if (view === "mindmap") renderMindmap();
    });
  });
}

/* ---------------- tickets ---------------- */

let tickets = [];
let editingTicketId = null;

async function loadTickets() {
  tickets = await api("GET", "/api/tickets");
  renderBoard();
}

function matchesFilters(t) {
  const q = $("#search-input").value.trim().toLowerCase();
  const prio = $("#filter-priority").value;
  if (prio && t.priority !== prio) return false;
  if (!q) return true;
  return t.title.toLowerCase().includes(q) || t.description.toLowerCase().includes(q);
}

const PRIORITY_LABEL = { high: "Hoch", medium: "Mittel", low: "Niedrig" };

function ticketCard(t) {
  const card = document.createElement("div");
  card.className = "card" + (t.status === "done" ? " is-done" : "");
  card.draggable = true;
  card.dataset.id = t.id;

  const top = document.createElement("div");
  top.className = "card-top";

  const check = document.createElement("button");
  check.type = "button";
  check.className = "card-check" + (t.status === "done" ? " is-checked" : "");
  check.innerHTML = t.status === "done"
    ? '<svg width="10" height="10" viewBox="0 0 10 10"><path d="M1 5l2.7 2.7L9 2" stroke="white" stroke-width="1.6" fill="none"/></svg>'
    : "";
  check.title = "Erledigt umschalten";
  check.addEventListener("click", (e) => {
    e.stopPropagation();
    toggleDone(t);
  });

  const title = document.createElement("div");
  title.className = "card-title";
  title.textContent = t.title;

  top.append(check, title);
  card.appendChild(top);

  if (t.description) {
    const desc = document.createElement("div");
    desc.className = "card-desc";
    desc.textContent = t.description;
    card.appendChild(desc);
  }

  const meta = document.createElement("div");
  meta.className = "card-meta";
  const badge = document.createElement("span");
  badge.className = `badge badge-${t.priority}`;
  badge.textContent = PRIORITY_LABEL[t.priority] || t.priority;
  meta.appendChild(badge);
  (t.tags || []).forEach((tag) => {
    const el = document.createElement("span");
    el.className = "tag";
    el.textContent = tag;
    meta.appendChild(el);
  });
  if (t.assignee) {
    const a = document.createElement("span");
    a.className = "card-assignee";
    a.textContent = t.assignee;
    meta.appendChild(a);
  }
  card.appendChild(meta);

  card.addEventListener("click", () => openTicketDialog(t));

  card.addEventListener("dragstart", (e) => {
    card.classList.add("is-dragging");
    e.dataTransfer.setData("text/plain", t.id);
    e.dataTransfer.effectAllowed = "move";
  });
  card.addEventListener("dragend", () => card.classList.remove("is-dragging"));

  return card;
}

async function toggleDone(t) {
  const nextStatus = t.status === "done" ? "todo" : "done";
  const updated = await api("PUT", `/api/tickets/${t.id}`, { status: nextStatus });
  const idx = tickets.findIndex((x) => x.id === t.id);
  if (idx !== -1) tickets[idx] = updated;
  renderBoard();
}

function renderBoard() {
  const columns = { todo: $("#list-todo"), "in-progress": $("#list-in-progress"), done: $("#list-done") };
  const counts = { todo: 0, "in-progress": 0, done: 0 };
  Object.values(columns).forEach((el) => (el.innerHTML = ""));

  tickets.filter(matchesFilters).forEach((t) => {
    counts[t.status] = (counts[t.status] || 0) + 1;
    columns[t.status]?.appendChild(ticketCard(t));
  });

  Object.entries(columns).forEach(([status, el]) => {
    if (!el.children.length) {
      const empty = document.createElement("div");
      empty.className = "empty-col";
      empty.textContent = "Keine Tickets";
      el.appendChild(empty);
    }
  });

  $("#count-todo").textContent = counts.todo;
  $("#count-in-progress").textContent = counts["in-progress"];
  $("#count-done").textContent = counts.done;
}

function initDragAndDrop() {
  $$(".column-list").forEach((zone) => {
    zone.addEventListener("dragover", (e) => {
      e.preventDefault();
      zone.classList.add("is-dragover");
    });
    zone.addEventListener("dragleave", () => zone.classList.remove("is-dragover"));
    zone.addEventListener("drop", async (e) => {
      e.preventDefault();
      zone.classList.remove("is-dragover");
      const id = e.dataTransfer.getData("text/plain");
      const status = zone.dataset.dropzone;
      const t = tickets.find((x) => x.id === id);
      if (!t || t.status === status) return;
      const updated = await api("PUT", `/api/tickets/${id}`, { status });
      const idx = tickets.findIndex((x) => x.id === id);
      tickets[idx] = updated;
      renderBoard();
    });
  });
}

function openTicketDialog(ticket) {
  editingTicketId = ticket ? ticket.id : null;
  $("#ticket-dialog-title").textContent = ticket ? "Ticket bearbeiten" : "Neues Ticket";
  $("#field-title").value = ticket ? ticket.title : "";
  $("#field-description").value = ticket ? ticket.description : "";
  $("#field-priority").value = ticket ? ticket.priority : "medium";
  $("#field-assignee").value = ticket ? ticket.assignee : "";
  $("#field-tags").value = ticket ? (ticket.tags || []).join(", ") : "";
  $("#btn-delete-ticket").hidden = !ticket;
  $("#ticket-dialog").showModal();
  $("#field-title").focus();
}

function initTicketDialog() {
  $("#btn-new-ticket").addEventListener("click", () => openTicketDialog(null));
  $("#btn-cancel-ticket").addEventListener("click", () => $("#ticket-dialog").close());

  $("#btn-delete-ticket").addEventListener("click", async () => {
    if (!editingTicketId) return;
    await api("DELETE", `/api/tickets/${editingTicketId}`);
    tickets = tickets.filter((t) => t.id !== editingTicketId);
    renderBoard();
    $("#ticket-dialog").close();
    toast("Ticket gelöscht.");
  });

  $("#ticket-form").addEventListener("submit", async (e) => {
    e.preventDefault();
    const payload = {
      title: $("#field-title").value,
      description: $("#field-description").value,
      priority: $("#field-priority").value,
      assignee: $("#field-assignee").value,
      tags: $("#field-tags").value.split(",").map((s) => s.trim()).filter(Boolean),
    };
    if (editingTicketId) {
      const updated = await api("PUT", `/api/tickets/${editingTicketId}`, payload);
      const idx = tickets.findIndex((t) => t.id === editingTicketId);
      tickets[idx] = updated;
      toast("Ticket aktualisiert.");
    } else {
      const created = await api("POST", "/api/tickets", payload);
      tickets.unshift(created);
      toast("Ticket erstellt.");
    }
    renderBoard();
    $("#ticket-dialog").close();
  });

  $("#search-input").addEventListener("input", renderBoard);
  $("#filter-priority").addEventListener("change", renderBoard);
}

/* ---------------- mindmap ---------------- */

let ideaNodes = [];
let ideaEdges = [];
let connectMode = false;
let connectFrom = null;
let dragState = null;

async function loadIdeas() {
  const data = await api("GET", "/api/ideas");
  ideaNodes = data.nodes;
  ideaEdges = data.edges;
}

function renderMindmap() {
  const layer = $("#node-layer");
  layer.innerHTML = "";
  ideaNodes.forEach((n) => layer.appendChild(nodeEl(n)));
  renderEdges();
}

function nodeEl(n) {
  const el = document.createElement("div");
  el.className = "node";
  el.dataset.id = n.id;
  el.style.left = `${n.x}px`;
  el.style.top = `${n.y}px`;
  el.style.borderColor = n.color;
  el.textContent = n.text;

  const del = document.createElement("button");
  del.type = "button";
  del.className = "node-delete";
  del.textContent = "×";
  del.title = "Löschen";
  del.addEventListener("click", async (e) => {
    e.stopPropagation();
    await api("DELETE", `/api/ideas/nodes/${n.id}`);
    ideaNodes = ideaNodes.filter((x) => x.id !== n.id);
    ideaEdges = ideaEdges.filter((x) => x.from !== n.id && x.to !== n.id);
    renderMindmap();
  });
  el.appendChild(del);

  el.addEventListener("dblclick", (e) => {
    e.stopPropagation();
    el.contentEditable = "true";
    el.focus();
    document.execCommand("selectAll", false, null);
  });

  el.addEventListener("blur", async () => {
    if (el.contentEditable !== "true") return;
    el.contentEditable = "false";
    const text = el.textContent.trim() || "Idee";
    if (text !== n.text) {
      n.text = text;
      await api("PUT", `/api/ideas/nodes/${n.id}`, { text });
    }
    renderMindmap();
  });

  el.addEventListener("mousedown", (e) => {
    if (el.contentEditable === "true") return;
    if (e.target === del) return;
    if (connectMode) {
      e.stopPropagation();
      handleConnectClick(n);
      return;
    }
    dragState = {
      id: n.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: n.x,
      origY: n.y,
    };
    el.style.cursor = "grabbing";
  });

  return el;
}

function renderEdges() {
  const svg = $("#edge-layer");
  svg.innerHTML = "";
  const byId = Object.fromEntries(ideaNodes.map((n) => [n.id, n]));
  ideaEdges.forEach((edge) => {
    const a = byId[edge.from];
    const b = byId[edge.to];
    if (!a || !b) return;
    const line = document.createElementNS("http://www.w3.org/2000/svg", "line");
    line.setAttribute("x1", a.x + 70);
    line.setAttribute("y1", a.y + 20);
    line.setAttribute("x2", b.x + 70);
    line.setAttribute("y2", b.y + 20);
    line.dataset.id = edge.id;
    svg.appendChild(line);
  });
}

function handleConnectClick(node) {
  if (!connectFrom) {
    connectFrom = node;
    document.querySelector(`.node[data-id="${node.id}"]`)?.classList.add("is-selected");
    $("#mindmap-hint").textContent = "Zweiten Knoten anklicken zum Verbinden.";
    return;
  }
  if (connectFrom.id !== node.id) {
    api("POST", "/api/ideas/edges", { from: connectFrom.id, to: node.id }).then((edges) => {
      ideaEdges = edges;
      renderEdges();
    });
  }
  document.querySelector(`.node[data-id="${connectFrom.id}"]`)?.classList.remove("is-selected");
  connectFrom = null;
  setConnectMode(false);
}

function setConnectMode(on) {
  connectMode = on;
  connectFrom = null;
  $$(".node").forEach((el) => el.classList.remove("is-selected"));
  $("#btn-connect-mode").classList.toggle("btn-primary", on);
  $("#btn-connect-mode").classList.toggle("btn-ghost", !on);
  $("#mindmap-hint").textContent = on
    ? "Ersten Knoten anklicken zum Verbinden."
    : "Knoten ziehen zum Verschieben. Doppelklick zum Bearbeiten.";
}

function initMindmap() {
  const wrap = $("#canvas-wrap");

  $("#btn-new-node").addEventListener("click", async () => {
    const rect = wrap.getBoundingClientRect();
    const node = await api("POST", "/api/ideas/nodes", {
      text: "Neue Idee",
      x: Math.round(rect.width / 2 - 70 + (Math.random() * 60 - 30)),
      y: Math.round(rect.height / 2 - 20 + (Math.random() * 60 - 30)),
    });
    ideaNodes.push(node);
    renderMindmap();
  });

  $("#btn-connect-mode").addEventListener("click", () => setConnectMode(!connectMode));

  $("#btn-clear-canvas").addEventListener("click", () => {
    wrap.scrollTo({ left: 0, top: 0, behavior: "smooth" });
  });

  window.addEventListener("mousemove", (e) => {
    if (!dragState) return;
    const dx = e.clientX - dragState.startX;
    const dy = e.clientY - dragState.startY;
    const node = ideaNodes.find((n) => n.id === dragState.id);
    if (!node) return;
    node.x = Math.max(0, dragState.origX + dx);
    node.y = Math.max(0, dragState.origY + dy);
    const el = wrap.querySelector(`.node[data-id="${node.id}"]`);
    if (el) {
      el.style.left = `${node.x}px`;
      el.style.top = `${node.y}px`;
    }
    renderEdges();
  });

  window.addEventListener("mouseup", async () => {
    if (!dragState) return;
    const node = ideaNodes.find((n) => n.id === dragState.id);
    const el = wrap.querySelector(`.node[data-id="${dragState.id}"]`);
    if (el) el.style.cursor = "grab";
    dragState = null;
    if (node) await api("PUT", `/api/ideas/nodes/${node.id}`, { x: node.x, y: node.y });
  });
}

/* ---------------- sync ---------------- */

async function refreshSyncStatus() {
  try {
    const s = await api("GET", "/api/sync/status");
    $("#sync-branch").textContent = s.branch || "-";
    const dot = $("#sync-dot");
    dot.classList.remove("is-dirty", "is-clean", "is-error");
    dot.classList.add(s.changed > 0 ? "is-dirty" : "is-clean");
    dot.title = s.changed > 0 ? `${s.changed} ungesicherte Änderung(en)` : "Alles synchron";
  } catch (err) {
    $("#sync-dot").classList.add("is-error");
  }
}

function initSync() {
  $("#btn-pull").addEventListener("click", async () => {
    const r = await api("POST", "/api/sync/pull");
    toast(r.ok ? "Pull erfolgreich." : `Pull fehlgeschlagen: ${r.stderr || r.error}`);
    if (r.ok) { await loadTickets(); await loadIdeas(); renderMindmap(); }
    refreshSyncStatus();
  });

  $("#btn-push").addEventListener("click", async () => {
    const message = prompt("Commit-Nachricht:", "Update Tickets & Ideen") || undefined;
    const r = await api("POST", "/api/sync/push", { message });
    const ok = r.push && r.push.ok;
    toast(ok ? "Push erfolgreich." : `Push fehlgeschlagen: ${r.push?.stderr || r.commit?.stderr || "siehe Konsole"}`);
    if (!ok) console.warn(r);
    refreshSyncStatus();
  });

  refreshSyncStatus();
  setInterval(refreshSyncStatus, 20000);
}

/* ---------------- init ---------------- */

(async function init() {
  initTheme();
  initTabs();
  initTicketDialog();
  initDragAndDrop();
  initMindmap();
  initSync();
  await loadTickets();
  await loadIdeas();
})();

import { CONFIG } from "./config.js";
import { cave as caveOf, simulate, today, W, H, START_OIL, START_PICKS, ROCK, GEM, GEODE, FLASK, START, EXIT, ESCAPED, LANTERN_OUT } from "./engine.js";

const $ = (id) => document.getElementById(id);
const canvas = $("cave");
const ctx = canvas.getContext("2d");

const state = {
  day: today(),
  cave: "",
  route: "",
  sim: null, // last simulate() result for the current route
  account: null, // Adena address once connected
  sending: false,
};

// ---------- chain reads (vm/qeval over JSON-RPC; CORS is open on the testnet RPC) ----------

async function qeval(expr) {
  const data = btoa(`${CONFIG.pkgPath}.${expr}`);
  const res = await fetch(CONFIG.rpc, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "abci_query", params: { path: "vm/qeval", data } }),
  });
  const body = await res.json();
  const base = body?.result?.response?.ResponseBase;
  if (!base || base.Error) throw new Error("query failed");
  const text = new TextDecoder().decode(Uint8Array.from(atob(base.Data), (c) => c.charCodeAt(0)));
  const m = text.match(/^\("([\s\S]*)" string\)$/);
  if (!m) throw new Error("unexpected reply");
  return JSON.parse(JSON.parse(`"${m[1]}"`));
}

const realmUrl = (sub = "") => `${CONFIG.gnoweb}${CONFIG.pkgPath.replace(/^gno\.land/, "")}${sub ? ":" + sub : ""}`;
const shortAddr = (a) => (a.length > 14 ? `${a.slice(0, 7)}…${a.slice(-4)}` : a);
const deployed = () => !CONFIG.pkgPath.includes("REPLACE_WITH");

async function loadChain() {
  if (!deployed()) {
    $("board").innerHTML = `<li class="muted">The leaderboard opens when the realm goes live.</li>`;
    return;
  }
  try {
    const s = await qeval("StateJSON()");
    if (s.day !== state.day) { state.day = s.day; setCave(); } // trust the chain's clock
    if (s.cave !== state.cave) console.warn("cave mismatch between app and realm");
    $("totals").textContent = `${s.runs} runs by ${s.players} gnomes so far.`;
    const board = await qeval(`BoardJSON(${state.day})`);
    renderBoard(board);
    if (state.account) {
      const me = await qeval(`PlayerJSON(address("${state.account}"))`);
      renderMe(me);
    }
  } catch (e) {
    $("board").innerHTML = `<li class="muted">Couldn't reach gno.land right now.</li>`;
  }
}

function renderBoard(rows) {
  const ol = $("board");
  if (!rows.length) { ol.innerHTML = `<li class="muted">No one has climbed out yet. Be the first.</li>`; return; }
  ol.innerHTML = "";
  rows.slice(0, 10).forEach((r, i) => {
    const li = document.createElement("li");
    if (r.player === state.account) li.className = "you";
    const medal = ["🥇", "🥈", "🥉"][i] ?? String(i + 1);
    li.innerHTML = `<span class="rank">${medal}</span><a class="who" target="_blank" rel="noopener"></a><span class="pts"></span>`;
    const a = li.querySelector("a");
    a.textContent = r.player === state.account ? "You" : shortAddr(r.player);
    a.href = realmUrl(`run/${r.run}`);
    a.title = `Run #${r.run} · ${r.tries} tries`;
    li.querySelector(".pts").textContent = r.score ? r.score : "—";
    ol.append(li);
  });
}

function renderMe(me) {
  if (!me) { $("meCard").hidden = true; return; }
  $("meCard").hidden = false;
  const rows = [["Best score", me.best], ["Runs", me.runs], ["Escapes", me.escapes], ["Days played", me.days], ["Streak", `${me.streak} 🔥`], ["Best streak", me.bestStreak]];
  $("me").innerHTML = rows.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("");
}

// ---------- the cave ----------

function setCave() {
  state.cave = caveOf(state.day);
  state.route = "";
  update();
  const d = new Date(state.day * 86400000);
  $("caveTitle").textContent = `Cave #${state.day} · ${d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", timeZone: "UTC" })}`;
}

function update() {
  const { result, error } = simulate(state.cave, state.route, { partial: true });
  state.sim = error ? null : result;
  const r = state.sim ?? { oil: START_OIL, picks: START_PICKS, treasure: 0, steps: 0, status: "" };
  $("oilText").textContent = r.oil;
  $("oilFill").style.width = `${Math.min(100, (r.oil / START_OIL) * 100)}%`;
  $("oilFill").classList.toggle("low", r.oil <= 5);
  $("picksText").textContent = r.picks;
  $("treasureText").textContent = r.treasure;
  $("stepsText").textContent = r.steps;
  $("routeText").textContent = state.route || "—";

  const banner = $("banner");
  const send = $("sendBtn");
  if (r.status === ESCAPED) {
    banner.hidden = false; banner.className = "banner win";
    banner.textContent = `You climbed out! Score ${r.score} = ${r.treasure} treasure + ${r.oil} oil × 2`;
    send.disabled = state.sending;
    send.textContent = state.account ? `Send this run to gno.land (${r.score} pts)` : "Connect Adena to send this run";
  } else if (r.status === LANTERN_OUT) {
    banner.hidden = false; banner.className = "banner lose";
    banner.textContent = "Your lantern went out. Undo a few steps, or send it to log a try.";
    send.disabled = state.sending || !state.account;
    send.textContent = state.account ? "Send this try anyway" : "Reach the ladder to score";
  } else {
    banner.hidden = true;
    send.disabled = true;
    send.textContent = "Reach the ladder to score";
  }
  draw();
}

function move(dir) {
  if (state.sim && (state.sim.status === ESCAPED || state.sim.status === LANTERN_OUT)) return;
  const next = state.route + dir;
  const { error } = simulate(state.cave, next, { partial: true });
  if (error) { bump(error); return; }
  state.route = next;
  update();
}

function bump(text) {
  const msg = $("sendMsg");
  msg.className = "msg err";
  msg.textContent = text.charAt(0).toUpperCase() + text.slice(1) + ".";
  clearTimeout(bump.t);
  bump.t = setTimeout(() => { if (msg.textContent.startsWith(text.charAt(0).toUpperCase())) msg.textContent = ""; }, 1800);
  canvas.animate([{ transform: "translateX(0)" }, { transform: "translateX(-4px)" }, { transform: "translateX(4px)" }, { transform: "translateX(0)" }], { duration: 160 });
}

// ---------- drawing ----------

function hash(i) { let x = (i + 1) * 2654435761 >>> 0; x ^= x >>> 15; x = Math.imul(x, 2246822519) >>> 0; return (x ^ (x >>> 13)) / 4294967296; }

function draw() {
  const dpr = Math.min(window.devicePixelRatio || 1, 3);
  const size = Math.round(canvas.clientWidth * dpr) || 540;
  if (canvas.width !== size) { canvas.width = size; canvas.height = size; }
  const t = size / W;
  ctx.clearRect(0, 0, size, size);
  const g = state.sim?.grid ?? state.cave.split("");
  const path = state.sim?.path ?? [state.cave.indexOf(START)];
  const pos = path[path.length - 1];

  for (let i = 0; i < W * H; i++) {
    const x = (i % W) * t, y = Math.floor(i / W) * t;
    drawFloor(x, y, t, i);
    const tile = g[i];
    if (tile === ROCK) drawRock(x, y, t, i);
    else if (tile === GEODE) { drawRock(x, y, t, i); drawGeode(x, y, t); }
    else if (tile === GEM) drawGem(x, y, t);
    else if (tile === FLASK) drawFlask(x, y, t);
    else if (tile === EXIT) drawLadder(x, y, t);
    if (state.cave[i] === START) drawHook(x, y, t);
  }
  // the trail
  if (path.length > 1) {
    ctx.save();
    ctx.strokeStyle = "rgba(255, 181, 71, 0.45)"; ctx.lineWidth = t * 0.08; ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.setLineDash([t * 0.12, t * 0.16]);
    ctx.beginPath();
    path.forEach((p, k) => { const cx = (p % W + 0.5) * t, cy = (Math.floor(p / W) + 0.5) * t; k ? ctx.lineTo(cx, cy) : ctx.moveTo(cx, cy); });
    ctx.stroke(); ctx.restore();
  }
  // lantern light: the cave glows around the gnome, the rest stays readable
  const px = (pos % W + 0.5) * t, py = (Math.floor(pos / W) + 0.5) * t;
  const oil = state.sim?.oil ?? START_OIL;
  const reach = t * (2.2 + 3.2 * Math.min(1, oil / START_OIL));
  const light = ctx.createRadialGradient(px, py, t * 0.3, px, py, reach * 1.6);
  light.addColorStop(0, "rgba(0,0,0,0)");
  light.addColorStop(0.55, "rgba(0,0,0,0.18)");
  light.addColorStop(1, "rgba(0,0,0,0.42)");
  ctx.fillStyle = light; ctx.fillRect(0, 0, size, size);
  const warm = ctx.createRadialGradient(px, py, 0, px, py, reach);
  warm.addColorStop(0, "rgba(255,181,71,0.22)"); warm.addColorStop(1, "rgba(255,181,71,0)");
  ctx.fillStyle = warm; ctx.fillRect(0, 0, size, size);
  drawGnome(px, py, t, state.sim?.status === LANTERN_OUT);
  // grid lines, very faint
  ctx.strokeStyle = "rgba(255,255,255,0.035)"; ctx.lineWidth = 1;
  for (let k = 1; k < W; k++) { ctx.beginPath(); ctx.moveTo(k * t, 0); ctx.lineTo(k * t, size); ctx.moveTo(0, k * t); ctx.lineTo(size, k * t); ctx.stroke(); }
}

function drawFloor(x, y, t, i) {
  const v = 18 + Math.floor(hash(i) * 8);
  ctx.fillStyle = `rgb(${v + 4}, ${v}, ${v + 9})`;
  ctx.fillRect(x, y, t, t);
  ctx.fillStyle = "rgba(255,255,255,0.035)";
  for (let k = 0; k < 3; k++) ctx.fillRect(x + hash(i * 7 + k) * t * 0.85, y + hash(i * 13 + k) * t * 0.85, t * 0.06, t * 0.06);
}

function drawRock(x, y, t, i) {
  const r = t * 0.12, j = hash(i) * 10;
  ctx.fillStyle = `rgb(${86 + j}, ${66 + j}, ${52 + j})`;
  roundRect(x + 1, y + 1, t - 2, t - 2, r); ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,0.07)";
  ctx.beginPath(); ctx.moveTo(x + t * 0.1, y + t * 0.1); ctx.lineTo(x + t * 0.75, y + t * 0.1); ctx.lineTo(x + t * 0.35, y + t * 0.5); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "rgba(0,0,0,0.22)";
  ctx.beginPath(); ctx.moveTo(x + t * 0.9, y + t * 0.9); ctx.lineTo(x + t * 0.3, y + t * 0.9); ctx.lineTo(x + t * 0.9, y + t * 0.35); ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,0.35)"; ctx.lineWidth = Math.max(1, t * 0.02);
  ctx.beginPath(); ctx.moveTo(x + t * (0.3 + hash(i + 3) * 0.3), y + t * 0.15); ctx.lineTo(x + t * 0.5, y + t * 0.55); ctx.lineTo(x + t * 0.78, y + t * 0.62); ctx.stroke();
}

function drawGem(x, y, t) {
  const cx = x + t / 2, cy = y + t / 2, s = t * 0.26;
  ctx.save(); ctx.shadowColor = "rgba(94,230,255,0.8)"; ctx.shadowBlur = t * 0.35;
  ctx.fillStyle = "#5ee6ff";
  ctx.beginPath(); ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy); ctx.lineTo(cx, cy + s * 1.1); ctx.lineTo(cx - s, cy); ctx.closePath(); ctx.fill(); ctx.restore();
  ctx.fillStyle = "rgba(255,255,255,0.75)";
  ctx.beginPath(); ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s * 0.45, cy - s * 0.1); ctx.lineTo(cx, cy); ctx.lineTo(cx - s * 0.45, cy - s * 0.1); ctx.closePath(); ctx.fill();
}

function drawGeode(x, y, t) {
  const cx = x + t / 2, cy = y + t / 2;
  ctx.save(); ctx.shadowColor = "rgba(185,140,255,0.9)"; ctx.shadowBlur = t * 0.3;
  ctx.fillStyle = "#3b2a55"; ctx.beginPath(); ctx.arc(cx, cy, t * 0.24, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.fillStyle = "#b98cff";
  for (let k = 0; k < 6; k++) {
    const a = (k / 6) * Math.PI * 2;
    ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(a) * t * 0.2, cy + Math.sin(a) * t * 0.2); ctx.lineTo(cx + Math.cos(a + 0.5) * t * 0.2, cy + Math.sin(a + 0.5) * t * 0.2); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "rgba(255,255,255,0.8)"; ctx.beginPath(); ctx.arc(cx - t * 0.05, cy - t * 0.06, t * 0.035, 0, Math.PI * 2); ctx.fill();
}

function drawFlask(x, y, t) {
  const cx = x + t / 2, cy = y + t * 0.56;
  ctx.save(); ctx.shadowColor = "rgba(255,181,71,0.7)"; ctx.shadowBlur = t * 0.25;
  ctx.fillStyle = "#ffb547"; ctx.beginPath(); ctx.arc(cx, cy, t * 0.2, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  ctx.fillStyle = "#c9a06a"; ctx.fillRect(cx - t * 0.07, cy - t * 0.36, t * 0.14, t * 0.16);
  ctx.fillStyle = "#7a5a35"; ctx.fillRect(cx - t * 0.09, cy - t * 0.4, t * 0.18, t * 0.06);
  ctx.fillStyle = "rgba(255,255,255,0.55)"; ctx.beginPath(); ctx.arc(cx - t * 0.07, cy - t * 0.05, t * 0.05, 0, Math.PI * 2); ctx.fill();
}

function drawLadder(x, y, t) {
  ctx.strokeStyle = "#d8b07a"; ctx.lineWidth = t * 0.07; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x + t * 0.3, y + t * 0.1); ctx.lineTo(x + t * 0.3, y + t * 0.92); ctx.moveTo(x + t * 0.7, y + t * 0.1); ctx.lineTo(x + t * 0.7, y + t * 0.92); ctx.stroke();
  ctx.lineWidth = t * 0.05;
  for (let k = 0; k < 4; k++) { const yy = y + t * (0.22 + k * 0.2); ctx.beginPath(); ctx.moveTo(x + t * 0.3, yy); ctx.lineTo(x + t * 0.7, yy); ctx.stroke(); }
  const glow = ctx.createRadialGradient(x + t / 2, y, 0, x + t / 2, y, t);
  glow.addColorStop(0, "rgba(255,240,200,0.25)"); glow.addColorStop(1, "rgba(255,240,200,0)");
  ctx.fillStyle = glow; ctx.fillRect(x, y, t, t);
}

function drawHook(x, y, t) {
  ctx.strokeStyle = "rgba(201,160,106,0.6)"; ctx.lineWidth = t * 0.04;
  ctx.beginPath(); ctx.arc(x + t * 0.5, y + t * 0.18, t * 0.08, Math.PI, 0); ctx.stroke();
}

function drawGnome(cx, cy, t, out) {
  const s = t * 0.42;
  // lantern
  ctx.save();
  if (!out) { ctx.shadowColor = "rgba(255,200,90,1)"; ctx.shadowBlur = t * 0.6; }
  ctx.fillStyle = out ? "#4a3b2a" : "#ffd27a";
  ctx.beginPath(); ctx.arc(cx + s * 0.62, cy + s * 0.25, s * 0.2, 0, Math.PI * 2); ctx.fill();
  ctx.restore();
  // body
  ctx.fillStyle = "#3c5a8a"; ctx.beginPath(); ctx.ellipse(cx, cy + s * 0.45, s * 0.42, s * 0.38, 0, 0, Math.PI * 2); ctx.fill();
  // face + beard
  ctx.fillStyle = "#f2c9a0"; ctx.beginPath(); ctx.arc(cx, cy + s * 0.02, s * 0.26, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = "#eee7da"; ctx.beginPath(); ctx.moveTo(cx - s * 0.26, cy + s * 0.05); ctx.quadraticCurveTo(cx, cy + s * 0.75, cx + s * 0.26, cy + s * 0.05); ctx.closePath(); ctx.fill();
  // hat
  ctx.fillStyle = "#d9363e"; ctx.beginPath(); ctx.moveTo(cx - s * 0.34, cy - s * 0.1); ctx.lineTo(cx + s * 0.05, cy - s * 0.95); ctx.lineTo(cx + s * 0.36, cy - s * 0.1); ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#1b1410"; ctx.beginPath(); ctx.arc(cx - s * 0.09, cy - s * 0.02, s * 0.04, 0, Math.PI * 2); ctx.arc(cx + s * 0.09, cy - s * 0.02, s * 0.04, 0, Math.PI * 2); ctx.fill();
}

function roundRect(x, y, w, h, r) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

// ---------- wallet ----------

async function connect() {
  const adena = window.adena;
  if (!adena) {
    window.open("https://www.adena.app/", "_blank", "noopener");
    $("sendMsg").className = "msg";
    $("sendMsg").textContent = "Install the Adena wallet, then reload this page. You can practise without it.";
    return;
  }
  const est = await adena.AddEstablish("Lantern & Lode");
  if (est.status !== "success" && est.type !== "ALREADY_CONNECTED") throw new Error(est.message || "Connection refused");
  let acc = await adena.GetAccount();
  if (acc.data?.chainId !== CONFIG.chainId) {
    let sw = await adena.SwitchNetwork(CONFIG.chainId);
    if (sw.status !== "success") {
      await adena.AddNetwork({ chainId: CONFIG.chainId, chainName: CONFIG.chainName, rpcUrl: CONFIG.rpc });
      sw = await adena.SwitchNetwork(CONFIG.chainId);
    }
    acc = await adena.GetAccount();
  }
  state.account = acc.data?.address ?? null;
  $("walletBtn").textContent = state.account ? shortAddr(state.account) : "Connect Adena";
  update();
  loadChain();
}

async function send() {
  if (!state.account) { await connect().catch((e) => showMsg(e.message, true)); return; }
  if (!deployed()) { showMsg("The realm isn't deployed yet.", true); return; }
  state.sending = true; update();
  showMsg("Confirm the transaction in Adena…");
  try {
    const res = await window.adena.DoContract({
      messages: [{ type: "/vm.m_call", value: { caller: state.account, send: "", pkg_path: CONFIG.pkgPath, func: "Submit", args: [state.route] } }],
      gasFee: Number.parseInt(CONFIG.gasFee, 10),
      gasWanted: CONFIG.gasWanted,
      memo: "Lantern & Lode",
    });
    if (res.status !== "success") throw new Error(res.message || "The transaction didn't go through.");
    showMsg(`Sent! Your run is on gno.land (block ${res.data?.height ?? "?"}).`, false, true);
    setTimeout(loadChain, 2500);
  } catch (e) {
    showMsg(e.message || String(e), true);
  } finally {
    state.sending = false; update();
  }
}

function showMsg(text, err = false, ok = false) {
  const m = $("sendMsg");
  m.className = `msg${err ? " err" : ""}${ok ? " ok" : ""}`;
  m.textContent = text;
}

// ---------- input ----------

const KEYS = { ArrowUp: "U", ArrowDown: "D", ArrowLeft: "L", ArrowRight: "R", w: "U", s: "D", a: "L", d: "R", W: "U", S: "D", A: "L", D: "R" };
window.addEventListener("keydown", (e) => {
  if (e.target.closest?.("dialog[open]") || e.ctrlKey || e.metaKey || e.altKey) return;
  if (KEYS[e.key]) { e.preventDefault(); move(KEYS[e.key]); }
  else if (e.key === "Backspace" || e.key === "z" || e.key === "Z") { e.preventDefault(); undo(); }
  else if (e.key === "r" || e.key === "R") reset();
  else if (e.key === "Enter" && !$("sendBtn").disabled && document.activeElement === document.body) { e.preventDefault(); send(); }
});
function undo() { state.route = state.route.slice(0, -1); update(); }
function reset() { state.route = ""; update(); }

let touch = null;
canvas.addEventListener("pointerdown", (e) => { touch = { x: e.clientX, y: e.clientY }; });
canvas.addEventListener("pointerup", (e) => {
  if (!touch) return;
  const dx = e.clientX - touch.x, dy = e.clientY - touch.y; touch = null;
  if (Math.max(Math.abs(dx), Math.abs(dy)) < 24) return;
  move(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? "R" : "L") : dy > 0 ? "D" : "U");
});
document.querySelectorAll("[data-move]").forEach((b) => b.addEventListener("click", () => move(b.dataset.move)));
$("undoBtn").addEventListener("click", undo);
$("resetBtn").addEventListener("click", reset);
$("sendBtn").addEventListener("click", send);
$("walletBtn").addEventListener("click", () => connect().catch((e) => showMsg(e.message, true)));
$("howBtn").addEventListener("click", () => $("how").showModal());
$("realmLink").href = realmUrl();
window.addEventListener("resize", draw);

setCave();
loadChain();
setInterval(loadChain, 30000);
try { if (!localStorage.getItem("ll.seenHow")) { $("how").showModal(); localStorage.setItem("ll.seenHow", "1"); } } catch {}

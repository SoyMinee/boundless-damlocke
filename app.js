// === 1. CONFIGURACIÓN DE FIREBASE (REEMPLAZA CON TUS DATOS DEL PASO 1) ===
const firebaseConfig = {
  apiKey: "AIzaSyD4-PYARb1xmTExK6nQ9wJ2mUS6HUyicac",
  authDomain: "database-damlocke.firebaseapp.com",
  databaseURL: "https://database-damlocke-default-rtdb.europe-west1.firebasedatabase.app",
  projectId: "database-damlocke",
  storageBucket: "database-damlocke.firebasestorage.app",
  messagingSenderId: "81146895977",
  appId: "1:81146895977:web:a7024043c1b7ac6b38ccf8"
};

firebase.initializeApp(firebaseConfig);
const db = firebase.database();

// === ESTADO LOCAL PERSISTENTE ===
let session = JSON.parse(localStorage.getItem("bb2_locke_session") || "null");
let roomData = null;
let currentAngle = 0;

const DEFAULT_PRIZES = [
  { label: "MT Aleatoria", type: "random_tm", itemId: 0, qty: 1, color: "#3b82f6" },
  { label: "Captura Extra", type: "extra_capture", itemId: 0, qty: 1, color: "#10b981" },
  { label: "Caramelo Raro x3", type: "item", itemId: 50, qty: 3, color: "#8b5cf6" },
  { label: "Restos (Leftovers)", type: "item", itemId: 234, qty: 1, color: "#f59e0b" },
  { label: "Nada (Sigue jugando)", type: "none", itemId: 0, qty: 0, color: "#475569" }
];

// === INICIALIZACIÓN ===
window.addEventListener("DOMContentLoaded", () => {
  setupTabs();
  if (session) connectToRoom(session);

  document.getElementById("btn-join").onclick = async () => {
    const player = document.getElementById("input-player").value.trim();
    const room = document.getElementById("input-room").value.trim().toUpperCase();
    const pass = document.getElementById("input-pass").value.trim();
    const isAdmin = document.getElementById("input-is-admin").checked;

    if (!player || !room || !pass) {
      return showLoginError("Rellena todos los campos.");
    }

    const roomRef = db.ref(`rooms/${room}`);
    const snap = await roomRef.get();

    if (!snap.exists()) {
      // Crear nueva sala
      await roomRef.set({
        password: pass,
        settings: {
          visibility: "full",
          spinCost: 100,
          prizes: DEFAULT_PRIZES
        },
        players: {
          [player]: { online: false, coins: 100, extraCaptures: 0, party: [], inventory: [] }
        }
      });
    } else {
      const data = snap.val();
      if (data.password !== pass) {
        return showLoginError("Contraseña incorrecta para esta sala.");
      }
      if (!data.players || !data.players[player]) {
        await db.ref(`rooms/${room}/players/${player}`).set({
          online: false, coins: 100, extraCaptures: 0, party: [], inventory: []
        });
      }
    }

    session = { player, room, pass, isAdmin };
    localStorage.setItem("bb2_locke_session", JSON.stringify(session));
    connectToRoom(session);
  };

  document.getElementById("btn-leave-room").onclick = () => {
    localStorage.removeItem("bb2_locke_session");
    location.reload();
  };
});

function showLoginError(msg) {
  document.getElementById("login-error").textContent = msg;
}

function connectToRoom({ player, room, isAdmin }) {
  document.getElementById("login-screen").classList.add("hidden");
  document.getElementById("app-screen").classList.remove("hidden");
  document.getElementById("display-room").textContent = room;

  if (isAdmin) {
    document.querySelectorAll(".admin-only").forEach(el => el.classList.remove("hidden"));
  }

  db.ref(`rooms/${room}`).on("value", (snapshot) => {
    roomData = snapshot.val();
    if (!roomData) return;
    renderAll();
  });

  setupAdminActions();
  setupRouletteActions();
  setupTournamentActions();
}

function renderAll() {
  const me = roomData.players?.[session.player] || { coins: 0, extraCaptures: 0, inventory: [] };
  document.getElementById("display-coins").textContent = me.coins || 0;
  document.getElementById("display-extra").textContent = me.extraCaptures || 0;

  const visMode = roomData.settings?.visibility || "full";
  document.getElementById("privacy-indicator").textContent =
    visMode === "full" ? "👁️ Modo: Información Completa" : "🙈 Modo: Solo Especies (Torneo)";

  renderPlayersGrid(visMode);
  renderBracket();
  renderInventory(me.inventory || []);
  drawWheel();
  if (session.isAdmin) populateAdminControls();
}

// === RENDERIZADO DE EQUIPOS Y POKEPASTE ===
function renderPlayersGrid(visMode) {
  const grid = document.getElementById("players-grid");
  grid.innerHTML = "";
  const players = roomData.players || {};

  Object.entries(players).forEach(([name, pData]) => {
    const isMe = name === session.player;
    const showDetails = visMode === "full" || isMe || session.isAdmin;
    const party = pData.party || [];

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="player-card-header">
        <div>
          <span class="status-dot ${pData.online ? "online" : "offline"}"></span>
          <strong>${name}</strong> ${isMe ? "(Tú)" : ""}
        </div>
        <div>
          <span style="margin-right:8px">🪙 ${pData.coins || 0}</span>
          ${showDetails && party.length > 0 ? `<button class="btn-secondary" onclick="openPokepaste('${name}')">📋 Pokepaste</button>` : ""}
        </div>
      </div>
      <div>
        ${party.length === 0 ? `<p class="poke-details">Sin datos sincronizados aún.</p>` : party.map(pk => renderPokemonSlot(pk, showDetails)).join("")}
      </div>
    `;
    grid.appendChild(card);
  });
}

function renderPokemonSlot(pk, showDetails) {
  const spriteId = pk.dexId || 25;
  const spriteUrl = `https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites/pokemon/${pk.shiny ? "shiny/" : ""}${spriteId}.png`;
  if (!showDetails) {
    return `
      <div class="poke-slot">
        <img src="${spriteUrl}" alt="${pk.species}" />
        <div><strong>${pk.species}</strong> ${pk.shiny ? "✨" : ""}</div>
      </div>
    `;
  }
  return `
    <div class="poke-slot">
      <img src="${spriteUrl}" alt="${pk.species}" />
      <div style="flex:1">
        <div><strong>${pk.nickname || pk.species}</strong> (${pk.species}) — Nv. ${pk.level} ${pk.shiny ? "✨" : ""}</div>
        <div class="poke-details">Obj: ${pk.item || "Ninguno"} | Hab: ${pk.ability || "?"} | Nat: ${pk.nature || "?"}</div>
        <div class="poke-moves">
          ${(pk.moves || []).map(m => `<span class="move-tag">${m}</span>`).join("")}
        </div>
      </div>
    </div>
  `;
}

window.openPokepaste = (playerName) => {
  const party = roomData.players?.[playerName]?.party || [];
  const paste = party.map(pk => {
    const header = pk.item && pk.item !== "Ninguno" ? `${pk.species} @ ${pk.item}` : pk.species;
    const lines = [header];
    if (pk.ability) lines.push(`Ability: ${pk.ability}`);
    lines.push(`Level: ${pk.level || 50}`);
    if (pk.shiny) lines.push(`Shiny: Yes`);
    if (pk.evs) lines.push(`EVs: ${pk.evs.hp} HP / ${pk.evs.atk} Atk / ${pk.evs.def} Def / ${pk.evs.spa} SpA / ${pk.evs.spd} SpD / ${pk.evs.spe} Spe`);
    if (pk.nature) lines.push(`${pk.nature} Nature`);
    if (pk.ivs) lines.push(`IVs: ${pk.ivs.hp} HP / ${pk.ivs.atk} Atk / ${pk.ivs.def} Def / ${pk.ivs.spa} SpA / ${pk.ivs.spd} SpD / ${pk.ivs.spe} Spe`);
    (pk.moves || []).forEach(m => { if (m && m !== "---") lines.push(`- ${m}`); });
    return lines.join("\n");
  }).join("\n\n");

  document.getElementById("pokepaste-text").value = paste;
  document.getElementById("pokepaste-modal").classList.remove("hidden");
};

document.getElementById("btn-copy-paste").onclick = () => {
  navigator.clipboard.writeText(document.getElementById("pokepaste-text").value);
  alert("¡Equipo copiado en formato Showdown!");
};
document.getElementById("btn-close-modal").onclick = () => {
  document.getElementById("pokepaste-modal").classList.add("hidden");
};

// === TORNEO (BRACKETS Y MONEDAS) ===
function setupTournamentActions() {
  document.getElementById("btn-generate-bracket").onclick = async () => {
    const names = Object.keys(roomData.players || {});
    if (names.length < 2) return alert("Se necesitan al menos 2 jugadores.");
    const shuffled = names.sort(() => Math.random() - 0.5);
    const size = Math.pow(2, Math.ceil(Math.log2(shuffled.length)));
    while (shuffled.length < size) shuffled.push("BYE");

    const rounds = [];
    const firstRound = [];
    for (let i = 0; i < shuffled.length; i += 2) {
      const p1 = shuffled[i], p2 = shuffled[i + 1];
      firstRound.push({ p1, p2, winner: p2 === "BYE" ? p1 : null });
    }
    rounds.push(firstRound);

    let count = firstRound.length / 2;
    while (count >= 1) {
      rounds.push(Array.from({ length: count }, () => ({ p1: "TBD", p2: "TBD", winner: null })));
      count /= 2;
    }

    const reward = parseInt(document.getElementById("tourney-reward").value) || 150;
    await db.ref(`rooms/${session.room}/tournament`).set({ rounds, reward });
  };
}

function renderBracket() {
  const container = document.getElementById("bracket-container");
  const tourney = roomData.tournament;
  if (!tourney || !tourney.rounds) {
    container.innerHTML = "<p class='poke-details'>No hay ningún torneo activo.</p>";
    return;
  }
  container.innerHTML = "";
  tourney.rounds.forEach((round, rIdx) => {
    const col = document.createElement("div");
    col.className = "round-col";
    col.innerHTML = `<h4>Ronda ${rIdx + 1}</h4>`;
    round.forEach((m, mIdx) => {
      const card = document.createElement("div");
      card.className = "match-card";
      card.innerHTML = `
        <div class="match-player ${m.winner === m.p1 ? "winner" : ""}">
          <span>${m.p1}</span>
          ${session.isAdmin && !m.winner && m.p1 !== "TBD" && m.p2 !== "TBD" && m.p2 !== "BYE"
            ? `<button class="btn-primary" style="padding:2px 6px" onclick="reportWinner(${rIdx},${mIdx},'${m.p1}')">Ganó</button>` : ""}
        </div>
        <div class="match-player ${m.winner === m.p2 ? "winner" : ""}">
          <span>${m.p2}</span>
          ${session.isAdmin && !m.winner && m.p1 !== "TBD" && m.p2 !== "TBD" && m.p2 !== "BYE"
            ? `<button class="btn-primary" style="padding:2px 6px" onclick="reportWinner(${rIdx},${mIdx},'${m.p2}')">Ganó</button>` : ""}
        </div>
      `;
      col.appendChild(card);
    });
    container.appendChild(col);
  });
}

window.reportWinner = async (rIdx, mIdx, winner) => {
  const tourney = JSON.parse(JSON.stringify(roomData.tournament));
  tourney.rounds[rIdx][mIdx].winner = winner;

  // Avanzar a la siguiente ronda
  if (tourney.rounds[rIdx + 1]) {
    const nextMatchIdx = Math.floor(mIdx / 2);
    if (mIdx % 2 === 0) tourney.rounds[rIdx + 1][nextMatchIdx].p1 = winner;
    else tourney.rounds[rIdx + 1][nextMatchIdx].p2 = winner;
  }

  // Otorgar monedas al ganador
  const currentCoins = roomData.players[winner]?.coins || 0;
  await db.ref(`rooms/${session.room}/players/${winner}/coins`).set(currentCoins + (tourney.reward || 150));
  await db.ref(`rooms/${session.room}/tournament`).set(tourney);
};

// === RULETA Y RECLAMO HACIA .SAV ===
function drawWheel() {
  const canvas = document.getElementById("wheel-canvas");
  const ctx = canvas.getContext("2d");
  const prizes = roomData.settings?.prizes || DEFAULT_PRIZES;
  document.getElementById("display-spin-cost").textContent = roomData.settings?.spinCost || 100;

  const arc = (2 * Math.PI) / prizes.length;
  ctx.clearRect(0, 0, 360, 360);

  prizes.forEach((p, i) => {
    const angle = currentAngle + i * arc;
    ctx.beginPath();
    ctx.fillStyle = p.color || "#3b82f6";
    ctx.moveTo(180, 180);
    ctx.arc(180, 180, 170, angle, angle + arc);
    ctx.fill();
    ctx.save();
    ctx.translate(180, 180);
    ctx.rotate(angle + arc / 2);
    ctx.fillStyle = "#fff";
    ctx.font = "bold 13px sans-serif";
    ctx.textAlign = "right";
    ctx.fillText(p.label, 155, 5);
    ctx.restore();
  });
}

function setupRouletteActions() {
  document.getElementById("btn-spin").onclick = async () => {
    const cost = roomData.settings?.spinCost || 100;
    const me = roomData.players[session.player];
    if ((me.coins || 0) < cost) return alert("No tienes monedas suficientes.");

    const prizes = roomData.settings?.prizes || DEFAULT_PRIZES;
    const winIdx = Math.floor(Math.random() * prizes.length);
    const won = prizes[winIdx];

    // Animación sencilla
    const arc = (2 * Math.PI) / prizes.length;
    const targetAngle = (3 * Math.PI) / 2 - (winIdx * arc + arc / 2);
    currentAngle = targetAngle;
    drawWheel();

    await db.ref(`rooms/${session.room}/players/${session.player}/coins`).set(me.coins - cost);
    document.getElementById("spin-result").textContent = `🎉 ¡Has ganado: ${won.label}!`;

    if (won.type !== "none") {
      const inv = me.inventory || [];
      inv.push({ id: Date.now(), ...won, status: "ready" });
      await db.ref(`rooms/${session.room}/players/${session.player}/inventory`).set(inv);
    }
  };
}

function renderInventory(inv) {
  const list = document.getElementById("inventory-list");
  list.innerHTML = "";
  inv.forEach((item, idx) => {
    const li = document.createElement("li");
    li.className = "inventory-item";
    let btnHtml = "";
    if (item.status === "ready") {
      btnHtml = `<button class="btn-primary" onclick="claimReward(${idx})">Enviar al juego</button>`;
    } else if (item.status === "pending_client") {
      btnHtml = `<span style="color:#facc15">⏳ Esperando app local...</span>`;
    } else {
      btnHtml = `<span style="color:#10b981">✅ Aplicado</span>`;
    }
    li.innerHTML = `<span><strong>${item.label}</strong> (x${item.qty})</span> ${btnHtml}`;
    list.appendChild(li);
  });
}

window.claimReward = async (idx) => {
  const inv = [...(roomData.players[session.player].inventory || [])];
  inv[idx].status = "pending_client";
  await db.ref(`rooms/${session.room}/players/${session.player}/inventory`).set(inv);
};

// === PANEL ADMIN ===
function populateAdminControls() {
  document.getElementById("admin-visibility-mode").value = roomData.settings?.visibility || "full";
  document.getElementById("admin-spin-cost").value = roomData.settings?.spinCost || 100;

  const sel = document.getElementById("admin-coin-player");
  sel.innerHTML = Object.keys(roomData.players || {}).map(p => `<option value="${p}">${p}</option>`).join("");

  const editor = document.getElementById("admin-prizes-editor");
  editor.innerHTML = "";
  (roomData.settings?.prizes || DEFAULT_PRIZES).forEach((p, idx) => {
    editor.innerHTML += `
      <div class="row-gap prize-row">
        <input type="text" class="p-label" value="${p.label}" placeholder="Nombre" />
        <select class="p-type">
          <option value="random_tm" ${p.type === "random_tm" ? "selected" : ""}>MT Aleatoria</option>
          <option value="extra_capture" ${p.type === "extra_capture" ? "selected" : ""}>Captura Extra</option>
          <option value="item" ${p.type === "item" ? "selected" : ""}>Objeto (ID)</option>
          <option value="none" ${p.type === "none" ? "selected" : ""}>Nada</option>
        </select>
        <input type="number" class="p-id" value="${p.itemId || 0}" placeholder="ID Objeto" style="width:80px" />
        <input type="number" class="p-qty" value="${p.qty || 1}" placeholder="Cant." style="width:65px" />
      </div>
    `;
  });
}

function setupAdminActions() {
  document.getElementById("btn-save-visibility").onclick = () => {
    const val = document.getElementById("admin-visibility-mode").value;
    db.ref(`rooms/${session.room}/settings/visibility`).set(val);
  };

  document.getElementById("btn-give-coins").onclick = () => {
    const target = document.getElementById("admin-coin-player").value;
    const delta = parseInt(document.getElementById("admin-coin-amount").value) || 0;
    const cur = roomData.players[target]?.coins || 0;
    db.ref(`rooms/${session.room}/players/${target}/coins`).set(Math.max(0, cur + delta));
  };

  document.getElementById("btn-add-prize").onclick = () => {
    const prizes = [...(roomData.settings?.prizes || DEFAULT_PRIZES)];
    prizes.push({ label: "Nuevo Premio", type: "item", itemId: 17, qty: 1, color: "#ec4899" });
    db.ref(`rooms/${session.room}/settings/prizes`).set(prizes);
  };

  document.getElementById("btn-save-prizes").onclick = () => {
    const colors = ["#3b82f6", "#10b981", "#8b5cf6", "#f59e0b", "#ef4444", "#06b6d4"];
    const rows = document.querySelectorAll(".prize-row");
    const prizes = Array.from(rows).map((row, i) => ({
      label: row.querySelector(".p-label").value,
      type: row.querySelector(".p-type").value,
      itemId: parseInt(row.querySelector(".p-id").value) || 0,
      qty: parseInt(row.querySelector(".p-qty").value) || 1,
      color: colors[i % colors.length]
    }));
    const spinCost = parseInt(document.getElementById("admin-spin-cost").value) || 100;
    db.ref(`rooms/${session.room}/settings`).update({ prizes, spinCost });
    alert("Ruleta guardada.");
  };
}

function setupTabs() {
  document.querySelectorAll(".tab-btn").forEach(btn => {
    btn.onclick = () => {
      document.querySelectorAll(".tab-btn").forEach(b => b.classList.remove("active"));
      document.querySelectorAll(".tab-content").forEach(c => c.classList.add("hidden"));
      btn.classList.add("active");
      document.getElementById(btn.dataset.tab).classList.remove("hidden");
    };
  });
}
const apiBaseInput = document.querySelector("#apiBaseInput");
const connectionStatus = document.querySelector("#connectionStatus");
const lastUpdated = document.querySelector("#lastUpdated");
const cardList = document.querySelector("#cardList");
const matchTable = document.querySelector("#matchTable");
const tableBody = matchTable.querySelector("tbody");
const researchSummary = document.querySelector("#researchSummary");
const researchLinks = document.querySelector("#researchLinks");
const openRedditButton = document.querySelector("#openRedditButton");
const profileList = document.querySelector("#profileList");
const notifyBottlesInput = document.querySelector("#notifyBottlesInput");
const notifyDecantsInput = document.querySelector("#notifyDecantsInput");

const state = {
  apiBaseUrl: "",
  snapshot: null,
  selectedPostId: "",
  unreadPostIds: new Set(),
  tableMode: false,
  pollTimer: null
};

function normalizeApiBaseUrl(value) {
  return String(value || "").trim().replace(/\/+$/, "");
}

function apiUrl(path) {
  if (!state.apiBaseUrl) {
    throw new Error("Backend API URL is required.");
  }
  return `${state.apiBaseUrl}${path}`;
}

async function callApi(path, options = {}) {
  const response = await fetch(apiUrl(path), {
    ...options,
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  if (!response.ok) {
    throw new Error(`Backend API ${path} returned HTTP ${response.status}`);
  }

  return response.json();
}

function displayDate(epochSeconds) {
  const value = Number(epochSeconds || 0);
  return value ? new Date(value * 1000).toLocaleString() : "";
}

function visibleRecords() {
  return (state.snapshot?.posts || [])
    .filter((post) => ["confirmed", "sold", "excluded"].includes(post.verificationStatus))
    .sort((left, right) => Number(right.raw?.created_utc || 0) - Number(left.raw?.created_utc || 0));
}

function visibleMatches(record) {
  return [
    ...(record.confirmedMatches || []),
    ...(record.soldMatches || []),
    ...(record.excludedMatches || [])
  ];
}

function render() {
  const snapshot = state.snapshot;
  connectionStatus.textContent = snapshot?.statusText || (state.apiBaseUrl ? "Connected" : "Offline");
  lastUpdated.textContent = snapshot?.lastFetchAt
    ? `Last update ${new Date(snapshot.lastFetchAt).toLocaleTimeString()}`
    : "Never updated";

  renderCards();
  renderTable();
  renderProfile();
  renderNotificationSettings();
  renderResearch();
}

function renderCards() {
  const records = visibleRecords();
  cardList.innerHTML = "";

  for (const record of records) {
    const card = document.createElement("article");
    card.className = [
      "match-card",
      record.id === state.selectedPostId ? "selected" : "",
      state.unreadPostIds.has(record.id) ? "unread" : ""
    ].filter(Boolean).join(" ");
    card.dataset.postId = record.id;

    const matches = visibleMatches(record);
    card.innerHTML = `
      <div class="meta">u/${escapeHtml(record.raw?.author || "unknown")} - ${escapeHtml(displayDate(record.raw?.created_utc))}</div>
      <h2>${escapeHtml(record.raw?.title || "(untitled)")}</h2>
      <div class="chips">
        ${matches.map((match) => `<span class="chip">${escapeHtml(match.house || "")} ${escapeHtml(match.fragrance || "")}</span>`).join("")}
      </div>
      <p class="note">${escapeHtml(record.note || record.soldReason || record.verificationStatus || "")}</p>
    `;

    card.addEventListener("click", () => selectRecord(record.id, true));
    cardList.append(card);
  }
}

function renderTable() {
  cardList.classList.toggle("hidden", state.tableMode);
  matchTable.classList.toggle("hidden", !state.tableMode);
  tableBody.innerHTML = "";

  for (const record of visibleRecords()) {
    for (const match of visibleMatches(record)) {
      const row = document.createElement("tr");
      row.dataset.postId = record.id;
      row.innerHTML = `
        <td>${escapeHtml(displayDate(record.raw?.created_utc))}</td>
        <td>${escapeHtml(record.raw?.author || "")}</td>
        <td>${escapeHtml(match.house || "")}</td>
        <td>${escapeHtml(match.fragrance || "")}</td>
        <td>${escapeHtml(match.price || "")}</td>
        <td>${escapeHtml(match.pricePerMl || "")}</td>
      `;
      row.addEventListener("click", () => selectRecord(record.id, true));
      tableBody.append(row);
    }
  }
}

function renderProfile() {
  const houses = parseInterestProfile(state.snapshot?.settings?.interestProfileText).houses;
  profileList.innerHTML = "";

  for (const house of houses) {
    const card = document.createElement("section");
    card.className = "house-card";
    card.innerHTML = `
      <label>
        House
        <input data-field="name" value="${escapeAttribute(house.name || "")}">
      </label>
      <label>
        Fragrances
        <textarea data-field="fragrances" rows="3">${escapeHtml((house.fragrances || []).join("\\n"))}</textarea>
      </label>
      <label class="check-row">
        <input data-field="anyFragrance" type="checkbox" ${house.anyFragrance ? "checked" : ""}>
        Match any fragrance from this house
      </label>
    `;
    profileList.append(card);
  }
}

function renderNotificationSettings() {
  const notifications = state.snapshot?.settings?.notifications || {};
  notifyBottlesInput.checked = Boolean(notifications.bottleMatches);
  notifyDecantsInput.checked = Boolean(notifications.decantMatches);
}

function renderResearch() {
  const record = visibleRecords().find((item) => item.id === state.selectedPostId);
  openRedditButton.disabled = !record?.raw?.permalink;

  if (!record) {
    researchSummary.textContent = "Select a match to show research links.";
    researchLinks.innerHTML = "";
    return;
  }

  const firstMatch = visibleMatches(record)[0] || {};
  const searchName = [firstMatch.house, firstMatch.fragrance].filter(Boolean).join(" ");
  researchSummary.innerHTML = `
    <strong>${escapeHtml(searchName || record.raw?.title || "Selected post")}</strong>
    <p>${escapeHtml(record.raw?.title || "")}</p>
  `;

  const links = buildResearchLinks(searchName);
  researchLinks.innerHTML = links
    .map((link) => `<a class="research-link" href="${escapeAttribute(link.url)}">${escapeHtml(link.label)}</a>`)
    .join("");
  researchLinks.querySelectorAll("a").forEach((link) => {
    link.addEventListener("click", (event) => {
      event.preventDefault();
      window.fragranceStreamer.openExternal(link.href);
    });
  });
}

function buildResearchLinks(query) {
  const encoded = encodeURIComponent(query || "");
  return [
    ["Perfumo", `https://www.perfumo.com/search?query=${encoded}`],
    ["Fragrantica", `https://www.fragrantica.com/search/?query=${encoded}`],
    ["Google Shopping", `https://www.google.com/search?tbm=shop&q=${encoded}`],
    ["eBay Sold", `https://www.ebay.com/sch/i.html?_nkw=${encoded}&LH_Sold=1&LH_Complete=1`]
  ].map(([label, url]) => ({ label, url }));
}

function parseInterestProfile(raw) {
  try {
    const parsed = JSON.parse(raw || "{}");
    return {
      houses: Array.isArray(parsed.houses) ? parsed.houses : []
    };
  } catch {
    return { houses: [] };
  }
}

function collectProfile() {
  const houses = [...profileList.querySelectorAll(".house-card")].map((card) => ({
    name: card.querySelector('[data-field="name"]').value.trim(),
    fragrances: card.querySelector('[data-field="fragrances"]').value
      .split(/\r?\n/)
      .map((value) => value.trim())
      .filter(Boolean),
    anyFragrance: card.querySelector('[data-field="anyFragrance"]').checked
  })).filter((house) => house.name);

  return { houses };
}

function selectRecord(postId, markVisited) {
  state.selectedPostId = postId;
  if (markVisited) {
    state.unreadPostIds.delete(postId);
  }
  render();
}

function noteNewRecords(nextSnapshot) {
  const previousIds = new Set((state.snapshot?.posts || []).map((post) => post.id));
  for (const post of nextSnapshot?.posts || []) {
    if (!previousIds.has(post.id) && post.verificationStatus === "confirmed") {
      state.unreadPostIds.add(post.id);
    }
  }
}

async function refreshState() {
  const snapshot = await callApi("/api/state");
  noteNewRecords(snapshot);
  state.snapshot = snapshot;
  render();
}

function startPolling() {
  clearInterval(state.pollTimer);
  state.pollTimer = setInterval(() => {
    refreshState().catch((error) => {
      connectionStatus.textContent = error.message;
    });
  }, 30_000);
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[char]);
}

function escapeAttribute(value) {
  return escapeHtml(value).replace(/`/g, "&#96;");
}

document.querySelectorAll(".section-toggle").forEach((button) => {
  button.addEventListener("click", () => {
    document.querySelector(`#${button.dataset.toggle}`)?.classList.toggle("open");
  });
});

document.querySelector("#connectButton").addEventListener("click", async () => {
  state.apiBaseUrl = normalizeApiBaseUrl(apiBaseInput.value);
  await refreshState();
  startPolling();
});

document.querySelector("#startButton").addEventListener("click", async () => {
  state.snapshot = await callApi("/api/start", { method: "POST", body: "{}" });
  render();
});

document.querySelector("#stopButton").addEventListener("click", async () => {
  state.snapshot = await callApi("/api/stop", { method: "POST", body: "{}" });
  render();
});

document.querySelector("#addHouseButton").addEventListener("click", () => {
  const snapshot = state.snapshot || { settings: {} };
  const profile = parseInterestProfile(snapshot.settings.interestProfileText);
  profile.houses.push({ name: "", fragrances: [], anyFragrance: false });
  snapshot.settings.interestProfileText = JSON.stringify(profile, null, 2);
  state.snapshot = snapshot;
  render();
});

document.querySelector("#saveProfileButton").addEventListener("click", async () => {
  const settings = {
    ...(state.snapshot?.settings || {}),
    interestProfileText: JSON.stringify(collectProfile(), null, 2)
  };
  state.snapshot = await callApi("/api/configure", {
    method: "POST",
    body: JSON.stringify({ settings })
  });
  render();
});

document.querySelector("#saveNotificationButton").addEventListener("click", async () => {
  const settings = {
    ...(state.snapshot?.settings || {}),
    notifications: {
      ...(state.snapshot?.settings?.notifications || {}),
      bottleMatches: notifyBottlesInput.checked,
      decantMatches: notifyDecantsInput.checked
    }
  };
  state.snapshot = await callApi("/api/configure", {
    method: "POST",
    body: JSON.stringify({ settings })
  });
  render();
});

document.querySelector("#cardModeButton").addEventListener("click", () => {
  state.tableMode = false;
  document.querySelector("#cardModeButton").classList.add("active");
  document.querySelector("#tableModeButton").classList.remove("active");
  render();
});

document.querySelector("#tableModeButton").addEventListener("click", () => {
  state.tableMode = true;
  document.querySelector("#tableModeButton").classList.add("active");
  document.querySelector("#cardModeButton").classList.remove("active");
  render();
});

document.querySelector("#clearUnreadButton").addEventListener("click", () => {
  state.unreadPostIds.clear();
  render();
});

openRedditButton.addEventListener("click", () => {
  const record = visibleRecords().find((item) => item.id === state.selectedPostId);
  if (record?.raw?.permalink) {
    window.fragranceStreamer.openExternal(`https://reddit.com${record.raw.permalink}`);
  }
});

window.fragranceStreamer.getConfig().then((config) => {
  state.apiBaseUrl = normalizeApiBaseUrl(config.apiBaseUrl);
  apiBaseInput.value = state.apiBaseUrl;
  if (state.apiBaseUrl) {
    refreshState().then(startPolling).catch(() => render());
  } else {
    render();
  }
});

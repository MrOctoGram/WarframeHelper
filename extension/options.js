const fields = ["playerId", "repo", "githubToken"];
const status = document.getElementById("status");

async function load() {
  const s = await chrome.storage.local.get(fields);
  document.getElementById("playerId").value = s.playerId || "";
  document.getElementById("repo").value = s.repo || "MrOctoGram/WarframeHelper";
  document.getElementById("githubToken").value = s.githubToken || "";
}

async function save() {
  const playerId = document.getElementById("playerId").value.trim().toLowerCase();
  if (playerId && !/^[0-9a-f]{24}$/.test(playerId)) {
    status.textContent = "Die Account-ID muss 24 Zeichen lang sein (0-9, a-f).";
    return false;
  }
  await chrome.storage.local.set({
    playerId,
    repo: document.getElementById("repo").value.trim() || "MrOctoGram/WarframeHelper",
    githubToken: document.getElementById("githubToken").value.trim(),
    lastHash: "", // nach Änderungen beim nächsten Abruf neu sichern
  });
  status.textContent = "Gespeichert.";
  return true;
}

async function test() {
  if (!(await save())) return;
  status.textContent = "Rufe Profil ab …";
  const res = await chrome.runtime.sendMessage({ type: "getProfile" });
  if (!res?.ok) {
    status.textContent = "Fehler: " + (res?.error || "unbekannt");
    return;
  }
  const r = res.data.Results?.[0] || {};
  const items = r.LoadOutInventory?.XPInfo?.length ?? 0;
  status.textContent = `OK: ${r.DisplayName}, MR ${r.PlayerLevel}, ${items} Items mit Erfahrung.\nHandy-Stand: ${res.sync?.message || "-"}`;
}

document.getElementById("save").addEventListener("click", save);
document.getElementById("test").addEventListener("click", test);
load();

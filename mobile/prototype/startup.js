"use strict";
const connection = document.getElementById("connection");
const button = document.getElementById("check");
let generation = 0;
let active;
async function updateConnection() {
  const current = ++generation;
  active?.abort();
  if (!navigator.onLine) {
    connection.textContent = "Device reports that it is offline.";
    button.disabled = false;
    return;
  }
  const controller = new AbortController();
  active = controller;
  button.disabled = true;
  connection.textContent = "Checking secure server connection…";
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch("https://www.sewsiness.com/api/native/health", {
      credentials: "omit", cache: "no-store", redirect: "error", signal: controller.signal
    });
    if (!response.ok) throw new Error("Unavailable");
    const data = await response.json();
    if (data.ok !== true || data.service !== "sewsiness-native" || data.version !== 1) throw new Error("Unexpected response");
    if (current === generation) connection.textContent = "Sewsiness server is reachable. Sign-in is not enabled.";
  } catch {
    if (current === generation) connection.textContent = "Server connection could not be verified. Try again.";
  } finally {
    clearTimeout(timer);
    if (current === generation) { button.disabled = false; active = undefined; }
  }
}
button.addEventListener("click", updateConnection);
window.addEventListener("online", updateConnection);
window.addEventListener("offline", updateConnection);
updateConnection();

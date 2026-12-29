"use strict";
import {requestNative} from "./platform.js";
const connection = document.getElementById("connection");
const panel = document.getElementById("connection-panel");
const button = document.getElementById("check");
let generation = 0;
let active;
async function updateConnection() {
  const current = ++generation;
  active?.abort();
  if (!navigator.onLine) {
    panel.hidden = false;
    connection.textContent = "You are offline.";
    button.disabled = false;
    return;
  }
  const controller = new AbortController();
  active = controller;
  button.disabled = true;
  connection.textContent = "Checking connection…";
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await requestNative("https://www.sewsiness.com/api/native/health", {
      credentials: "omit", cache: "no-store", redirect: "error", signal: controller.signal
    });
    if (!response.ok) throw new Error("Unavailable");
    const data = await response.json();
    if (data.ok !== true || data.service !== "sewsiness-native" || data.version !== 1) throw new Error("Unexpected response");
    if (current === generation) { panel.hidden = true; connection.textContent = ""; }
  } catch {
    if (current === generation) { panel.hidden = false; connection.textContent = "Unable to connect. Please retry."; }
  } finally {
    clearTimeout(timer);
    if (current === generation) { button.disabled = false; active = undefined; }
  }
}
button.addEventListener("click", updateConnection);
window.addEventListener("online", updateConnection);
window.addEventListener("offline", updateConnection);
updateConnection();

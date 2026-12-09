"use strict";
const status = document.getElementById("connection");
function updateConnection() {
  status.textContent = navigator.onLine ? "Device reports a network connection. Server access has not been checked." : "Device reports that it is offline.";
}
document.getElementById("check").addEventListener("click", updateConnection);
window.addEventListener("online", updateConnection);
window.addEventListener("offline", updateConnection);
updateConnection();

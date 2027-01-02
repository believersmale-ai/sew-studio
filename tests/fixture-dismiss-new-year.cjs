// Only for unrelated loopback browser regressions. The greeting has its own
// end-to-end test; ordinary workflow fixtures model a user who closes it.
async function dismissSeasonalGreeting(page) {
  await page.addInitScript(() => {
    if (location.hostname !== "127.0.0.1" || location.pathname !== "/app") return;
    const closeGreeting = () => {
      const greeting = document.querySelector("[data-new-year-welcome]");
      const close = greeting?.querySelector('button[aria-label="Dismiss New Year greeting"]');
      if (close instanceof HTMLButtonElement && !close.disabled) close.click();
    };
    const observer = new MutationObserver(closeGreeting);
    observer.observe(document, { childList: true, subtree: true });
    closeGreeting();
  });
}
module.exports = { dismissSeasonalGreeting };

// Validate only; never print or return the connection URI or its components.
export function validBackupConnection(value) {
  if (typeof value !== "string" || value.length > 4096 || /[\s?#]/.test(value)) return false;
  try {
    const u = new URL(value);
    return ["postgres:", "postgresql:"].includes(u.protocol) &&
      Boolean(u.username && u.password) && /^[A-Za-z0-9.-]+$/.test(u.hostname) &&
      /^\/[^/]+$/.test(u.pathname) && !u.search && !u.hash &&
      (!u.port || (Number(u.port) > 0 && Number(u.port) <= 65535));
  } catch { return false; }
}
if (process.argv[1]?.endsWith("/backup-connection-policy.mjs")) {
  if (!validBackupConnection(process.env.BACKUP_DATABASE_URL)) {
    console.error("Backup connection URI rejected. Supply a TLS-verified PostgreSQL URI without connection overrides.");
    process.exitCode = 1;
  }
}

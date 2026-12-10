// Only a reviewed native plugin may persist refresh credentials.
// Access credentials remain in process memory.
export function createSecureSession(plugin) {
  let access = null;
  let queue = Promise.resolve();
  const serial = (fn) => {
    const result = queue.then(fn);
    queue = result.catch(() => {});
    return result;
  };
  const requirePlugin = () => {
    if (!plugin || !["read","write","clear"].every(key => typeof plugin[key] === "function"))
      throw new Error("Secure device storage unavailable");
    return plugin;
  };
  const valid = (token, prefix) => typeof token === "string" &&
    new RegExp("^" + prefix + "_[A-Za-z0-9_-]{43}$").test(token);
  return Object.freeze({
    getAccess: () => access,
    readRefresh: () => serial(async () => {
      const result = await requirePlugin().read();
      if (result?.token == null) return null;
      if (!valid(result.token,"snr")) throw new Error("Invalid stored credential");
      return result.token;
    }),
    accept: (tokens) => serial(async () => {
      access = null;
      if (!valid(tokens?.accessToken,"sna") || !valid(tokens?.refreshToken,"snr"))
        throw new Error("Invalid session credentials");
      await requirePlugin().write({token:tokens.refreshToken});
      access = tokens.accessToken;
    }),
    clear: () => {
      access = null;
      return serial(async () => {
        access = null;
        await requirePlugin().clear();
      });
    }
  });
}

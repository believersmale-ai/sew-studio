// Only a reviewed native plugin may persist refresh credentials.
// Access credentials remain in process memory.
export function createSecureSession(plugin) {
  let access = null;
  let generation = 0;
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
    biometricAvailability: () => serial(async () => {
      const native = requirePlugin();
      return typeof native.biometricAvailability === 'function' ? await native.biometricAvailability() : {available:false};
    }),
    readRefresh: () => {
      const epoch = generation;
      return serial(async () => {
      if (epoch !== generation) return null;
      const result = await requirePlugin().read();
      if (epoch !== generation || result?.token == null) return null;
      if (!valid(result.token,"snr")) throw new Error("Invalid stored credential");
      return result.token;
    });
    },
    accept: (tokens, enableBiometrics = false) => {
      const epoch = generation;
      return serial(async () => {
      if (epoch !== generation) throw new Error("Session cancelled");
      access = null;
      if (!valid(tokens?.accessToken,"sna") || !valid(tokens?.refreshToken,"snr"))
        throw new Error("Invalid session credentials");
      await requirePlugin().write({token:tokens.refreshToken, ...(enableBiometrics ? {enableBiometrics:true} : {})});
      if (epoch !== generation) throw new Error("Session cancelled");
      access = tokens.accessToken;
    });
    },
    clear: () => {
      generation++;
      access = null;
      return serial(async () => {
        access = null;
        await requirePlugin().clear();
      });
    }
  });
}

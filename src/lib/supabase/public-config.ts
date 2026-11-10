export function parseHttpOrigin(url: string | undefined) {
  if (!url) return null;
  try {
    const endpoint = new URL(url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
    if (
      (endpoint.protocol === "https:" || (local && endpoint.protocol === "http:")) &&
      !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash &&
      endpoint.pathname === "/"
    ) {
      return endpoint.origin;
    }
  } catch {
    return null;
  }

  return null;
}

export function parsePublicSupabaseConfig(url: string | undefined, key: string | undefined) {
  const origin = parseHttpOrigin(url);
  return origin && key && /^sb_publishable_[A-Za-z0-9_-]+$/.test(key)
    ? { url: origin, key }
    : null;
}

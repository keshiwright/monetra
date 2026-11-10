export function parsePublicSupabaseConfig(url: string | undefined, key: string | undefined) {
  if (!url || !key || !/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)) {
    return null;
  }

  try {
    const endpoint = new URL(url);
    const local = ["localhost", "127.0.0.1", "[::1]"].includes(endpoint.hostname);
    if (
      (endpoint.protocol === "https:" || (local && endpoint.protocol === "http:")) &&
      !endpoint.username && !endpoint.password && !endpoint.search && !endpoint.hash &&
      endpoint.pathname === "/"
    ) {
      return { url: endpoint.origin, key };
    }
  } catch {
    return null;
  }

  return null;
}

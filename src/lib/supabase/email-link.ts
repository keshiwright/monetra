export function isLinkCode(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{1,1024}$/.test(value);
}

export function isLinkFlowId(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9_-]{8,64}$/.test(value);
}

export function isImplicitEmailType(value: unknown): value is "invite" | "recovery" {
  return value === "invite" || value === "recovery";
}

export function isLinkAccessToken(value: unknown): value is string {
  return typeof value === "string" && value.length <= 8192 &&
    /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(value);
}

export function isLinkRefreshToken(value: unknown): value is string {
  return typeof value === "string" && /^[A-Za-z0-9._-]{1,4096}$/.test(value);
}

export function readEmailLink(search: string, hash: string) {
  const query = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.slice(1));
  const hasError = (params: URLSearchParams) =>
    ["error", "error_code", "error_description"].some((key) => params.has(key));
  const hasTokens = (params: URLSearchParams) =>
    params.has("access_token") || params.has("refresh_token");
  const hasUnsupportedCredentials = (params: URLSearchParams) =>
    ["token", "token_hash", "provider_token", "provider_refresh_token"].some((key) => params.has(key));
  const invalid = { kind: "invalid" } as const;

  if (hasError(query) || hasError(fragment) || hasTokens(query) || fragment.has("code") ||
    hasUnsupportedCredentials(query) || hasUnsupportedCredentials(fragment)) return invalid;

  if (query.has("code")) {
    const [code, duplicate] = query.getAll("code");
    const [flowId, duplicateFlowId] = query.getAll("sb_flow_id");
    if (hasTokens(fragment) || duplicate !== undefined || !isLinkCode(code) ||
      duplicateFlowId !== undefined || (flowId !== undefined && !isLinkFlowId(flowId))) return invalid;
    return { kind: "code", code, ...(flowId === undefined ? {} : { flowId }) } as const;
  }

  if (hasTokens(fragment)) {
    const [accessToken, duplicateAccess] = fragment.getAll("access_token");
    const [refreshToken, duplicateRefresh] = fragment.getAll("refresh_token");
    const [type, duplicateType] = fragment.getAll("type");
    return duplicateAccess === undefined && duplicateRefresh === undefined &&
      duplicateType === undefined && isImplicitEmailType(type) &&
      isLinkAccessToken(accessToken) && isLinkRefreshToken(refreshToken)
      ? { kind: "tokens", type, accessToken, refreshToken } as const
      : invalid;
  }

  return { kind: "none" } as const;
}

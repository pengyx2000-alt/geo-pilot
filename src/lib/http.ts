export function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  return Response.json(data, {
    status,
    headers: {
      "cache-control": "private, no-store",
      ...headers,
    },
  });
}

export function publicJson(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: {
      "cache-control": "no-store",
      "access-control-allow-origin": "*",
    },
  });
}

export function assertSameOriginMutation(request: Request): Response | null {
  const site = request.headers.get("sec-fetch-site");
  if (site === "same-origin" || site === "none") return null;
  if (site) {
    return json({ error: "请求来源无效" }, 403);
  }
  const origin = request.headers.get("origin");
  if (!origin || origin === "null") {
    return json({ error: "请求来源无效" }, 403);
  }
  return null;
}

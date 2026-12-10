import { DEFAULT_SETTINGS } from "../config";

/** Deployment-owned upstream; browser preferences never choose the target. */
export function pdseBackendUrl(): string {
  const url = new URL(
    process.env.PDSE_BACKEND_URL || DEFAULT_SETTINGS.serviceUrl,
  );
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.pathname !== "/" ||
    url.search ||
    url.hash
  )
    throw Error("PDSE_BACKEND_URL must be an HTTP(S) origin.");
  return url.origin;
}

const requestHeaders = [
  "accept",
  "content-type",
  "range",
  "if-range",
  "if-none-match",
  "if-modified-since",
  "last-event-id",
];
const responseHeaders = [
  "content-type",
  "content-disposition",
  "content-range",
  "accept-ranges",
  "etag",
  "last-modified",
  "retry-after",
  "allow",
  "x-accel-buffering",
];

/** Stream PDSE bytes unchanged; do not parse results or buffer media/uploads. */
export async function proxyPdse(request: Request): Promise<Response> {
  const incoming = new URL(request.url);
  const origin = request.headers.get("origin");
  const host = request.headers.get("host") || incoming.host;
  if (origin && origin !== `${incoming.protocol}//${host}`)
    return Response.json({ detail: "Origin is not allowed" }, { status: 403 });

  try {
    const target = new URL(
      incoming.pathname + incoming.search,
      pdseBackendUrl(),
    );
    const headers = new Headers({ "accept-encoding": "identity" });
    for (const name of requestHeaders) {
      const value = request.headers.get(name);
      if (value !== null) headers.set(name, value);
    }
    const options: RequestInit & { duplex?: "half" } = {
      method: request.method,
      headers,
      cache: "no-store",
      redirect: "manual",
      signal: request.signal,
    };
    if (request.body && !["GET", "HEAD"].includes(request.method)) {
      options.body = request.body;
      options.duplex = "half";
    }
    const upstream = await fetch(target, options);
    const forwarded = new Headers({ "cache-control": "no-store" });
    for (const name of responseHeaders) {
      const value = upstream.headers.get(name);
      if (value !== null) forwarded.set(name, value);
    }
    const location = upstream.headers.get("location");
    if (location) {
      const redirect = new URL(location, target);
      forwarded.set(
        "location",
        redirect.origin === target.origin
          ? `${redirect.pathname}${redirect.search}${redirect.hash}`
          : redirect.href,
      );
    }
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: forwarded,
    });
  } catch (error) {
    if (request.signal.aborted) return new Response(null, { status: 499 });
    console.error("PDSE proxy request failed:", error);
    return Response.json(
      { detail: "Cannot reach PDSE. Check the VisualPanel server connection." },
      { status: 502 },
    );
  }
}

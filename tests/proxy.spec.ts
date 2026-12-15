import assert from "node:assert/strict";
import { test } from "@playwright/test";
import { GET, POST, DELETE } from "../src/app/api/v1/[...path]/route";
import { pdseBackendUrl } from "../src/lib/server/pdse";
import { apiUrl } from "../src/lib/api/client";
import { DEFAULT_SETTINGS } from "../src/lib/config";

const originalFetch = globalThis.fetch;
const originalBackend = process.env.PDSE_BACKEND_URL;
test.beforeEach(() => {
  process.env.PDSE_BACKEND_URL = "http://pdse.internal:8000";
});
test.afterEach(() => {
  globalThis.fetch = originalFetch;
  if (originalBackend === undefined) delete process.env.PDSE_BACKEND_URL;
  else process.env.PDSE_BACKEND_URL = originalBackend;
});

test("browser API URLs stay same-origin even with an old stored service URL", () => {
  const path = "/workspace/3D-PDSE/outputs/photos/背部 photo";
  const settings = { ...DEFAULT_SETTINGS, serviceUrl: "http://old-host:8000" };
  const result = apiUrl(settings, "/resources/file", { path });
  assert(result.startsWith("/api/v1/resources/file?"));
  const url = new URL(result, "http://localhost:13000");
  assert.equal(url.origin, "http://localhost:13000");
  assert.equal(url.searchParams.get("path"), path);
  assert.equal(url.searchParams.get("directory"), "outputs");
});

test("proxy preserves query, range and download metadata without forwarding browser credentials", async () => {
  const bytes = Uint8Array.from([0, 255, 10, 128]);
  const request = new Request(
    "http://0.0.0.0:3000/api/v1/resources/file?directory=outputs&path=photos%2Fback+photo",
    {
      headers: {
        host: "localhost:13000",
        origin: "http://localhost:13000",
        range: "bytes=10-13",
        cookie: "browser-only=value",
        authorization: "browser-only",
      },
    },
  );
  globalThis.fetch = async (input, options) => {
    const target = new URL(String(input));
    assert.equal(target.origin, "http://pdse.internal:8000");
    assert.equal(target.pathname, "/api/v1/resources/file");
    assert.equal(target.searchParams.get("path"), "photos/back photo");
    const headers = new Headers(options?.headers);
    assert.equal(headers.get("range"), "bytes=10-13");
    for (const name of ["origin", "host", "cookie", "authorization"])
      assert.equal(headers.get(name), null);
    assert.equal(options?.cache, "no-store");
    return new Response(bytes, {
      status: 206,
      headers: {
        "content-type": "application/zip",
        "content-disposition": "attachment; filename=photo.zip",
        "content-range": "bytes 10-13/100",
        "accept-ranges": "bytes",
        "content-length": "4",
      },
    });
  };
  const response = await GET(request);
  assert.equal(response.status, 206);
  assert.equal(response.headers.get("content-type"), "application/zip");
  assert.equal(
    response.headers.get("content-disposition"),
    "attachment; filename=photo.zip",
  );
  assert.equal(response.headers.get("content-range"), "bytes 10-13/100");
  assert.equal(response.headers.get("content-length"), null);
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), bytes);
});

test("upload body is passed as a stream and original binary bytes reach PDSE", async () => {
  let pulled = false;
  const bytes = Uint8Array.from([0, 255, 97, 0, 13, 10]);
  const source = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulled = true;
      controller.enqueue(bytes);
      controller.close();
    },
  });
  const request = new Request(
    "http://localhost:3000/api/v1/resources/upload?filename=rgbd.mkv",
    {
      method: "POST",
      headers: { "content-type": "application/octet-stream" },
      body: source,
      duplex: "half",
    } as RequestInit,
  );
  globalThis.fetch = async (_input, options) => {
    assert.equal(options?.method, "POST");
    assert.equal(options?.body, request.body);
    assert.equal((options as RequestInit & { duplex: string }).duplex, "half");
    assert.equal(
      new Headers(options?.headers).get("content-type"),
      "application/octet-stream",
    );
    const uploaded = new Uint8Array(
      await new Response(options?.body).arrayBuffer(),
    );
    assert(pulled);
    assert.deepEqual(uploaded, bytes);
    return Response.json({ id: "uploaded" }, { status: 201 });
  };
  const response = await POST(request);
  assert.equal(response.status, 201);
  assert.deepEqual(await response.json(), { id: "uploaded" });
});

test("SSE delivers events before EOF and cancellation releases the upstream stream", async () => {
  let controller!: ReadableStreamDefaultController<Uint8Array>;
  let cancelled = false;
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    start(value) {
      controller = value;
    },
    cancel() {
      cancelled = true;
    },
  });
  globalThis.fetch = async (_input, options) => {
    assert.equal(new Headers(options?.headers).get("last-event-id"), "42");
    return new Response(body, {
      headers: {
        "content-type": "text/event-stream",
        "x-accel-buffering": "no",
      },
    });
  };
  const response = await GET(
    new Request("http://localhost:3000/api/v1/jobs/events", {
      headers: { "last-event-id": "42" },
    }),
  );
  assert.equal(response.headers.get("content-type"), "text/event-stream");
  assert.equal(response.headers.get("x-accel-buffering"), "no");
  const reader = response.body!.getReader();
  const first = 'event: job-update\ndata: {"status":"running"}\n\n';
  controller.enqueue(encoder.encode(first));
  assert.equal(new TextDecoder().decode((await reader.read()).value), first);
  controller.enqueue(encoder.encode(": heartbeat\n\n"));
  assert.equal(
    new TextDecoder().decode((await reader.read()).value),
    ": heartbeat\n\n",
  );
  await reader.cancel();
  assert(cancelled);
});

test("DELETE forwards its exact JSON path and preserves PDSE error details", async () => {
  const path = "/workspace/3D-PDSE/outputs/photos/back photo";
  globalThis.fetch = async (_input, options) => {
    assert.equal(options?.method, "DELETE");
    assert.deepEqual(await new Response(options?.body).json(), { path });
    return Response.json(
      { detail: "Resource belongs to an active job" },
      { status: 409 },
    );
  };
  const response = await DELETE(
    new Request("http://localhost:3000/api/v1/resources/file", {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ path }),
    }),
  );
  assert.equal(response.status, 409);
  assert.deepEqual(await response.json(), {
    detail: "Resource belongs to an active job",
  });
});

test("foreign browser origins are rejected before contacting PDSE", async () => {
  globalThis.fetch = async () => {
    throw Error("Must not contact PDSE");
  };
  const response = await POST(
    new Request("http://localhost:3000/api/v1/jobs/recording", {
      method: "POST",
      headers: { origin: "https://foreign.example" },
    }),
  );
  assert.equal(response.status, 403);
});

test("client abort reaches the upstream fetch", async () => {
  const controller = new AbortController();
  const request = new Request("http://localhost:3000/api/v1/jobs/events", {
    signal: controller.signal,
  });
  globalThis.fetch = async (_input, options) => {
    assert.equal(options?.signal, request.signal);
    return new Promise<Response>((_resolve, reject) => {
      options!.signal!.addEventListener(
        "abort",
        () => reject(new DOMException("Aborted", "AbortError")),
        { once: true },
      );
    });
  };
  const pending = GET(request);
  controller.abort();
  assert.equal((await pending).status, 499);
});

test("upstream redirects stay on the frontend origin", async () => {
  globalThis.fetch = async (_input, options) => {
    assert.equal(options?.redirect, "manual");
    return new Response(null, {
      status: 307,
      headers: {
        location: "http://pdse.internal:8000/api/v1/jobs?directory=outputs",
      },
    });
  };
  const response = await GET(new Request("http://localhost:3000/api/v1/jobs/"));
  assert.equal(response.status, 307);
  assert.equal(
    response.headers.get("location"),
    "/api/v1/jobs?directory=outputs",
  );
});

test("server configuration accepts only an HTTP(S) origin", () => {
  for (const value of [
    "file:///tmp/pdse",
    "http://user:password@backend",
    "http://backend/api/v1",
    "http://backend?target=elsewhere",
  ]) {
    process.env.PDSE_BACKEND_URL = value;
    assert.throws(pdseBackendUrl, /HTTP\(S\) origin/);
  }
  process.env.PDSE_BACKEND_URL = "http://pdse.internal:8000/";
  assert.equal(pdseBackendUrl(), "http://pdse.internal:8000");
});

test("connection failures return a gateway error without exposing internal error details", async () => {
  globalThis.fetch = async () => {
    throw Error("internal host connection refused");
  };
  const previous = console.error;
  console.error = () => {};
  try {
    const response = await GET(
      new Request("http://localhost:3000/api/v1/resources"),
    );
    assert.equal(response.status, 502);
    const body = await response.json();
    assert.match(body.detail, /Cannot reach PDSE/);
    assert(!JSON.stringify(body).includes("internal host"));
  } finally {
    console.error = previous;
  }
});

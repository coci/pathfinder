import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createViewerServer } from "./index.js";

describe("createViewerServer", () => {
  let projectRoot: string;
  let server: Server;
  let baseUrl: string;

  beforeEach(() => {
    projectRoot = fs.mkdtempSync(path.join(os.tmpdir(), "pathfinder-viewer-test-"));
  });

  afterEach(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(projectRoot, { recursive: true, force: true });
  });

  function start(): void {
    server = createViewerServer(projectRoot);
    server.listen(0);
  }

  async function get(pathname: string): Promise<Response> {
    const { port } = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${port}`;
    return fetch(`${baseUrl}${pathname}`);
  }

  it("serves .pf/graph.json when present", async () => {
    fs.mkdirSync(path.join(projectRoot, ".pf"), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, ".pf", "graph.json"), JSON.stringify({ hello: "graph" }));
    start();

    const res = await get("/api/graph.json");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("application/json");
    expect(await res.json()).toEqual({ hello: "graph" });
  });

  it("serves .pf/flows.json when present", async () => {
    fs.mkdirSync(path.join(projectRoot, ".pf"), { recursive: true });
    fs.writeFileSync(path.join(projectRoot, ".pf", "flows.json"), JSON.stringify({ hello: "flows" }));
    start();

    const res = await get("/api/flows.json");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ hello: "flows" });
  });

  it("404s on /api/graph.json when .pf/graph.json is missing", async () => {
    start();
    const res = await get("/api/graph.json");
    expect(res.status).toBe(404);
  });

  it("404s on /api/flows.json when .pf/flows.json is missing", async () => {
    start();
    const res = await get("/api/flows.json");
    expect(res.status).toBe(404);
  });

  it("rejects a percent-encoded path-traversal request with 400", async () => {
    // fetch()/curl both normalize ".." out of the URL client-side before the request
    // ever reaches the server, which would make this test pass regardless of whether
    // the server-side guard actually works — send the raw HTTP request over a socket
    // instead so the un-normalized path-traversal payload actually reaches the server.
    start();
    const { port } = server.address() as AddressInfo;

    const response = await new Promise<string>((resolve, reject) => {
      const socket = net.connect(port, "127.0.0.1", () => {
        socket.write(
          "GET /%2e%2e/%2e%2e/%2e%2e/etc/passwd HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n",
        );
      });
      let data = "";
      socket.on("data", (chunk) => (data += chunk.toString()));
      socket.on("end", () => resolve(data));
      socket.on("error", reject);
    });

    expect(response).toMatch(/^HTTP\/1\.1 400/);
  });
});

import { NetworkError, TejError } from "./errors.js";
import { USER_AGENT, backoffMs, defaultSleep, isRecord, parseBody, raiseForStatus, retryDelayMs, type FetchLike, type Sleep } from "./http.js";
import type { BulkLink } from "./types.js";

/** Asks for the file as is, so its size matches `Content-Length`. Sends no key. */
export function fetchLink(fetch: FetchLike, url: string): Promise<Response> {
  return fetch(url, { method: "GET", headers: { "User-Agent": USER_AGENT, "Accept-Encoding": "identity" }, redirect: "follow" });
}

/** Body size to check against, or "framed" when fetch itself fails on a cut body. */
function expectedBytes(res: Response, linkBytes: unknown): number | "framed" | undefined {
  if ((res.headers.get("content-encoding") ?? "identity").trim().toLowerCase() !== "identity") return "framed";
  const length = res.headers.get("content-length")?.trim() ?? "";
  if (/^\d+$/.test(length)) return Number(length);
  if (/chunked/i.test(res.headers.get("transfer-encoding") ?? "")) return "framed";
  return typeof linkBytes === "number" && linkBytes > 0 ? linkBytes : undefined;
}

function checkedBody(body: ReadableStream<Uint8Array>, expected: number | "framed" | undefined): ReadableStream<Uint8Array> {
  const reader = body.getReader();
  let n = 0;
  return new ReadableStream<Uint8Array>({
    async pull(ctrl) {
      const r = await reader.read().catch((err: unknown) => {
        throw new NetworkError(`download cut short after ${n} bytes: ${String(err)}`, { cause: err });
      });
      if (!r.done) {
        n += r.value.byteLength;
        ctrl.enqueue(r.value);
        return;
      }
      if (typeof expected === "number" && n < expected) throw new NetworkError(`download incomplete: got ${n} of ${expected} bytes`);
      ctrl.close();
    },
    cancel: (reason) => reader.cancel(reason),
  });
}

/** The same response with a body that errors when it ends early. */
export function checkedResponse(res: Response, linkBytes: unknown): Response {
  if (typeof res.body?.getReader !== "function") return res;
  const out = new Response(checkedBody(res.body, expectedBytes(res, linkBytes)), {
    status: res.status,
    statusText: res.statusText,
    headers: res.headers,
  });
  Object.defineProperty(out, "url", { value: res.url });
  return out;
}

interface NodeFile {
  appendFile(data: Uint8Array): Promise<void>;
  close(): Promise<void>;
}

interface NodeFs {
  mkdir(path: string, opts: { recursive: boolean }): Promise<unknown>;
  open(path: string, flags: string): Promise<NodeFile>;
  rename(from: string, to: string): Promise<void>;
  rm(path: string, opts: { force: boolean }): Promise<void>;
  stat(path: string): Promise<{ isDirectory(): boolean }>;
}

// The specifier is a variable so browser bundlers leave it alone.
const FS_MODULE: string = "node:fs/promises";

export async function nodeFs(): Promise<NodeFs> {
  try {
    return (await import(/* webpackIgnore: true */ /* @vite-ignore */ FS_MODULE)) as NodeFs;
  } catch (err) {
    throw new TejError("download() needs a file system (Node, Bun or Deno); use bulkFetch() here", { cause: err });
  }
}

export async function destPath(fs: NodeFs, dest: string | undefined, file: string): Promise<string> {
  if (dest === undefined) return file;
  if (/[/\\]$/.test(dest)) {
    await fs.mkdir(dest, { recursive: true });
    return dest + file;
  }
  const isDir = await fs.stat(dest).then((s) => s.isDirectory(), () => false);
  return isDir ? `${dest}/${file}` : dest;
}

export interface DownloadFileOptions {
  fetch: FetchLike;
  maxRetries: number;
  sleep?: Sleep | undefined;
  /** New link for a retry that finds the old one expired. */
  refresh: () => Promise<BulkLink>;
}

/** Writes beside `dest` and renames only when every byte arrived. */
export async function downloadFile(fs: NodeFs, link: BulkLink, dest: string, opts: DownloadFileOptions): Promise<void> {
  const sleep = opts.sleep ?? defaultSleep;
  let waitedMs = 0;
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= opts.maxRetries;
    const part = `${dest}.${Math.random().toString(36).slice(2, 10)}.part`;
    try {
      const res = await fetchLink(opts.fetch, link.url).catch((err: unknown) => {
        throw new NetworkError(`download failed: ${String(err)}`, { cause: err });
      });
      if (res.ok) {
        await writeBody(fs, res, link.bytes, part);
        await fs.rename(part, dest);
        return;
      }
      const body = parseBody(await res.text(), res.status, undefined);
      if (!last && attempt > 0 && isRecord(body) && body.error === "link_expired") {
        link = await opts.refresh();
        continue;
      }
      const delay = last ? undefined : retryDelayMs(res.status, body, res.headers, attempt, waitedMs);
      if (delay === undefined) raiseForStatus(res.status, body, undefined, res.headers);
      else {
        if (res.status === 429) waitedMs += delay;
        await sleep(delay);
      }
    } catch (err) {
      if (last || !(err instanceof NetworkError)) throw err;
      await sleep(backoffMs(attempt));
    } finally {
      await fs.rm(part, { force: true });
    }
  }
}

async function writeBody(fs: NodeFs, res: Response, linkBytes: unknown, part: string): Promise<void> {
  if (typeof res.body?.getReader !== "function") throw new TejError("download() needs a fetch with a streaming body");
  const expected = expectedBytes(res, linkBytes);
  if (expected === undefined) throw new TejError("download has no Content-Length, cannot verify that it is complete");
  const reader = checkedBody(res.body, expected).getReader();
  const file = await fs.open(part, "wx");
  try {
    for (let r = await reader.read(); !r.done; r = await reader.read()) await file.appendFile(r.value);
  } catch (err) {
    await reader.cancel().catch(() => {});
    throw err;
  } finally {
    await file.close();
  }
}

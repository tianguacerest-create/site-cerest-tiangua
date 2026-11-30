/** Cloudflare Worker entry point for the vinext-starter template. */
import { handleImageOptimization, DEFAULT_DEVICE_SIZES, DEFAULT_IMAGE_SIZES } from "vinext/server/image-optimization";
import handler from "vinext/server/app-router-entry";

interface Env {
  ASSETS: Fetcher;
  DB: D1Database;
  ADMIN_USERNAME: string;
  ADMIN_PASSWORD: string;
  SESSION_SECRET: string;
  IMAGES: {
    input(stream: ReadableStream): {
      transform(options: Record<string, unknown>): {
        output(options: { format: string; quality: number }): Promise<{ response(): Response }>;
      };
    };
  };
}
interface ExecutionContext { waitUntil(promise: Promise<unknown>): void; passThroughOnException(): void; }

const COOKIE = "cerest_admin_session";
const SESSION_SECONDS = 8 * 60 * 60;
const json = (data: unknown, status = 200, headers: HeadersInit = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", ...headers } });
const b64url = (value: Uint8Array) => btoa(Array.from(value, b => String.fromCharCode(b)).join("")).replace(/=/g, "").replace(/\+/g, "-").replace(/\//g, "_");
const fromB64url = (value: string) => Uint8Array.from(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4)), c => c.charCodeAt(0));
const equal = (a: string, b: string) => {
  const aa = new TextEncoder().encode(a), bb = new TextEncoder().encode(b);
  let diff = aa.length ^ bb.length;
  for (let i = 0; i < Math.max(aa.length, bb.length); i++) diff |= (aa[i] ?? 0) ^ (bb[i] ?? 0);
  return diff === 0;
};
async function signature(payload: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64url(new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(payload))));
}
async function makeSession(env: Env) {
  const payload = b64url(new TextEncoder().encode(JSON.stringify({ sub: env.ADMIN_USERNAME, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })));
  return payload + "." + await signature(payload, env.SESSION_SECRET);
}
async function authenticated(request: Request, env: Env) {
  if (!env.SESSION_SECRET || !env.ADMIN_USERNAME) return false;
  const raw = request.headers.get("cookie")?.split(";").map(x => x.trim()).find(x => x.startsWith(COOKIE + "="))?.slice(COOKIE.length + 1);
  if (!raw) return false;
  const [payload, sig] = raw.split(".");
  if (!payload || !sig || !equal(sig, await signature(payload, env.SESSION_SECRET))) return false;
  try {
    const data = JSON.parse(new TextDecoder().decode(fromB64url(payload)));
    return data.sub === env.ADMIN_USERNAME && Number(data.exp) > Math.floor(Date.now() / 1000);
  } catch { return false; }
}
function originAllowed(request: Request) {
  const origin = request.headers.get("origin");
  return !origin || origin === new URL(request.url).origin;
}
function cookie(value: string, maxAge: number) {
  return `${COOKIE}=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
}
async function adminApi(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url), path = url.pathname, method = request.method;
  if (!env.DB || !env.ADMIN_USERNAME || !env.ADMIN_PASSWORD || !env.SESSION_SECRET) return json({ error: "Serviço administrativo ainda não configurado." }, 503);

  if (path === "/api/agenda" && method === "GET") {
    const month = url.searchParams.get("month");
    if (month && !/^\d{4}-\d{2}$/.test(month)) return json({ error: "Mês inválido." }, 400);
    const query = month
      ? env.DB.prepare("SELECT id, date, title, time, category, location, description FROM agenda_events WHERE date >= ? AND date <= ? ORDER BY date, time, title").bind(month + "-01", month + "-31")
      : env.DB.prepare("SELECT id, date, title, time, category, location, description FROM agenda_events ORDER BY date, time, title");
    const result = await query.all();
    return json({ events: result.results ?? [] }, 200, { "cache-control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" });
  }

  if (path.startsWith("/api/admin/")) {
    if (!originAllowed(request)) return json({ error: "Origem não autorizada." }, 403);
    if (path === "/api/admin/login" && method === "POST") {
      const recent = await env.DB.prepare("SELECT COUNT(*) AS total FROM admin_login_attempts WHERE attempted_at > ? AND success = 0").bind(Date.now() - 15 * 60 * 1000).first<{total:number}>();
      if ((recent?.total ?? 0) >= 8) return json({ error: "Muitas tentativas. Aguarde 15 minutos." }, 429);
      let body: any;
      try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
      const ok = typeof body?.username === "string" && typeof body?.password === "string" && equal(body.username, env.ADMIN_USERNAME) && equal(body.password, env.ADMIN_PASSWORD);
      await env.DB.prepare("INSERT INTO admin_login_attempts (attempted_at, success) VALUES (?, ?)").bind(Date.now(), ok ? 1 : 0).run();
      if (!ok) return json({ error: "Usuário ou senha incorretos." }, 401);
      const token = await makeSession(env);
      return json({ ok: true }, 200, { "set-cookie": cookie(token, SESSION_SECONDS) });
    }
    if (path === "/api/admin/logout" && method === "POST") return json({ ok: true }, 200, { "set-cookie": cookie("", 0) });
    if (path === "/api/admin/session" && method === "GET") return json({ authenticated: await authenticated(request, env) });
    if (!(await authenticated(request, env))) return json({ error: "Não autenticado." }, 401);

    if (path === "/api/admin/events" && method === "GET") {
      const result = await env.DB.prepare("SELECT id, date, title, time, category, location, description FROM agenda_events ORDER BY date DESC, time").all();
      return json({ events: result.results ?? [] });
    }
    if (path === "/api/admin/events" && method === "POST") {
      let body: any;
      try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
      if (!validEvent(body)) return json({ error: "Informe título e data válidos." }, 400);
      const id = crypto.randomUUID();
      await env.DB.prepare("INSERT INTO agenda_events (id,date,title,time,category,location,description) VALUES (?,?,?,?,?,?,?)")
        .bind(id, body.date, body.title.trim(), clean(body.time), clean(body.category), clean(body.location), clean(body.description)).run();
      return json({ ok: true, id }, 201);
    }
    const match = path.match(/^\/api\/admin\/events\/([a-f0-9-]{36})$/i);
    if (match && method === "PUT") {
      let body: any;
      try { body = await request.json(); } catch { return json({ error: "Dados inválidos." }, 400); }
      if (!validEvent(body)) return json({ error: "Informe título e data válidos." }, 400);
      const result = await env.DB.prepare("UPDATE agenda_events SET date=?, title=?, time=?, category=?, location=?, description=?, updated_at=CURRENT_TIMESTAMP WHERE id=?")
        .bind(body.date, body.title.trim(), clean(body.time), clean(body.category), clean(body.location), clean(body.description), match[1]).run();
      if (!result.meta.changes) return json({ error: "Ação não encontrada." }, 404);
      return json({ ok: true });
    }
    if (match && method === "DELETE") {
      const result = await env.DB.prepare("DELETE FROM agenda_events WHERE id=?").bind(match[1]).run();
      if (!result.meta.changes) return json({ error: "Ação não encontrada." }, 404);
      return json({ ok: true });
    }
    return json({ error: "Rota administrativa não encontrada." }, 404);
  }
  return json({ error: "Rota não encontrada." }, 404);
}
function clean(value: unknown) { return typeof value === "string" ? value.trim().slice(0, 2000) || null : null; }
function validEvent(body: any) {
  return body && typeof body.title === "string" && body.title.trim().length > 0 && body.title.trim().length <= 180
    && typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date)
    && !Number.isNaN(Date.parse(body.date + "T12:00:00Z"));
}

const worker = {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/agenda") || url.pathname.startsWith("/api/admin/")) {
      try { return await adminApi(request, env); }
      catch (error) { console.error("Agenda API error", error); return json({ error: "Não foi possível concluir a operação." }, 500); }
    }
    if (url.pathname === "/_vinext/image") {
      const allowedWidths = [...DEFAULT_DEVICE_SIZES, ...DEFAULT_IMAGE_SIZES];
      return handleImageOptimization(request, {
        fetchAsset: (path) => env.ASSETS.fetch(new Request(new URL(path, request.url))),
        transformImage: async (body, { width, format, quality }) => {
          const result = await env.IMAGES.input(body).transform(width > 0 ? { width } : {}).output({ format, quality });
          return result.response();
        },
      }, allowedWidths);
    }
    return handler.fetch(request, env, ctx);
  },
};
export default worker;

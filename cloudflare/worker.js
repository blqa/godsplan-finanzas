// Worker "godsplan-cash" (Cloudflare) que sirve https://cash.godsplan.dev
// En / está el calendario de pagos; en /presupuesto/ la app anterior (cuánto puedes gastar hoy).
// Lee los archivos directo de la rama main de GitHub, así que cada push
// se publica solo (tarda ~1 minuto por la caché).
const ORIGEN = "https://raw.githubusercontent.com/blqa/godsplan-finanzas/main";
const TIPOS = { html: "text/html; charset=utf-8", css: "text/css; charset=utf-8", js: "text/javascript; charset=utf-8", mjs: "text/javascript; charset=utf-8", json: "application/json", webmanifest: "application/manifest+json", svg: "image/svg+xml", png: "image/png", ico: "image/x-icon", woff2: "font/woff2", txt: "text/plain; charset=utf-8" };
// "?v=minuto" evita la caché de 5 min de raw.githubusercontent.com: los cambios salen en ~1 min
const traer = (ruta) => fetch(ORIGEN + ruta + "?v=" + Math.floor(Date.now() / 60000), { cf: { cacheTtl: 60, cacheEverything: true } });
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method !== "GET" && request.method !== "HEAD") return new Response("Método no permitido", { status: 405 });
    let ruta = decodeURIComponent(url.pathname);
    if (ruta.endsWith("/")) ruta += "index.html";
    if (ruta.includes("..") || /\/(\.|tests\/|README|firebase\.json|firestore\.rules|package\.json|cloudflare\/)/.test(ruta)) return new Response("No encontrado", { status: 404 });
    let ext = (ruta.split("/").pop().split(".")[1] ? ruta.split(".").pop() : "").toLowerCase();
    // Una carpeta sin "/" al final (ej. /presupuesto) se manda a /presupuesto/ para que sus rutas relativas funcionen
    if (!ext) { url.pathname += "/"; return Response.redirect(url.toString(), 301); }
    const res = await traer(ruta);
    if (!res.ok) {
      if (ext === "html") { const idx = await traer("/index.html"); return new Response(idx.body, { status: 200, headers: cabeceras("html", "/index.html") }); }
      return new Response("No encontrado", { status: 404 });
    }
    return new Response(res.body, { status: 200, headers: cabeceras(ext, ruta) });
  }
};
function cabeceras(ext, ruta) {
  const h = new Headers();
  h.set("Content-Type", TIPOS[ext] || "application/octet-stream");
  h.set("Cache-Control", /\/(icons|letras)\//.test(ruta) ? "public, max-age=86400" : "no-cache");
  h.set("X-Content-Type-Options", "nosniff");
  h.set("Referrer-Policy", "strict-origin-when-cross-origin");
  return h;
}

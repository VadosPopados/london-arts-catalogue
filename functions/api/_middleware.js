// Identifies the signed-in friend for every /api request.
//
// Cloudflare Access sits in front of the whole site and adds a signed JWT
// (Cf-Access-Jwt-Assertion) to each request. When ACCESS_TEAM_DOMAIN and
// ACCESS_AUD are set (recommended) we verify that token; otherwise we trust
// the Cf-Access-Authenticated-User-Email header Access adds. Set DEV_EMAIL in
// .dev.vars to use the API locally with `wrangler pages dev`.

let jwksCache = null;

function b64urlToBytes(s) {
  s = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(s + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

async function verifyAccessJwt(token, env) {
  const [h, p, sig] = token.split(".");
  const header = JSON.parse(new TextDecoder().decode(b64urlToBytes(h)));
  const payload = JSON.parse(new TextDecoder().decode(b64urlToBytes(p)));
  const team = env.ACCESS_TEAM_DOMAIN.replace(/^https?:\/\//, "").replace(/\/$/, "");
  if (!jwksCache || jwksCache.team !== team || Date.now() - jwksCache.at > 3600e3) {
    const r = await fetch(`https://${team}/cdn-cgi/access/certs`);
    jwksCache = { team, at: Date.now(), keys: (await r.json()).keys };
  }
  const jwk = jwksCache.keys.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("unknown key");
  const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
  const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64urlToBytes(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new Error("bad signature");
  const aud = Array.isArray(payload.aud) ? payload.aud : [payload.aud];
  if (!aud.includes(env.ACCESS_AUD)) throw new Error("bad audience");
  if (payload.exp * 1000 < Date.now()) throw new Error("expired");
  return payload.email;
}

export async function onRequest(ctx) {
  const { request, env } = ctx;
  let email = null;
  try {
    if (env.ACCESS_TEAM_DOMAIN && env.ACCESS_AUD) {
      const token = request.headers.get("cf-access-jwt-assertion");
      if (token) email = await verifyAccessJwt(token, env);
    } else {
      email = request.headers.get("cf-access-authenticated-user-email");
    }
  } catch (e) {
    return Response.json({ error: "auth: " + e.message }, { status: 401 });
  }
  if (!email && env.DEV_EMAIL) email = env.DEV_EMAIL;
  if (!email) return Response.json({ error: "not signed in" }, { status: 401 });
  if (!env.DB) return Response.json({ error: "database not bound" }, { status: 503 });
  ctx.data.email = email.toLowerCase();
  return ctx.next();
}

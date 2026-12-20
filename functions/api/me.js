import { state, USERNAME_RE } from "./_lib.js";

// POST {username}: choose the username friends see (unique, case-insensitive)
export const onRequestPost = async ({ request, env, data }) => {
  const body = await request.json().catch(() => ({}));
  const username = String(body.username ?? body.name ?? "").trim();
  if (!USERNAME_RE.test(username)) {
    return Response.json({ error: "Use 2–24 letters, numbers, dots, dashes or underscores." }, { status: 400 });
  }
  const taken = await env.DB.prepare("SELECT 1 FROM users WHERE lower(name) = lower(?) AND email != ?")
    .bind(username, data.email).first();
  if (taken) return Response.json({ error: "That username is taken." }, { status: 409 });
  await env.DB.prepare(
    "INSERT INTO users (email, name) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name"
  ).bind(data.email, username).run();
  return Response.json(await state(env, data.email));
};

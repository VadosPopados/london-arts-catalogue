import { state } from "./_lib.js";

// POST {name}: set the display name friends see
export const onRequestPost = async ({ request, env, data }) => {
  const { name } = await request.json().catch(() => ({}));
  const clean = typeof name === "string" ? name.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  if (!clean) return Response.json({ error: "name required" }, { status: 400 });
  await env.DB.prepare(
    "INSERT INTO users (email, name) VALUES (?, ?) ON CONFLICT(email) DO UPDATE SET name = excluded.name"
  ).bind(data.email, clean).run();
  return Response.json(await state(env, data.email));
};

import { state, defaultName } from "./_lib.js";

// POST {event_id, date: "YYYY-MM-DD", on: true|false, title?}
export const onRequestPost = async ({ request, env, data }) => {
  const body = await request.json().catch(() => ({}));
  const { event_id, date, on } = body;
  if (typeof event_id !== "string" || !/^[a-f0-9]{6,40}$/.test(event_id) || !/^\d{4}-\d\d-\d\d$/.test(date || "")) {
    return Response.json({ error: "bad request" }, { status: 400 });
  }
  const title = typeof body.title === "string" ? body.title.slice(0, 200) : null;
  await env.DB.prepare("INSERT OR IGNORE INTO users (email, name) VALUES (?, ?)").bind(data.email, defaultName(data.email)).run();
  if (on) {
    await env.DB.prepare(
      "INSERT OR IGNORE INTO interests (event_id, date, email, title, created_at) VALUES (?, ?, ?, ?, ?)"
    ).bind(event_id, date, data.email, title, new Date().toISOString()).run();
  } else {
    await env.DB.prepare("DELETE FROM interests WHERE event_id = ? AND date = ? AND email = ?").bind(event_id, date, data.email).run();
  }
  return Response.json(await state(env, data.email));
};

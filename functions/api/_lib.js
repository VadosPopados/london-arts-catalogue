export const defaultName = (email) => {
  const local = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\d+/g, "").trim();
  return (local || email).replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40);
};

export async function state(env, email) {
  // only keep interests for today onwards
  const today = new Date().toISOString().slice(0, 10);
  const [me, rows] = await Promise.all([
    env.DB.prepare("SELECT name FROM users WHERE email = ?").bind(email).first(),
    env.DB.prepare(
      `SELECT i.event_id, i.date, i.email, COALESCE(u.name, '') AS name
         FROM interests i LEFT JOIN users u ON u.email = i.email
        WHERE i.date >= ? ORDER BY i.date, i.created_at`).bind(today).all(),
  ]);
  return {
    me: { email, name: me?.name || defaultName(email) },
    interests: rows.results.map((r) => ({
      event_id: r.event_id, date: r.date, name: r.name || defaultName(r.email), mine: r.email === email,
    })),
  };
}

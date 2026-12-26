// Friends sign in with their email (Cloudflare Access), but the email is never
// sent to the browser: everyone is shown only by the username they choose.

export const USERNAME_RE = /^[A-Za-z0-9][A-Za-z0-9_.-]{1,23}$/;

// Older rows stored a name derived from the email ("anna.smith" -> "Anna Smith").
// Treat those as "no username yet" so the email is never hinted at.
const legacyName = (email) => {
  const local = email.split("@")[0].replace(/[._-]+/g, " ").replace(/\d+/g, "").trim();
  return (local || email).replace(/\b\w/g, (c) => c.toUpperCase()).slice(0, 40);
};
export const usernameOf = (email, name) => (name && name !== legacyName(email) ? name : null);

export async function state(env, email) {
  const today = new Date().toISOString().slice(0, 10); // only today onwards
  const [me, rows] = await Promise.all([
    env.DB.prepare("SELECT name FROM users WHERE email = ?").bind(email).first(),
    env.DB.prepare(
      `SELECT i.event_id, i.date, i.email, i.title, u.name AS name
         FROM interests i LEFT JOIN users u ON u.email = i.email
        WHERE i.date >= ? ORDER BY i.date, i.created_at`).bind(today).all(),
  ]);
  return {
    me: { username: usernameOf(email, me?.name) },
    interests: rows.results.map((r) => ({
      event_id: r.event_id, date: r.date, mine: r.email === email, title: r.title || null,
      name: usernameOf(r.email, r.name) || "A friend",
    })),
  };
}

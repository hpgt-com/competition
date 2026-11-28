// Loggen over alle endringer (AGENTS.md). Uten IP-adresser og nettleserinfo.
export async function audit(env, actor, action, subject = null, details = null) {
  await env.DB.prepare("INSERT INTO audit_log (actor, action, subject, details) VALUES (?, ?, ?, ?)")
    .bind(String(actor).slice(0, 200), action, subject, details === null ? null : String(details).slice(0, 2000)).run();
}

export type WelcomeRole = 'viewer' | 'scouter' | 'admin'

const roles = {
  viewer: {
    label: 'Viewer',
    overview: 'You can explore match reports, compare player and team statistics, and export match data.',
    next: 'Open a report in Matches. Use Video review to tag moments and leave notes for your team. Scouting data and scores remain protected.',
  },
  scouter: {
    label: 'Scouter',
    overview: 'Record points and edit scouting sessions assigned to you. You can also review and export data from all scouted matches.',
    next: 'Your administrator will share the scouting extension. Practice in Playground, then choose New match to start recording.',
  },
  admin: {
    label: 'Administrator',
    overview: 'You can manage team access, assign scouting sessions, and update official scores, content and system settings.',
    next: 'Open Team access to see who can view reports, scout matches and manage the workspace.',
  },
} satisfies Record<WelcomeRole, { label: string; overview: string; next: string }>

const escapeHtml = (value: string) => value.replace(/[&<>"']/g, c => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]!))

const loginUrl = 'https://admin.padelnachos.com/login'
const brand = 'https://admin.padelnachos.com/brand'
const tagline = 'Where fan passion meets sports science.'
const instructions = 'Use Google or choose “Email me a sign-in link”. You don’t need a new password.'
const notice = 'If you weren’t expecting this invitation, contact your team administrator before signing in.'

export function teamWelcomeTemplate({ email, role }: { email: string; role: WelcomeRole }) {
  const { label, overview, next } = roles[role]
  const subject = `Welcome to Padel Labs · ${label} access`
  const text = `${subject}

You’re building the future of padel.
${tagline}

Your ${label} access is ready. ${overview}

Sign in to Padel Labs with ${email}
${loginUrl}
${instructions}

Getting started
${next}

${notice}`

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light">
<title>${subject}</title>
<style>
@media only screen and (max-width: 600px) {
  .outer { padding: 0 !important }
  .hero { padding: 26px 22px 84px !important }
  .title { font-size: 30px !important; letter-spacing: -1px !important }
  .body { padding: 26px 22px !important }
  .intro { font-size: 24px !important }
}
</style>
</head>
<body style="margin:0;background:#eff1ed;color:#19201c;font-family:Arial,Helvetica,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">Your ${label} access is ready. Sign in with Google or an email link.</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" bgcolor="#eff1ed">
<tr><td class="outer" align="center" style="padding:32px 12px">
<table role="presentation" width="600" cellspacing="0" cellpadding="0" bgcolor="#ffffff" style="width:100%;max-width:600px;table-layout:fixed;text-align:left">
<tr><td class="hero" bgcolor="#111b17" style="background-color:#111b17;background-image:url('${brand}/login-grid.png');background-position:center 66%;background-size:cover;background-repeat:no-repeat;padding:32px 40px 108px;color:#f6f8f5">
  <img src="${brand}/padellabs-white.png" width="158" height="42" alt="Padel Labs" style="display:block;border:0;color:#ffffff;font-size:22px">
  <h1 class="title" style="margin:32px 0 12px;font-size:42px;font-weight:500;line-height:1.08;letter-spacing:-1.5px">You’re building<br>the future of padel.</h1>
  <p style="margin:0;font-size:16px;line-height:1.5;color:#c3cbc5">${tagline}</p>
</td></tr>
<tr><td class="body" style="padding:32px 40px 28px">
  <h2 class="intro" style="margin:0 0 14px;font-size:28px;line-height:1.2;letter-spacing:-0.8px">Welcome to Padel Labs</h2>
  <p style="margin:0 0 20px;font-size:16px;line-height:1.55;color:#414c45">Your <strong style="color:#19201c">${label}</strong> access is ready. ${overview}</p>
  <p style="margin:0 0 18px;font-size:15px;line-height:1.5;color:#414c45">Sign in with <strong style="color:#19201c;word-break:break-all;overflow-wrap:anywhere">${escapeHtml(email)}</strong></p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr>
    <td align="center" bgcolor="#c9f43b" style="border-radius:4px">
      <a href="${loginUrl}" style="display:block;padding:14px 12px;border-radius:4px;background-color:#c9f43b;color:#182011;font-size:16px;line-height:20px;font-weight:bold;text-decoration:none">Sign in to Padel Labs</a>
    </td>
  </tr></table>
  <p style="margin:12px 0 26px;font-size:14px;line-height:1.55;color:#535c56">${instructions}</p>
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0"><tr><td style="border-top:1px solid #dfe4df;padding-top:22px">
    <h3 style="margin:0 0 8px;font-size:17px">Getting started</h3>
    <p style="margin:0;font-size:15px;line-height:1.55;color:#414c45">${next}</p>
  </td></tr></table>
</td></tr>
<tr><td class="body" bgcolor="#fafaf8" style="padding:20px 40px;font-size:13px;line-height:1.55;color:#59635c">${notice}</td></tr>
</table>
</td></tr>
</table>
</body></html>`
  return { subject, html, text }
}

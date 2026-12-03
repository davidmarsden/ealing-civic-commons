import {
  cleanEmail,
  cleanFollows,
  confirmationKey,
  followCount,
  followSummary,
  htmlEscape,
  mailConfigured,
  newSubscriptionId,
  newToken,
  publicOrigin,
  sendMail,
  store,
  subscriptionKey,
  tokenHash,
  unsubscribeKey
} from '../lib/email-alerts.mjs';

const json = (body, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }
});

export default async request => {
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const requestUrl = new URL(request.url);
  const origin = request.headers.get('origin');
  if (origin && origin !== requestUrl.origin) return json({ error: 'Cross-site subscription requests are not accepted.' }, 403);

  if (!mailConfigured()) {
    return json({ error: 'Email alerts are not configured on this deployment yet.' }, 503);
  }

  let body;
  try { body = await request.json(); } catch { return json({ error: 'Invalid request body.' }, 400); }
  if (body?.website) return json({ ok: true, message: 'Check your inbox to confirm your alerts.' });

  const email = cleanEmail(body?.email);
  if (!email) return json({ error: 'Enter a valid email address.' }, 400);

  let follows;
  try { follows = cleanFollows(body?.follows); }
  catch (error) { return json({ error: error.message }, 400); }
  const briefing = body?.briefing === true;
  if (!followCount(follows) && !briefing) return json({ error: 'Follow at least one story, source, place or topic first.' }, 400);

  const id = newSubscriptionId();
  const confirmationToken = newToken();
  const unsubscribeToken = newToken();
  const confirmationHash = tokenHash(confirmationToken);
  const unsubscribeHash = tokenHash(unsubscribeToken);
  const now = new Date().toISOString();
  const siteOrigin = publicOrigin(request.url);

  const subscription = {
    version: 1,
    id,
    email,
    status: 'pending',
    follows,
    briefing,
    lastBriefingEdition: null,
    createdAt: now,
    confirmedAt: null,
    lastCheckedAt: null,
    lastSentAt: null,
    seenGuids: [],
    unsubscribeToken,
    unsubscribeTokenHash: unsubscribeHash
  };

  const blobs = store();
  await Promise.all([
    blobs.setJSON(subscriptionKey(id), subscription),
    blobs.setJSON(confirmationKey(confirmationHash), { subscriptionId: id, createdAt: now }),
    blobs.setJSON(unsubscribeKey(unsubscribeHash), { subscriptionId: id, createdAt: now })
  ]);

  const confirmUrl = `${siteOrigin}/.netlify/functions/email-confirm?token=${encodeURIComponent(confirmationToken)}`;
  const summary = [briefing ? 'The Briefing: a weekly email of what’s happening in Ealing’s seven towns' : '', followSummary(follows)].filter(Boolean).join('\n');
  const safeSummary = htmlEscape(summary).replace(/\n/g, '<br>');
  const subject = briefing && !followCount(follows) ? 'Confirm your subscription to The Briefing' : 'Confirm your Civic Commons email alerts';

  try {
    await sendMail({
      to: email,
      subject,
      text: `${subject}:\n\n${confirmUrl}\n\nYou asked for:\n${summary}\n\nNo account is being created. No open or click tracking.`,
      html: `<h1>${htmlEscape(subject)}</h1><p>Click the link below to confirm.</p><p><a href="${htmlEscape(confirmUrl)}">Confirm</a></p><p><strong>You asked for:</strong><br>${safeSummary}</p><p>No account is being created. No open or click tracking.</p>`
    });
  } catch (error) {
    console.error('Confirmation email failed', error);
    return json({ error: 'We could not send the confirmation email. Please try again later.' }, 502);
  }

  return json({ ok: true, message: briefing ? 'Nearly done: check your inbox and confirm.' : 'Check your inbox to confirm your alerts.' });
};

export const config = {
  rateLimit: {
    action: 'rate_limit',
    aggregateBy: 'ip',
    windowSize: 60,
    windowLimit: 5
  }
};

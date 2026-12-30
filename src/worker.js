// Serves the homepage and handles the contact form. Every other page is a static file in public/.
const TO = 'info@sysreaperlabs.com';
const FROM = { email: 'website@forms.sysreaperlabs.com', name: 'SysReaper Labs website' };
const MAX_BODY = 16 * 1024;

export const TOPICS = [
  'General question', 'Cyber insurance', 'Client security questionnaire', 'Fractional vCISO',
  'Attack surface review', 'CMMC, NIST or CIS', 'Vendor risk', 'New or updated website',
  'Website and email checkup', 'Policies and incident plans',
];

const oneLine = (v) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, ' ').trim();
const multiLine = (v) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, ' ').trim();

export function validate(form) {
  const data = {
    name: oneLine(form.get('name')),
    email: oneLine(form.get('email')),
    company: oneLine(form.get('company')),
    topic: oneLine(form.get('topic')),
    message: multiLine(form.get('message')),
  };
  if (!data.name || data.name.length > 100) return { error: 'Please enter your name.' };
  if (data.email.length > 254 || !/^[^\s@<>(),;:"\\[\]]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/i.test(data.email)) {
    return { error: 'Please enter a valid email address so we can reply.' };
  }
  if (data.company.length > 100) return { error: 'Please shorten the company name.' };
  if (!TOPICS.includes(data.topic)) return { error: 'Please choose a topic from the list.' };
  if (!data.message) return { error: 'Please tell us what’s going on.' };
  if (data.message.length > 4000) return { error: 'Please keep the message under 4,000 characters.' };
  return { data };
}

// Browsers using JavaScript get JSON. Without it, the form still works through redirects.
function reply(request, status, body) {
  const headers = { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
  if ((request.headers.get('Accept') || '').includes('application/json')) {
    return Response.json(body, { status, headers });
  }
  const page = body.ok ? '/message-sent.html' : '/message-failed.html';
  return new Response(null, { status: 303, headers: { ...headers, Location: page } });
}

async function readLimited(request) {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > MAX_BODY) { await reader.cancel(); return null; }
    chunks.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.byteLength; }
  return out;
}

async function contact(request, env) {
  const fail = (status, error) => reply(request, status, { ok: false, error });
  if (request.method !== 'POST') {
    return new Response('Method not allowed', { status: 405, headers: { Allow: 'POST', 'Cache-Control': 'no-store' } });
  }
  // Only accept submissions made from this site's own pages.
  if (request.headers.get('Origin') !== new URL(request.url).origin) {
    return fail(403, 'Please send the message from our contact page.');
  }
  if (!(request.headers.get('Content-Type') || '').startsWith('application/x-www-form-urlencoded')) {
    return fail(415, 'We couldn’t read that message.');
  }
  const { success } = await env.CONTACT_LIMIT.limit({ key: request.headers.get('CF-Connecting-IP') || 'unknown' });
  if (!success) return fail(429, 'Too many messages in a short time. Please wait a minute and try again.');

  const raw = await readLimited(request);
  if (!raw) return fail(413, 'That message is too long.');
  const form = new URLSearchParams(new TextDecoder().decode(raw));

  // Hidden field that people never see. Bots fill it in, so quietly drop those.
  if (form.get('website')) return reply(request, 200, { ok: true });

  const { data, error } = validate(form);
  if (error) return fail(400, error);

  try {
    await env.EMAIL.send({
      to: TO,
      from: FROM,
      replyTo: data.email,
      subject: `Website inquiry: ${data.topic}`,
      text: [
        `Name: ${data.name}`, `Email: ${data.email}`, `Company: ${data.company || '(not given)'}`,
        `Topic: ${data.topic}`, '', data.message, '',
        '--', 'Sent from the contact form on sysreaperlabs.com. The sender’s details are not verified.',
      ].join('\n'),
    });
  } catch (e) {
    // Log the reason only, never the visitor's details.
    console.error('contact email failed', e?.code || e?.name || 'unknown');
    return fail(502, 'We couldn’t send your message.');
  }
  return reply(request, 200, { ok: true });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/contact') return contact(request, env);
    if (url.pathname === '/') url.pathname = '/index.html';
    return env.ASSETS.fetch(new Request(url, request));
  },
};

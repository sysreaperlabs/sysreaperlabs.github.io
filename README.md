# sysreaperlabs.com

Static site served by a Cloudflare Worker, which also handles the contact form.

- `public/` – the pages, styles, images and security headers (`_headers`)
- `src/worker.js` – homepage and contact form handler
- `test/` – run with `npm test`
- `media/` – original images and videos, not published

`npm run dev` runs it locally. `npm run deploy` publishes it.
The domain is attached to the Worker in the Cloudflare dashboard, not in `wrangler.jsonc`.

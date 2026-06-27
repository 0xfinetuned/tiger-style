# Marginal — smoke-test landing page

Landing page for **Marginal**, a (not-yet-launched) profit-first Amazon ads + pricing autopilot. The purpose of this site is **demand validation**: visitors browse the site, pick a pricing tier, and enter their email as if signing up — then are told the product hasn't launched yet and they're on the early-access list. Every signup (email + which pricing tier they clicked) is stored server-side.

## What's in this repo

| File | Purpose |
|---|---|
| `index.html` | The entire landing page (single file, self-contained). The waitlist modal POSTs to `/api/waitlist`. |
| `server.js` | Zero-dependency Node server (Node 18+, **no `npm install` needed**). Serves `index.html`, stores signups, exports CSV. |
| `deploy/marginal.service` | systemd unit. |
| `deploy/nginx-marginal.conf` | nginx reverse-proxy config. |
| `waitlist.jsonl` | Created at runtime next to `server.js` — one JSON object per signup. **Never commit this file.** |

## Endpoints

- `GET /` — landing page
- `POST /api/waitlist` — body `{email, plan, ua}`; appends `{email, plan, ts, ua, ip}` to `waitlist.jsonl`
- `GET /api/waitlist.csv?token=<ADMIN_TOKEN>` — CSV export of all signups (403 without the correct token; disabled if `ADMIN_TOKEN` is unset)

## Deploying (instructions for an agent)

Target: a Linux server with nginx and Node 18+ installed, deploying to `/opt/marginal`, run as a systemd service on port 3000 behind nginx.

1. **Copy the repo to the server:**
   ```bash
   scp -r . user@SERVER:/opt/marginal
   # or on the server: git clone <this repo> /opt/marginal
   ```

2. **Verify Node ≥ 18 on the server:** `node --version`. There are no npm dependencies; do not run `npm install`.

3. **Install the systemd service:**
   ```bash
   sudo cp /opt/marginal/deploy/marginal.service /etc/systemd/system/
   ```
   Edit `/etc/systemd/system/marginal.service` and replace `ADMIN_TOKEN=CHANGE_ME_TO_A_LONG_RANDOM_STRING` with a long random string (e.g. output of `openssl rand -hex 24`). Keep this token — it's the password for the CSV export. If the server has no `www-data` user, change `User=` to an existing non-root user. Then:
   ```bash
   sudo chown -R www-data /opt/marginal   # match the User= in the unit; the app must be able to write waitlist.jsonl there
   sudo systemctl daemon-reload
   sudo systemctl enable --now marginal
   ```

4. **Verify the app is up:**
   ```bash
   curl -s -X POST localhost:3000/api/waitlist -H 'Content-Type: application/json' \
     -d '{"email":"deploy-test@example.com","plan":"deploy-test"}'      # expect {"ok":true}
   curl -s "localhost:3000/api/waitlist.csv?token=<ADMIN_TOKEN>"        # expect CSV with the test row
   curl -s -o /dev/null -w '%{http_code}\n' localhost:3000/             # expect 200
   ```

5. **Install the nginx config:**
   ```bash
   sudo cp /opt/marginal/deploy/nginx-marginal.conf /etc/nginx/sites-available/marginal
   ```
   Edit it and set `server_name` to the real domain. Then:
   ```bash
   sudo ln -sf /etc/nginx/sites-available/marginal /etc/nginx/sites-enabled/marginal
   sudo nginx -t && sudo systemctl reload nginx
   ```
   (On distros without `sites-available`, drop the file in `/etc/nginx/conf.d/marginal.conf` instead.)

6. **Enable HTTPS** (required before sharing the link — people are typing emails in):
   ```bash
   sudo certbot --nginx -d <domain>
   ```

7. **Final check from outside:** load `https://<domain>/`, click a pricing button, submit a test email, confirm it appears in `https://<domain>/api/waitlist.csv?token=<ADMIN_TOKEN>`, then report the URL and token location back to the operator. Optionally remove the test rows by editing `/opt/marginal/waitlist.jsonl` (one JSON object per line).

### Notes & gotchas

- The signup data file is plain JSONL at `/opt/marginal/waitlist.jsonl`. Back it up; deleting it loses the waitlist. It contains emails+IPs — never commit it or expose it via nginx static serving.
- Logs: `journalctl -u marginal -f` (each signup is logged).
- Changing `index.html` or `server.js` requires `sudo systemctl restart marginal` only for `server.js`; `index.html` is read per-request, so a plain file update is enough.
- The page also tracks `pricing_cta_click` / `waitlist_signup` events if a Plausible or gtag snippet is added to `index.html` — optional.

## Local development

```bash
PORT=3000 ADMIN_TOKEN=test node server.js
# open http://localhost:3000
```

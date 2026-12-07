# CSE-PORTAL — Deployment guide

## Deployment target

The target architecture is Vercel → Render → MongoDB Atlas. The root and frontend Vercel configurations forward /api requests to Render and provide an SPA fallback. Select the configuration that matches the project's root directory. Confirm the configured Render URL before rollout. Configure the exact Vercel HTTPS origin in APP_ORIGIN and PUBLIC_PORTAL_URL on Render. COOKIE_SECURE must remain enabled. HTTPS enforces Admin/HOD MFA.

For persistent filesystem-backed media, mount a paid Render disk and set PORTAL_STORAGE_DIR to its absolute mount path. Verify persistence after a restart in an isolated environment. Use isolated test credentials and a test recipient to verify transactional email delivery and MFA. Hosting connectivity, live mailbox delivery, production backup restoration and persistent storage remain production acceptance checks. [Vercel rewrite documentation](https://vercel.com/docs/routing/rewrites) · [Render disk documentation](https://render.com/docs/disks)

For local mobile preview, use start-cse-portal.bat --lan followed by the Windows Private network adapter IPv4 address. Only the opted-in Vite listener binds to that address. FastAPI and MongoDB remain on localhost. Physical device and firewall verification is pending.

The repo now supports a **single-origin demo deployment** using **Render (Docker) + MongoDB Atlas**. The Dockerfile builds the React / TypeScript / Tailwind CSS app, and FastAPI serves the generated `frontend/dist` files alongside `/api/v1/*`. This avoids cross-origin login-cookie problems and preserves React Router deep links such as `/projects/42`.

**Important:** This is a public demo deployment plan, not approval to use real student/faculty information. The repository contains `backend/seed_sample_data.py` with illustrative faculty biographies, department facts and placement statistics. Do **not** run that seed script against a production database. Review and replace any pre-existing fictional public content before presenting the site as an official department website.

## 1. MongoDB Atlas

1. Create an Atlas project and a database deployment.
2. Create a **dedicated database user** with only the privileges the portal needs on the `cse_portal` database.
3. Obtain the **SRV connection URI** (`mongodb+srv://...`) and store it securely. URL-encode special characters in credentials.
4. In **Network Access**, allow the outbound IP addresses for your Render service. Follow the Render/Atlas guidance; do not leave `0.0.0.0/0` enabled for real student data.
5. Never put the URI in GitHub files, frontend variables or committed logs.

## 2. Render demo service

1. In Render, choose **New → Blueprint**, connect the GitHub repo `krushnakaale/CSE-PORTAL` on `main`, and select the root `render.yaml`.
2. Choose the configured Docker web service.
3. During the initial setup, enter the Atlas `MONGODB_URI` secret (Render prompts for fields with `sync: false`).
4. Keep `COOKIE_SECURE=true`. Render generates `API_KEYS_MASTER_KEY` automatically. **Back up this key securely** outside the repository: changing or losing it makes existing encrypted integration credentials unreadable.
5. Deploy. Render supplies `RENDER_EXTERNAL_URL`; the backend authorizes that HTTPS origin automatically.
6. Visit `https://<your-service>.onrender.com` and check `/api/v1/health` (should report MongoDB connected). Check `/academics`, `/projects`, `/login` and a browser refresh on these paths.

For a custom domain, set the exact HTTPS origin in Render's **APP_ORIGIN** environment variable (example: `https://department.example.edu`). Use a comma-separated list only if you serve multiple approved domains. Never put a trailing slash in an origin.

## 3. Admin bootstrap

The Docker image does **not** automatically create or expose a default administrator. Use an authorized local admin workstation with Atlas access and a separately configured `backend/.env` (do not commit it):

```powershell
cd backend
python -m pip install -r requirements.txt
python setup_db.py
```

The setup script prompts for the roles' initial passwords; create only the accounts appropriate for the deployment, and use strong unique credentials. Don't use `seed_sample_data.py` for real deployments. For production operations, use a controlled secret-management and onboarding process.

## 4. Storage limitations: blocking for real deployment

**Current upload endpoints write to `storage/public` and other local paths.** Render Free disk storage is ephemeral, so uploaded avatars, PDFs and documents will be lost on restart or redeploy. The database record may survive without the corresponding file.

Before inviting real users:
- Move file uploads to durable object storage with signed/private access as appropriate, **or** use a suitable paid persistent volume and a documented backup process.
- Existing uploaded SVG media must be replaced with an approved raster format before it can be displayed.
- Implement and test MongoDB backups and restore procedures.
- Verify granular access control for student academic data and private documents.
- Configure monitoring, alerting, rate-limiting for multiple instances, security headers, and HTTPS/domain policy.
- Replace sample content and obtain departmental authorization for any real student records.

**Do not treat the free Docker deployment as production-ready.**

## 5. Local verification commands

```powershell
git pull --ff-only origin main
npm --prefix frontend ci
npm --prefix frontend run build
python -m compileall -q backend/app
```

For an end-to-end container test with a local MongoDB service:
```powershell
docker build -t cse-portal .
docker run --rm -p 8000:8000 --env-file backend/.env cse-portal
```

**Note:** the default `mongodb://127.0.0.1:27017` points to the container itself, not your Windows host. Use an appropriate reachable MongoDB URI for a Docker-local test.

## 6. Diagnosing errors

- **503 health / failed Render health check:** verify `MONGODB_URI`, Atlas user credentials, IP allowlist, and DNS.
- **403 Origin rejected on login:** set `APP_ORIGIN` to the exact browser-visible HTTPS origin; check you are accessing the Render host or approved custom domain.
- **404 on direct links:** verify the Docker build completed, `frontend/dist/index.html` exists, and the SPA route fallback is enabled.
- **Files disappear:** expected on a free ephemeral instance; configure durable storage before relying on uploads.
- **Integration decryption fails:** check that the exact original `API_KEYS_MASTER_KEY` is still present.
- **Transactional email unavailable (`"Transactional email is not configured on this server"`):**
  - **Local Development:** Open **Admin → Settings → Email Service & SMTP**, unlock with password reauthentication, select **Gmail SMTP** (use a Google App Password with 2-Step Verification enabled), **Custom SMTP**, or **Resend / SendGrid**, enter sender email (`from_address`), save, then click **Test Connection** and **Send Test Email**. Optionally set `EMAIL_FROM` / `SMTP_*` / `RESEND_API_KEY` in `backend/.env` before running `start-cse-portal.bat`.
  - **Render Production:** Ensure `API_KEYS_MASTER_KEY` is preserved across redeploys so MongoDB-encrypted credentials (`smtp_password_enc` in `system_settings` and keys in `integration_keys`) remain decryptable. Optionally configure fallback `RESEND_API_KEY` / `SENDGRID_API_KEY` and verified sender `EMAIL_FROM` in Render environment settings. Remember Render Free services restrict outbound port 25; prefer Resend/SendGrid HTTPS API or port `587` (`STARTTLS`) / `465` (`SSL`).
- **Build failure:** review Docker build logs for `npm ci`, TypeScript validation, and Python dependency installation.

References: https://render.com/docs/docker ; https://render.com/docs/free ; https://render.com/docs/connect-to-mongodb-atlas ; https://www.mongodb.com/docs/atlas/

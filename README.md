# TanimTrack local development

This project runs locally with Docker Compose: Vite frontend, PHP API, MySQL, and a Gemini-powered plant image-analysis service. The database and uploaded files persist in Docker volumes. Do not use this setup as an unattended production deployment.

> **Publication status:** The Docker setup and application changes in this working copy are not committed or published yet. A fresh clone from GitHub will not contain these instructions or files until the changes are published. The current checkout is `janril15/Tanod-bukid-capstone` on `main`; the `maand3silva/TanodBukid` repository and `infra/local-development` branch mentioned in a separate handover guide are not this project source.

## Requirements

- Windows 10/11 with Docker Desktop using the WSL 2 engine and Ubuntu integration
- Ubuntu under WSL 2, Git, and at least 25 GB of free disk space
- Docker Desktop running before `docker compose` commands

For smoother file watching and fewer Windows file-permission issues, clone and run the project from the Ubuntu filesystem (for example `~/projects/Tanod-bukid-capstone`), not from `/mnt/c`.

## Windows and WSL checks

If WSL is not installed, open an administrator PowerShell window and run `wsl --install -d Ubuntu`, then restart Windows if prompted. Check that Ubuntu uses WSL 2 from PowerShell:

```powershell
wsl --list --verbose
```

In Docker Desktop, enable **Settings > General > Use the WSL 2 based engine** and **Settings > Resources > WSL Integration > Ubuntu**. Start Docker Desktop, then verify the tools from the Ubuntu terminal:

```sh
docker --version
docker compose version
docker ps
```

If `docker ps` reports a socket permission error, first confirm Docker Desktop is running and Ubuntu integration is enabled, then close and reopen the Ubuntu terminal. Do not change socket permissions blindly. On a Linux Docker Engine installation where `/var/run/docker.sock` is owned by the `docker` group, adding a user to that group grants root-equivalent privileges; only do so on a trusted development machine.

## First-time setup

In Ubuntu WSL:

```sh
mkdir -p ~/projects
cd ~/projects
git clone https://github.com/janril15/Tanod-bukid-capstone.git
cd Tanod-bukid-capstone
git status --short --branch
umask 077
python3 - <<'PY'
from pathlib import Path
import secrets

path = Path(".env")
if path.exists():
    raise SystemExit(".env already exists; inspect it instead of overwriting it")
path.write_text(
    f"DB_PASSWORD={secrets.token_hex(24)}\n"
    f"DB_ROOT_PASSWORD={secrets.token_hex(24)}\n"
    "GEMINI_API_KEY=\n"
    "GEMINI_MODEL=gemini-3.5-flash-lite\n"
    "TANODBUKID_DEV_OTP=0\n"
)
path.chmod(0o600)
PY
git check-ignore .env
docker compose config --quiet
docker compose up -d --build
docker compose ps
```

The `.env` file contains unique local database passwords. It is ignored by Git; never copy another person's credentials, share terminal output containing secrets, or force-add `.env`.

Open <http://localhost:5173>. PHP endpoints are proxied through Vite under `/api`; the PHP service is also bound to localhost port 8001 for local development. MySQL and the AI service are internal to the Compose network.

Do not open `index.html` with VS Code Live Server for sign-in or registration: Live Server is static and does not provide the Vite `/api` proxy. Start the Docker Compose stack and use <http://localhost:5173> instead. The Compose project name and MySQL/upload volume names are fixed so commands from this checkout reuse the same containers and persistent data instead of creating a second stack or selecting a new volume.

The PHP image is built from `Dockerfile.backend` (not `docker/php/Dockerfile`); the Vite proxy reaches PHP at `http://backend:8000` over the Compose network. Backend PHP source is copied into the image rather than bind-mounted, so changing API code requires rebuilding the backend; restarting Vite alone does not update it:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
docker compose --env-file $envFile up -d --build --no-deps backend
```

The backend Dockerfile installs `libonig-dev` before compiling `mbstring`.

On a fresh database volume, MySQL runs every SQL file in `database/migrations` in filename order during its first initialization. The initial `users` table and password-reset table are included, along with the climate, farm activity, and report tables. Existing volumes are not migrated again automatically. For an existing database, inspect its schema and migration state, back it up, and apply only migrations that have not already run; do not delete the volume to force initialization. In particular, apply `20261124_update_farm_activities_for_protocol.sql` once to an existing database before using the updated Add Farm Activity form. Existing rows using retired activity types remain stored but are hidden from the activity API and logs; the old cost column remains only to preserve existing values and is no longer used by the form or API.

The three-step profile setup stores the Santa Maria barangay and current gardening practices, common plant/pest problems, and weather risks on the user's `users` record. It does not collect respondent name, age, gender, or plant-monitoring answers. Survey answers are stored as validated JSON in `users.gardening_profile`; existing database columns and saved values are retained for compatibility. After OTP verification, a new account receives a short-lived profile-setup-only session, not a dashboard login. Saving the required barangay completes setup and returns the user to Sign In; they must log in manually to access the dashboard. Existing accounts are marked as already set up by the completion migration and are not forced through onboarding again.

Fresh volumes apply `20261129_add_gardening_profile.sql` automatically. For an existing volume, inspect `SHOW COLUMNS FROM users` first and back up the database. Apply the migration below only if all profile columns are absent; if the schema has only some of them, reconcile it before applying the migration.

```powershell
Get-Content .\database\migrations\20261129_add_gardening_profile.sql -Raw |
  docker compose exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

  The registration flow also uses `users.profile_setup_completed_at` to block dashboard login for incomplete new registrations while preserving existing accounts. Fresh volumes apply `20261129_add_profile_setup_completion.sql` automatically. On an existing volume, inspect the column first and back up the database; apply this migration once to add it and mark current accounts as complete:

  ```powershell
  $envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
  Get-Content .\database\migrations\20261129_add_profile_setup_completion.sql -Raw |
    docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
  ```

Plant Monitoring adds the `plants` table and extends the existing `plant_analysis_history` table with plant ownership, full scanner results, images, and optional measurements in `database/migrations/20261125_create_plant_monitoring.sql`. Before using the feature with an existing database volume, back up the database and apply that migration once:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261125_create_plant_monitoring.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

The migration is also applied automatically when MySQL initializes a fresh volume.

Privacy consent, personal-data request records, and security audit events are added by `database/migrations/20261201_create_privacy_security.sql`. Fresh database volumes apply it during initialization. For an existing volume, back up the database, confirm the migration has not already run, then apply it once:

```powershell
Get-Content .\database\migrations\20261201_create_privacy_security.sql -Raw |
  docker compose exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

Registration now requires an unchecked, explicit acceptance of both current documents. The migration stores their versions and timestamp with the pending OTP and records consent after phone verification. Privacy and Terms pages are draft templates (`v2`): complete the legal-owner and Data Protection Officer/support placeholders, verify third-party provider and retention details, translate and legally review them, and configure production storage protection and HTTPS before relying on them as final notices. Existing accounts are not given fabricated consent; they can review and record the current versions in Profile → Settings → Privacy & Security. Personal-data access requests are recorded for follow-up and do not automatically export data. Account deletion is immediate after password reauthentication; account-owned records are removed and shared report authors are anonymized.

The local Compose database uses persistent Docker volumes, which are not a substitute for encrypted, tested off-host backups. Before production, configure restricted database credentials, encryption for database/files/backups, a documented retention schedule, and a tested restore process; this repository does not yet automate those production controls.

Unassigned manual scans are saved to the signed-in user's scan history with a nullable `plant_id`. On existing database volumes, back up first and apply `database/migrations/20261129_allow_unlinked_plant_scans.sql` after the Plant Monitoring migration:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261129_allow_unlinked_plant_scans.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

The migration only makes `plant_analysis_history.plant_id` nullable when needed; it preserves existing records. Fresh Plant Monitoring schemas already allow unassigned scans.

Plant Growth activities are linked to registered plants by `plant_id` using `database/migrations/20261125_link_farm_activities_to_plants.sql`. Apply this after the Plant Monitoring migration on an existing database volume:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261125_link_farm_activities_to_plants.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

Garden Logs reads yields from saved Harvest activities linked to a plant and calculates plant age from its planting date (falling back to registration date with that source labeled). To show an estimated maturity countdown, growers can optionally record the known days-to-maturity value when registering or editing a plant. On an existing database volume, back up first and apply the additive, repeat-safe migration:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261130_add_plant_maturity_estimate.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

Fresh database volumes apply the migration automatically. Scan leaf counts, canopy size, and plant height remain per-scan manual measurements; image analysis does not infer physical dimensions. In Plant Monitoring, choose **Record measurements** to enter or update measurements for the selected scan. Blank values remain unrecorded.

The adaptive Watering Schedule reuses registered plants, saved scan history, Gemini, and weather data matched to a plant's location. On existing databases, back up first, then apply `database/migrations/20261127_create_watering_schedule.sql`:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261127_create_watering_schedule.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

Fresh database volumes apply the migration automatically. Gemini recommendations require `GEMINI_API_KEY`. Visual scans never count as soil-moisture readings; moisture values are manual and expire for recommendation purposes after 24 hours. Browser notifications require permission and the app to remain open; persistent in-app watering reminders are deduplicated in MySQL.

Smart Farm Care adds cached Gemini fertilizer guidance, grower-approved fertilizer schedule tasks, application history, notification metadata, and Farm Log entries. On an existing database, back up first and apply `database/migrations/20261128_create_smart_farm_care.sql` once:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261128_create_smart_farm_care.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
docker compose --env-file $envFile up -d --build backend reminders ai frontend
```

Fresh database volumes apply the migration automatically. The `reminders` service writes due and overdue care notifications to MySQL once per minute, including while users are logged out or the browser is closed. Missed tasks are stored as overdue in Asia/Manila time, and due and overdue notifications use separate idempotency keys. Browser notifications remain optional and require permission while the app is open. Fertilizer recommendations are tied to the latest saved plant scan and actual care records; growers approve recommendations before they become schedule tasks. Product labels control application rates; the app does not infer a deficiency from leaf color or invent dosage amounts.

On an existing database volume, back up the database and apply the overdue-status migration once after the watering and Smart Farm Care migrations:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261201_add_care_task_overdue_status.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
docker compose --env-file $envFile up -d --build backend reminders frontend
```

Fresh database volumes apply this migration automatically. It preserves existing care tasks and notification history.

The Recommended Plant Care Checklist appears after a successful saved scan and in Plant Monitoring for the latest scan. Select a scan in Scan History to revisit its scan-specific checklist. Both entry points use the same per-user, per-scan MySQL tasks, so completion and reminder dates stay in sync; progress updates as tasks are checked. Tasks combine scan recommendations with condition- and growth-stage-specific, low-risk care steps. Visual findings are not confirmed diagnoses, and scan-only suggestions do not prescribe chemical treatments. On existing databases, back up first and apply `database/migrations/20261130_add_scan_checklists_and_weather_preferences.sql` after the Smart Farm Care migration:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261130_add_scan_checklists_and_weather_preferences.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
docker compose --env-file $envFile up -d --build backend reminders frontend
```

Fresh database volumes apply both migrations automatically in filename order. The `reminders` service checks for daily weather updates at `TANODBUKID_WEATHER_DAILY_TIME` (default `07:00`, Asia/Manila). Daily in-app weather notifications are enabled by default and can be disabled in profile settings. Weather SMS requires a valid mobile number and explicit opt-in in profile settings; it is off by default. SMS dispatches are limited to one per user per local day.

Farm Reports are generated from the signed-in user's existing registered plants, successful scan history, Farm Log API, and watering task records. The Reports API applies the selected date range to scan and watering activity, while the plant-health overview uses each plant's latest saved scan and the scan trend plots the observed share of determined scans classified healthy. The compact Watering and Reports screens use the shared fixed bottom navigation; calendar selections, month controls, date filters, chart details, task completion, and saved-history views remain data-backed. Gemini insights are requested only when matching scan or watering records exist; no report tables or sample statistics are created.

After startup, confirm the frontend, backend, database, and AI services are healthy and `reminders` is running in `docker compose ps`, then use a disposable test account to check registration, login, the dashboard, and one image upload. Do not use real account information for development testing.

## Smoke test and useful pages

1. Open <http://localhost:5173> and confirm the landing page loads.
2. Register a disposable local test account and sign in.
3. Use the app's own navigation for the dashboard and profile setup. Do not use `/dashboard/index.html`; that path is not present in this repository.
4. The standalone, authenticated crop scanner is <http://localhost:5173/dashboard.html>. Upload a sample plant image to request a Gemini analysis.
5. Check the session endpoint and service logs:

   ```sh
   curl -i http://localhost:5173/api/session.php
   docker compose logs --tail=40 frontend
   docker compose logs --tail=40 backend
   docker compose logs --tail=40 ai
   ```

   Before login, a session response with `authenticated: false` is expected. To validate a frontend production build from the container, run `docker compose exec frontend npm run build`.

The Plant/Crop Scan camera requests access only after **Start Live Camera** is selected. Camera access requires HTTPS or localhost and browser permission. Live Gemini analysis uses resized JPEG frames at a default 7-second interval; configure `VITE_LIVE_ANALYSIS_INTERVAL_MS` in the private environment file (minimum 5 seconds) and recreate the frontend service to apply a different interval. Continuous frames update the live view only; **Capture Photo** or **Upload Photo** saves an authenticated scan to MySQL. If a plant is selected, the record is linked to it; otherwise it remains in the account's unassigned scan history.

Gemini scanner results identify visible plants, summarize visible plant-health evidence, and estimate a current growth stage from the submitted image. The scanner does not currently return a visual age range or future growth projection, and it does not send saved plant, care, or weather context to Gemini. Those predictions remain unimplemented; do not treat the current growth-stage estimate as a harvest forecast. Plant-specific context is used by the care and chat features. Manual scans may be linked to a selected plant or saved without a plant association; all saved history is scoped to the signed-in account.

## Daily commands

```sh
docker compose up -d
docker compose ps
docker compose logs --tail=40 backend ai
docker compose down
```

`docker compose down` keeps database, upload, and model-cache data. **Do not add `-v` unless you intentionally want to permanently delete those volumes.**

The frontend and backend Dockerfiles copy the source into their images; Compose does not bind-mount the project source. After editing frontend or PHP source, rebuild and recreate the affected service to see the change:

```sh
docker compose up -d --build frontend backend
```

After changing Dockerfiles, Compose settings, or dependencies, rebuild the full stack with `docker compose up -d --build`. This setup does not automatically hot-reload local source edits from the host.

For this Windows workspace, the local database passwords are kept outside the OneDrive-synced project in `%LOCALAPPDATA%\TanodBukid\.env`. In PowerShell, use:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
docker compose --env-file $envFile up -d
```

Use the same `--env-file $envFile` option for `ps`, `logs`, `exec`, `down`, and rebuild commands from this checkout. A fresh WSL clone can instead use its own Git-ignored `./.env` as shown above.

The AI service uses Google's official `google-genai` Python SDK and reuses the configured `GEMINI_API_KEY` and `GEMINI_MODEL` for Plant/Crop Scan, TanimTrack AI chat, and adaptive watering recommendations. The key is passed only to the private AI container. Image requests are validated before Gemini analysis; authenticated chat requests go through the PHP API and are stored per user. Relevant plant records are included only when a user's question refers to a selected or matching plant. Check service readiness and key configuration with:

```sh
docker compose exec ai python -c "import urllib.request; print(urllib.request.urlopen('http://localhost:8080/health').read().decode())"
```

Set `GEMINI_API_KEY` in your private environment file and optionally choose a supported image-capable model with `GEMINI_MODEL` (default: `gemini-3.5-flash-lite`). For this Windows workspace, open `%LOCALAPPDATA%\TanodBukid\.env` in a text editor and add/update these entries without putting the key in a shell command:

```env
GEMINI_API_KEY=your-private-google-ai-studio-key
GEMINI_MODEL=gemini-3.5-flash-lite
```

In PowerShell, edit the existing private file and rebuild/recreate the AI container:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
notepad $envFile
docker compose --env-file $envFile up -d --build ai
```

The health response's `configured` field is `false` until a key is supplied. Image results report qualitative confidence, not percentages; uncertain and non-plant images require verification or return no diagnosis. Gemini output is visual guidance, not a confirmed agricultural diagnosis.

### TanimTrack AI conversation history

The existing chat widget sends questions to the authenticated `/api/chat.php` endpoint. Conversations and messages are stored in MySQL and scoped to the signed-in user. Users can choose one of their saved plants for relevant context; the backend verifies ownership and sends only bounded, relevant records to the private AI service. Clear a conversation from the widget to delete its saved messages.

On an existing database volume, back up the database and apply this additive migration once before using the chat history:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261127_create_ai_chat_history.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

Fresh database volumes apply the migration automatically during initialization.

## SMS verification and password reset

TextBee can send Philippine SMS messages for new-account phone verification and password resets through the PHP backend. Create and verify a TextBee account, register an Android 7+ phone as its SMS gateway, install/configure the TextBee gateway app, and keep the phone powered, online, and permitted to send SMS. SMS delivery also requires an active SIM. Each recipient counts as one TextBee plan message; check the current account plan and limits, plus any carrier charges, in the TextBee dashboard and with the mobile provider.

For this Windows checkout, the private environment file is `%LOCALAPPDATA%\TanodBukid\.env`. Add the rotated TextBee key there, not in frontend files or `.env.example`:

```env
TEXTBEE_BASE_URL=https://api.textbee.dev/api/v1
TEXTBEE_API_KEY=your-private-rotated-textbee-api-key
TEXTBEE_ENABLED=true
TEXTBEE_OTP_EXPIRY_MINUTES=5
TEXTBEE_OTP_LENGTH=6
TEXTBEE_OTP_RESEND_COOLDOWN=60
TEXTBEE_OTP_MAX_ATTEMPTS=5
TEXTBEE_DEVICE_ID=your-textbee-device-id
TEXTBEE_SIM_SLOT_INDEX=0
```

TextBee is the OTP SMS provider. Set its API key, registered device ID, and SIM slot in the private file; the device ID and SIM slot are required, and OTP requests fail closed if they are missing or invalid. Enable TextBee only after configuring the gateway. The key is passed only to backend containers; it is not exposed to Vite or frontend JavaScript. Never commit or share provider keys. SMS sends are triggered only by a user submitting registration or password-reset forms; startup, migrations, builds, and offline checks do not send SMS. Recreate the backend and reminders worker after editing the private file:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
docker compose --env-file $envFile up -d --build backend reminders
```

TextBee requests use the backend-only `x-api-key` header and the API base URL `https://api.textbee.dev/api/v1`. The dashboard at `https://app.textbee.dev/dashboard` is for account setup, not the API base URL. Set `TEXTBEE_DEVICE_ID` and `TEXTBEE_SIM_SLOT_INDEX` in the private environment file to direct sends to the intended Android gateway and SIM. TextBee does not use a custom sender ID in this integration; messages are sent through the configured Android gateway SIM. HTTP 200 means accepted, not delivered. The backend records `accepted`, `dispatched`, `sent`, `delivered`, `failed`, or `unknown` only as reported by TextBee; the reminders worker checks batches and logs safe provider error codes without phone numbers, OTPs, or API keys. For `MODEM_ERROR`, TextBee reports that the phone modem failed during sending; check gateway signal and SIM, then restart the phone. OTPs are six digits, expire after five minutes, are stored as hashes, allow five incorrect attempts, and have a 60-second resend cooldown by default. A newly issued OTP invalidates the previous one. Password reset consumes the OTP on verification, then uses a short-lived, single-use server-side authorization before changing the password.

On an existing database volume, back up the database and apply the additive SMS-result migration once:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261130_add_otp_sms_delivery_metadata.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
Get-Content .\database\migrations\20261130_add_otp_sms_status_checked_at.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

Fresh database volumes apply the migrations automatically. The OTP tables record provider status, TextBee batch ID when returned, HTTP status, status-check time, and a non-secret error code. They never store OTP plaintext. Reset requests use a generic response regardless of whether a mobile number is registered.

On an existing database volume, back up the database and apply the immediate-account-deletion migration once. It closes old pending deletion requests, makes shared reports retainable with anonymized authors, and advances both policy documents to version v2:

```powershell
$envFile = Join-Path $env:LOCALAPPDATA 'TanodBukid\.env'
Get-Content .\database\migrations\20261202_immediate_account_deletion.sql -Raw |
  docker compose --env-file $envFile exec -T database sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" tanodbukid_db'
```

If a previous version of the tracked environment sample contained real credentials, rotate those credentials before using them. Only placeholder values belong in `.env.example`.

## Temporary phone demo

Use test accounts and data only. A Cloudflare Quick Tunnel is publicly reachable by anyone with its URL; it is not a production deployment.

1. Confirm `docker compose exec backend printenv TANODBUKID_DEV_OTP` prints `0`.
2. In a new PowerShell or Ubuntu terminal, start the temporary tunnel using Docker Desktop:

   ```powershell
   docker run --rm cloudflare/cloudflared:latest tunnel --no-autoupdate --url http://host.docker.internal:5173 --protocol http2
   ```

   Keep this terminal open. Cloudflare prints a temporary HTTPS `trycloudflare.com` URL; open that exact URL on the phone. If you already have `cloudflared` installed in WSL, you can instead run:

   ```sh
   cloudflared tunnel --url http://localhost:5173 --protocol http2
   ```

3. Open the generated HTTPS `trycloudflare.com` URL on the phone. HTTPS is needed for browser camera access.
4. Stop the tunnel with Ctrl+C as soon as the supervised demo ends. The laptop, Docker Desktop, and tunnel must remain running during the demo.

Do not expose the app if the backend reports development OTP as enabled. Quick Tunnel URLs change on restart and do not provide access control.

## Common problems

- **The page does not open:** make sure Docker Desktop is running, then check `docker compose ps` and `docker compose logs --tail=50 frontend`.
- **MySQL does not become healthy:** inspect `docker compose logs --tail=80 database`. Initialization SQL runs only the first time a fresh named volume is created; existing volumes are not reset by changing migration files.
- **Login or session errors:** check `docker compose logs --tail=50 backend` and inspect `/api/session.php` in the browser network panel. Requests should use root-relative `/api/...` URLs, not a path nested under `/dashboard/`.
- **The AI scanner is slow or unavailable:** inspect `docker compose logs --tail=50 ai`. The first model download and CPU inference can take longer than usual.

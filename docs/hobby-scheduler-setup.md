# Minute-level scheduler setup for Vercel Hobby

Vercel Hobby cron jobs are not suitable for guaranteed minute-level execution. Use an external scheduler for the two protected GET endpoints:

- `https://YOUR_VERCEL_HOST/api/reminder-worker`
- `https://YOUR_VERCEL_HOST/api/sms-status-worker`

## cron-job.org setup

1. Create an account at cron-job.org.
2. Create a job for `/api/reminder-worker` with a one-minute schedule.
3. Add the HTTP header `Authorization: Bearer YOUR_CRON_SECRET`.
4. Enable HTTPS and failure notifications.
5. Create a second job for `/api/sms-status-worker` with a five-minute schedule and the same header.
6. Confirm both jobs receive HTTP 200 responses after `CRON_SECRET` is configured in Vercel.

Do not put the secret in a URL, repository file, or frontend variable. Keep real SMS preferences disabled until a dedicated test number is explicitly authorized.

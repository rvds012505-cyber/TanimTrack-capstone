import fs from 'node:fs/promises';
const key = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
const image = await fs.readFile('scanner.jpg');
const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
  method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: AbortSignal.timeout(120000),
  body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: 'Return JSON with keys success and plant_name. Identify visible plant cautiously.' }, { inlineData: { mimeType: 'image/jpeg', data: image.toString('base64') } }] }], generationConfig: { temperature: 0.2, maxOutputTokens: 200, responseMimeType: 'application/json' } }),
});
const payload = await response.json().catch(() => ({}));
console.log(JSON.stringify({ ok: response.ok, status: response.status, model, error: payload.error?.message || null, candidates: Array.isArray(payload.candidates) ? payload.candidates.length : 0 }));

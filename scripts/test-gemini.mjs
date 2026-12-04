const key = process.env.GEMINI_API_KEY?.trim();
const model = process.env.GEMINI_MODEL?.trim() || 'gemini-3.5-flash-lite';
if (!key) {
  console.log(JSON.stringify({ ok: false, reason: 'GEMINI_API_KEY is missing' }));
  process.exit(2);
}
const response = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(key)}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    systemInstruction: { parts: [{ text: 'You are a concise plant-care assistant. Answer only plant-care questions.' }] },
    contents: [{ role: 'user', parts: [{ text: 'What is one safe first step for checking whether a potted plant needs water?' }] }],
    generationConfig: { temperature: 0.2, maxOutputTokens: 120 },
  }),
  signal: AbortSignal.timeout(90_000),
});
const payload = await response.json().catch(() => ({}));
const answer = payload.candidates?.[0]?.content?.parts?.map((part) => part.text || '').join('').trim() || '';
console.log(JSON.stringify({
  ok: response.ok && Boolean(answer),
  status: response.status,
  model,
  responseChars: answer.length,
  responsePreview: answer.slice(0, 180),
  error: response.ok ? undefined : payload.error?.message || 'Gemini request failed',
}));
if (!response.ok || !answer) process.exit(1);

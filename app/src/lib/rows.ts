// Counting rows from the browser without leaving the page (dashboard, focus
// mode): the project's own form action, answered in JSON. Resolves to false
// when the server refused, so the caller can take its optimistic change back.
export async function sendRow(projectId: string, delta: number): Promise<boolean> {
	try {
		const body = new FormData();
		body.set('delta', String(delta));
		const res = await fetch(`/projects/${projectId}?/row`, {
			method: 'POST',
			body,
			headers: { 'x-sveltekit-action': 'true', accept: 'application/json' }
		});
		const out = await res.json().catch(() => null);
		return res.ok && out?.type === 'success';
	} catch {
		return false;
	}
}

// Same rule as the server: progress follows the rows once a target is set.
export function progressFrom(row: number, total: number | null, fallback: number): number {
	return total && total > 0 ? Math.max(0, Math.min(100, Math.round((row / total) * 100))) : fallback;
}

// Words that mean "one more row" in a voice command (French and English).
export const PLUS_ONE = /suivant|plus un|rang|incr|\bun\b|\+|next|plus one|row/;

// Records ~3 s from the microphone and transcribes it (local AI). `text` is
// lower-cased; `error` is an i18n key or the server's own message.
export async function listenCommand(seconds = 3): Promise<{ text?: string; error?: string }> {
	let stream: MediaStream;
	try {
		stream = await navigator.mediaDevices.getUserMedia({ audio: true });
	} catch {
		return { error: 'projects.detail.micDenied' };
	}
	const rec = new MediaRecorder(stream);
	const chunks: Blob[] = [];
	rec.ondataavailable = (e) => chunks.push(e.data);
	const stopped = new Promise<void>((done) => (rec.onstop = () => done()));
	rec.start();
	setTimeout(() => rec.stop(), seconds * 1000);
	await stopped;
	stream.getTracks().forEach((tr) => tr.stop());
	const fd = new FormData();
	fd.append('file', new Blob(chunks, { type: 'audio/webm' }), 'cmd.webm');
	try {
		const res = await fetch('/api/ai/transcribe', { method: 'POST', body: fd });
		const data = await res.json();
		if (!res.ok) return { error: data.error ?? 'projects.detail.transcribeUnavailable' };
		return { text: String(data.text ?? '').toLowerCase() };
	} catch {
		return { error: 'projects.detail.networkError' };
	}
}

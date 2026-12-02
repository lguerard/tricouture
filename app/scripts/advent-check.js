// Checks that an advent calendar is ready, without changing anything.
//
//   docker compose exec -T app node scripts/advent-check.js <recipient-email>
//
// Run inside the app container (it needs DATABASE_URL and sees MEDIA_DIR).
// Reports, for this year's calendar of that account: the settings that
// matter on December 1st, then each door (code, hint, pattern and its files
// on disk, yarn), and ends with what must be fixed (✗) or looked at (⚠).
// Nothing is written: run it as often as you like.
import postgres from 'postgres';
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const ADVENT_DAYS = 24;
const MEDIA_DIR = process.env.MEDIA_DIR || join(process.cwd(), 'media');

// --- Kept in step with src/lib/advent.ts -------------------------------------
function normalizeCode(s) {
	return String(s ?? '')
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');
}
function parisToday() {
	const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date());
	const get = (t) => Number(parts.find((p) => p.type === t).value);
	return { year: get('year'), month: get('month'), day: get('day') };
}
// -----------------------------------------------------------------------------

const email = (process.argv[2] ?? '').trim().toLowerCase();
if (!email) {
	console.error('Usage : node scripts/advent-check.js <e-mail de la personne qui reçoit le calendrier>');
	process.exit(2);
}
const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL manquant : lance le script dans le conteneur app (docker compose exec -T app …).');
	process.exit(2);
}
const sql = postgres(url, { max: 1 });
const errors = [];
const warnings = [];
const say = (s = '') => console.log(s);
const onDisk = (rel) => !!rel && existsSync(join(MEDIA_DIR, rel));

try {
	const today = parisToday();
	const recipient = (await sql`SELECT id, display_name, is_admin FROM users WHERE lower(email) = ${email} LIMIT 1`)[0];
	if (!recipient) throw new Error(`Aucun compte avec l'e-mail ${email}.`);
	const year = today.year;
	const cal = (await sql`SELECT * FROM advent_calendars WHERE recipient_id = ${recipient.id} AND year = ${year} LIMIT 1`)[0];
	if (!cal) throw new Error(`Pas de calendrier ${year} pour ${recipient.display_name}.`);
	const owner = (await sql`SELECT display_name FROM users WHERE id = ${cal.owner_id}`)[0];

	say(`Calendrier ${cal.year} « ${cal.title} » — pour ${recipient.display_name}, préparé par ${owner?.display_name ?? '?'}.`);
	say(`Fichiers lus dans ${MEDIA_DIR}.`);
	say('');

	// --- Settings ---
	if (cal.reveal_early) errors.push('« Montrer le calendrier avant le 1er décembre » est coché : elle le voit déjà. Décoche-le dans l’atelier.');
	else say('✓ Caché jusqu’au 1er décembre, minuit (heure de Paris).');
	const first = new Date(Date.UTC(cal.year, 11, 1));
	const weekend = first.getUTCDay() === 0 || first.getUTCDay() === 6;
	const days = await sql`SELECT * FROM advent_days WHERE calendar_id = ${cal.id} ORDER BY day`;
	const day1 = days.find((d) => d.day === 1);
	const firstTime = day1?.notify_time || (weekend ? cal.notify_time_weekend : cal.notify_time_week);
	if (cal.notify === 'off') warnings.push('Notifications coupées : rien ne la prévient le 1er.');
	else say(`✓ Notification ${cal.notify === 'daily' ? 'chaque jour' : 'le 1er seulement'}, le 1er à ${firstTime} (heure de Paris).`);

	const live = (await sql`SELECT count(*)::int AS n FROM sessions WHERE user_id = ${recipient.id} AND expires_at > now()`)[0].n;
	if (!live) warnings.push(`${recipient.display_name} n’est connectée nulle part (session expirée) : sans connexion, l’appli ne programme pas la notification.`);
	else say(`✓ ${recipient.display_name} est connectée (${live} appareil(s) ou navigateur(s)).`);
	if (recipient.is_admin) say('  (Elle est administratrice : le lien ✨ reste caché pour elle jusqu’au 1er.)');
	say('');

	// --- Doors ---
	if (days.length !== ADVENT_DAYS) errors.push(`${days.length} portes au lieu de ${ADVENT_DAYS}.`);
	const codes = new Map();
	const noPlace = [];
	let skeins = 0;
	for (const d of days) {
		const line = [];
		const problems = [];
		const key = normalizeCode(d.code);
		if (!key) problems.push('pas de code');
		else {
			if (codes.has(key)) problems.push(`même code que la porte ${codes.get(key)}`);
			codes.set(key, d.day);
			line.push(`code ${d.code}`);
		}
		if (!d.hint && !d.hint_photo_path) problems.push('pas d’indice');
		if (d.hiding_place) line.push(`📍 ${d.hiding_place}`);
		else if (!d.opened_at) noPlace.push(d.day);
		if (d.hint_photo_path && !onDisk(d.hint_photo_path)) problems.push('la photo d’indice manque sur le disque');
		if (d.pattern_id) {
			const p = (await sql`SELECT id, title, owner_id, cover_path FROM patterns WHERE id = ${d.pattern_id}`)[0];
			if (!p) problems.push('le patron choisi a été supprimé');
			else {
				const files = await sql`SELECT filename, stored_path FROM pattern_files WHERE pattern_id = ${p.id}`;
				const missing = files.filter((f) => !onDisk(f.stored_path));
				line.push(`patron « ${p.title} » (${files.length} fichier${files.length > 1 ? 's' : ''})`);
				if (!files.length) problems.push(`« ${p.title} » n’a aucun fichier : elle recevrait un patron vide`);
				if (missing.length) problems.push(`fichier introuvable sur le disque : ${missing.map((f) => f.filename).join(', ')}`);
				if (p.cover_path && !onDisk(p.cover_path)) warnings.push(`porte ${d.day} : la couverture de « ${p.title} » manque sur le disque (le patron passera sans image).`);
			}
		}
		const yarns = Array.isArray(d.yarns) ? d.yarns : [];
		const n = yarns.reduce((s, y) => s + (Number(y.skeins) || 0), 0);
		skeins += n;
		if (yarns.length) line.push(`${n} pelote${n > 1 ? 's' : ''}`);
		if (!d.pattern_id && !yarns.length) problems.push('ni patron ni laine : la porte est vide');
		if (d.opened_at) {
			const opened = new Date(d.opened_at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' });
			line.push(`ouverte le ${opened}`);
		} else if (d.failed_attempts) line.push(`${d.failed_attempts} essai(s) raté(s)`);
		say(`${problems.length ? '✗' : '✓'} ${String(d.day).padStart(2)} · ${d.title ?? '(sans titre)'} — ${line.join(' · ')}`);
		for (const pb of problems) errors.push(`porte ${d.day} : ${pb}.`);
	}
	if (noPlace.length) warnings.push(`cachette pas notée dans l’atelier pour la porte ${noPlace.join(', ')} (facultatif, pour t’en souvenir).`);
	say('');
	say(`Laine : ${skeins} pelote${skeins > 1 ? 's' : ''} au total, ajoutées à son stock porte après porte.`);
	const early = days.filter((d) => d.opened_at && new Date(d.opened_at) < new Date(Date.UTC(cal.year, 10, 30, 23, 0)));
	if (early.length) warnings.push(`porte(s) ${early.map((d) => d.day).join(', ')} déjà ouverte(s) avant le 1er décembre : elles ne se rouvriront pas.`);

	say('');
	if (!errors.length && !warnings.length) say('Tout est prêt pour le 1er décembre. 🎄');
	if (errors.length) {
		say('À corriger :');
		for (const e of errors) say(`  ✗ ${e}`);
	}
	if (warnings.length) {
		say('À regarder :');
		for (const w of warnings) say(`  ⚠ ${w}`);
	}
	process.exitCode = errors.length ? 1 : 0;
} catch (e) {
	console.error(e instanceof Error ? e.message : e);
	process.exitCode = 2;
} finally {
	await sql.end();
}

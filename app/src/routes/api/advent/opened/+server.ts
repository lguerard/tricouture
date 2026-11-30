import { json } from '@sveltejs/kit';
import { and, asc, eq, isNotNull } from 'drizzle-orm';
import { db } from '$lib/server/db';
import { adventCalendars, adventDays, users } from '$lib/server/db/schema';
import type { RequestHandler } from './$types';

// The doors already opened in the calendars this account prepares, for the
// lutin's phone: the Android app checks it in the background and tells the
// lutin when a new one opens. Only the lutin's own calendars: nothing here
// for the person who receives one.
export const GET: RequestHandler = async ({ locals }) => {
	const rows = await db
		.select({
			calendarId: adventCalendars.id,
			recipient: users.displayName,
			day: adventDays.day,
			title: adventDays.title,
			openedAt: adventDays.openedAt
		})
		.from(adventDays)
		.innerJoin(adventCalendars, eq(adventCalendars.id, adventDays.calendarId))
		.innerJoin(users, eq(users.id, adventCalendars.recipientId))
		.where(and(eq(adventCalendars.ownerId, locals.user!.id), isNotNull(adventDays.openedAt)))
		.orderBy(asc(adventDays.openedAt));
	return json({ opened: rows.map((r) => ({ ...r, openedAt: r.openedAt!.toISOString() })) });
};

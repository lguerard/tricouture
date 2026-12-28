import type { TextSettings } from '../../embroidery/text';
import type { AdventYarn, CustomTodo, NotifyMode } from '../../advent';
import {
	pgTable,
	pgEnum,
	uuid,
	text,
	varchar,
	integer,
	real,
	boolean,
	timestamp,
	date,
	jsonb,
	vector,
	index,
	uniqueIndex
} from 'drizzle-orm/pg-core';

/* ------------------------------------------------------------------ */
/* Enums                                                              */
/* ------------------------------------------------------------------ */

export const craft = pgEnum('craft', ['couture', 'tricot', 'crochet']);
export const projectStatus = pgEnum('project_status', ['idee', 'monte', 'bloque', 'fini']);
export const toolType = pgEnum('tool_type', [
	'aiguille_droite',
	'aiguille_circulaire',
	'aiguille_double_pointe',
	'crochet',
	'autre'
]);

/* ------------------------------------------------------------------ */
/* Auth                                                               */
/* ------------------------------------------------------------------ */

export const users = pgTable('users', {
	id: uuid('id').primaryKey().defaultRandom(),
	email: varchar('email', { length: 255 }).notNull().unique(),
	displayName: varchar('display_name', { length: 120 }).notNull(),
	passwordHash: text('password_hash').notNull(),
	isAdmin: boolean('is_admin').notNull().default(false),
	// Whether AI (Ollama) suggestions are applied automatically when this user
	// adds a pattern (manual add and batch import both check this) -- default
	// true so existing behavior doesn't change for anyone until they opt out.
	// The explicit "Compléter avec l'IA" button on a pattern's own page is
	// unaffected: that is a one-off action the user asked for, not
	// autocompletion "when adding" a pattern.
	aiAutoFillEnabled: boolean('ai_auto_fill_enabled').notNull().default(true),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

export const sessions = pgTable('sessions', {
	id: text('id').primaryKey(), // opaque token (hashed)
	userId: uuid('user_id')
		.notNull()
		.references(() => users.id, { onDelete: 'cascade' }),
	expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
});

// One-shot password reset links. There is no SMTP on a self-hosted box, so an
// administrator generates the link from /admin/users and passes it on by
// whatever channel they like. Only the token hash is stored, same as sessions:
// a database dump therefore does not hand out working reset links.
export const passwordResetTokens = pgTable(
	'password_reset_tokens',
	{
		id: text('id').primaryKey(), // sha256 of the raw token
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
		usedAt: timestamp('used_at', { withTimezone: true }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ userIdx: index('password_reset_tokens_user_idx').on(t.userId) })
);

/* ------------------------------------------------------------------ */
/* Patterns                                                           */
/* ------------------------------------------------------------------ */

// Explicit, per-object sharing. Everything in this app belongs to the account
// that created it and is invisible to everyone else; a row here is the only
// thing that opens one object to one other account. Two roles, chosen when the
// share is created: 'view' (read-only) and 'edit' (change it, but never delete
// it and never re-share it -- those stay with the owner).
//
// resourceType/resourceId is a loose reference on purpose: a foreign key per
// table would mean one shares table per resource type. The rows are cleaned up
// with the owner (cascade below) and, for the object itself, by the delete
// paths in the routes.
export const shareRole = pgEnum('share_role', ['view', 'edit']);

export const shares = pgTable(
	'shares',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		resourceType: varchar('resource_type', { length: 32 }).notNull(),
		resourceId: uuid('resource_id').notNull(),
		// Who shared it. Kept alongside the resource's own owner_id so a share
		// can be audited (and revoked in bulk) without joining every table.
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		// Who receives access.
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		role: shareRole('role').notNull().default('view'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({
		// One share per (object, recipient): re-sharing updates the role.
		uniq: uniqueIndex('shares_resource_user_idx').on(t.resourceType, t.resourceId, t.userId),
		// The hot path: "everything of this type shared with me".
		recipientIdx: index('shares_user_type_idx').on(t.userId, t.resourceType)
	})
);

export const patterns = pgTable(
	'patterns',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		title: varchar('title', { length: 255 }).notNull(),
		craft: craft('craft').notNull(),
		garmentType: varchar('garment_type', { length: 120 }), // sweater, sock, dress...
		designer: varchar('designer', { length: 160 }),
		source: varchar('source', { length: 255 }), // Ravelry, magazine, URL...
		language: varchar('language', { length: 16 }), // fr, en, ja...
		difficulty: integer('difficulty'), // 1-5
		sizes: text('sizes'), // free-text available sizes
		gaugeStitches: real('gauge_stitches'), // stitches / 10cm
		gaugeRows: real('gauge_rows'), // rows / 10cm
		yardageRequired: integer('yardage_required'), // meters required
		// Yarn weight the pattern calls for (a YARN_WEIGHTS code: dk, aran…);
		// guessed from the gauge when empty. Used to find stash yarn that fits.
		yarnWeight: varchar('yarn_weight', { length: 40 }),
		tags: jsonb('tags').$type<string[]>().notNull().default([]),
		notes: text('notes'),
		isShared: boolean('is_shared').notNull().default(false),
		coverPath: text('cover_path'), // cover image (relative to MEDIA_DIR)
		extractedText: text('extracted_text'), // PDF text for FTS
		embedding: vector('embedding', { dimensions: 768 }), // semantic search (text embedding, see embeddings.ts)
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({
		ownerIdx: index('patterns_owner_idx').on(t.ownerId),
		craftIdx: index('patterns_craft_idx').on(t.craft)
	})
);

// A user's manual color choice for a tag, overriding the automatic
// index-based assignment in $lib/tagColor.ts for that one tag. Keyed by
// (userId, tag) rather than by pattern: tags are freeform strings with no
// tags table of their own, and the same tag can appear on many patterns
// (including ones owned by someone else and shared with this user) -- the
// color is a per-viewer preference, not a property of the tag itself.
export const tagColorOverrides = pgTable(
	'tag_color_overrides',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		userId: uuid('user_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		tag: varchar('tag', { length: 160 }).notNull(),
		bg: varchar('bg', { length: 7 }).notNull(),
		fg: varchar('fg', { length: 7 }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({
		userTagIdx: uniqueIndex('tag_color_overrides_user_tag_idx').on(t.userId, t.tag)
	})
);

export const patternFiles = pgTable(
	'pattern_files',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		patternId: uuid('pattern_id')
			.notNull()
			.references(() => patterns.id, { onDelete: 'cascade' }),
		filename: varchar('filename', { length: 255 }).notNull(),
		storedPath: text('stored_path').notNull(), // relative to MEDIA_DIR
		mimeType: varchar('mime_type', { length: 120 }).notNull(),
		sizeBytes: integer('size_bytes').notNull(),
		isPrimary: boolean('is_primary').notNull().default(false),
		// Order of the files; set when the parts of a piece are merged.
		position: integer('position').notNull().default(0),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({
		patternIdx: index('pattern_files_pattern_idx').on(t.patternId)
	})
);

// Pieces to make for a pattern (Back, Front, Left sleeve...), detected by AI
// from the pattern's extracted text (or entered by hand) — belongs to the
// PATTERN, not a project, since the same pattern can be made more than once.
export const patternPieces = pgTable(
	'pattern_pieces',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		patternId: uuid('pattern_id')
			.notNull()
			.references(() => patterns.id, { onDelete: 'cascade' }),
		name: varchar('name', { length: 160 }).notNull(),
		position: integer('position').notNull().default(0),
		// AI-suggested (or hand-entered) defaults, read from the pattern text --
		// editable here and used to pre-fill a project's own per-piece progress
		// (project_piece_progress.total_rows) the first time it is touched.
		defaultTotalRows: integer('default_total_rows'), // tricot/crochet: rows for this piece
		quantity: integer('quantity'), // couture: how many to cut (e.g. 2 sleeves)
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({
		patternIdx: index('pattern_pieces_pattern_idx').on(t.patternId)
	})
);

/* ------------------------------------------------------------------ */
/* Stash                                                              */
/* ------------------------------------------------------------------ */

export const yarns = pgTable(
	'yarns',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		brand: varchar('brand', { length: 160 }),
		name: varchar('name', { length: 160 }),
		colorway: varchar('colorway', { length: 160 }),
		colorHex: varchar('color_hex', { length: 7 }),
		dyeLot: varchar('dye_lot', { length: 80 }), // dye lot number
		weightCategory: varchar('weight_category', { length: 40 }), // fingering, worsted...
		fiber: varchar('fiber', { length: 160 }), // e.g. 100% merino wool
		motif: varchar('motif', { length: 40 }), // solid, stripes, floral... (see MOTIF_VALUES)
		yardsPerSkein: integer('yards_per_skein'), // meters per skein
		gramsPerSkein: integer('grams_per_skein'),
		skeins: real('skeins').notNull().default(1), // quantity (skeins)
		photoPath: text('photo_path'),
		binId: uuid('bin_id'),
		notes: text('notes'),
		// Text embedding of brand/name/colorway/fiber/weight (embeddings.ts) for
		// semantic search -- not an image/colour embedding.
		embedding: vector('embedding', { dimensions: 768 }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('yarns_owner_idx').on(t.ownerId) })
);

export const fabrics = pgTable(
	'fabrics',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: varchar('name', { length: 160 }),
		fabricType: varchar('fabric_type', { length: 120 }), // jersey, cotton, linen...
		composition: varchar('composition', { length: 160 }),
		colorHex: varchar('color_hex', { length: 7 }),
		motif: varchar('motif', { length: 40 }), // solid, stripes, floral... (see MOTIF_VALUES)
		lengthCm: integer('length_cm'),
		widthCm: integer('width_cm'), // fabric width
		photoPath: text('photo_path'),
		binId: uuid('bin_id'),
		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('fabrics_owner_idx').on(t.ownerId) })
);

export const notions = pgTable(
	'notions',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: varchar('name', { length: 160 }).notNull(), // buttons, zipper, thread...
		category: varchar('category', { length: 80 }),
		quantity: integer('quantity').notNull().default(0),
		photoPath: text('photo_path'),
		binId: uuid('bin_id'),
		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('notions_owner_idx').on(t.ownerId) })
);

export const tools = pgTable(
	'tools',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		type: toolType('type').notNull(),
		sizeMm: real('size_mm'), // needle/hook diameter
		lengthCm: integer('length_cm'), // cable length for circulars
		quantity: integer('quantity').notNull().default(1),
		// project currently using this tool (null = available)
		inUseProjectId: uuid('in_use_project_id'),
		photoPath: text('photo_path'),
		binId: uuid('bin_id'),
		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('tools_owner_idx').on(t.ownerId) })
);

/* ------------------------------------------------------------------ */
/* Measurements & recipients                                          */
/* ------------------------------------------------------------------ */

export const measurementsProfiles = pgTable(
	'measurements_profiles',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: varchar('name', { length: 120 }).notNull(),
		// measurements stored in flexible JSON (bust, waist, arm length...)
		measurements: jsonb('measurements').$type<Record<string, number>>().notNull().default({}),
		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('measurements_owner_idx').on(t.ownerId) })
);

export const recipients = pgTable(
	'recipients',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		name: varchar('name', { length: 120 }).notNull(),
		profileId: uuid('profile_id').references(() => measurementsProfiles.id, {
			onDelete: 'set null'
		}),
		favoriteColors: jsonb('favorite_colors').$type<string[]>().notNull().default([]),
		fiberAllergies: text('fiber_allergies'),
		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('recipients_owner_idx').on(t.ownerId) })
);

/* ------------------------------------------------------------------ */
/* Projects (WIP) + Kanban                                            */
/* ------------------------------------------------------------------ */

export const projects = pgTable(
	'projects',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		title: varchar('title', { length: 255 }).notNull(),
		patternId: uuid('pattern_id').references(() => patterns.id, { onDelete: 'set null' }),
		status: projectStatus('status').notNull().default('idee'),
		boardPosition: integer('board_position').notNull().default(0), // order within Kanban column
		progressPct: integer('progress_pct').notNull().default(0),
		currentRow: integer('current_row').notNull().default(0), // row counter
		totalRows: integer('total_rows'),
		timeSpentMinutes: integer('time_spent_minutes').notNull().default(0),
		costCents: integer('cost_cents').notNull().default(0), // materials cost
		retailPriceCents: integer('retail_price_cents'), // equivalent retail price (savings)
		deadline: date('deadline'),
		recipientId: uuid('recipient_id').references(() => recipients.id, { onDelete: 'set null' }),
		location: varchar('location', { length: 160 }), // where the WIP is stored
		notes: text('notes'),
		// Washing and care advice, printed on the piece's label.
		careInstructions: text('care_instructions'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
		finishedAt: timestamp('finished_at', { withTimezone: true }),
		// The work session under way, if any (start / pause / finish): kept on
		// the server so it can start on the phone and end on the computer.
		// Finishing it writes a pace_logs row (rows since the start, minutes
		// worked without the pauses).
		sessionStartedAt: timestamp('session_started_at', { withTimezone: true }),
		sessionStartRow: integer('session_start_row'),
		sessionPausedAt: timestamp('session_paused_at', { withTimezone: true }),
		sessionPausedMs: integer('session_paused_ms').notNull().default(0)
	},
	(t) => ({
		ownerIdx: index('projects_owner_idx').on(t.ownerId),
		statusIdx: index('projects_status_idx').on(t.status)
	})
);

// Secondary counters of a project ("increase every 6 rows", "cable repeat
// over 8 rows"). `every` makes it cycle 1..N; `linked` moves it with the
// main row counter, so the key rows come round on their own.
export const projectCounters = pgTable(
	'project_counters',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		label: varchar('label', { length: 120 }).notNull(),
		value: integer('value').notNull().default(0),
		every: integer('every'),
		linked: boolean('linked').notNull().default(false),
		position: integer('position').notNull().default(0),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ projectIdx: index('project_counters_project_idx').on(t.projectId) })
);

// Where the pattern is being read in workshop mode: the file, the page and
// how far down it, and the line ruler (a fraction of the reader's height).
export const projectReading = pgTable('project_reading', {
	projectId: uuid('project_id')
		.primaryKey()
		.references(() => projects.id, { onDelete: 'cascade' }),
	fileId: uuid('file_id').references(() => patternFiles.id, { onDelete: 'set null' }),
	page: integer('page').notNull().default(1),
	pageOffset: real('page_offset').notNull().default(0),
	rulerY: real('ruler_y').notNull().default(0.4),
	rulerOn: boolean('ruler_on').notNull().default(true),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

// Couture pieces go through a cut/sew stage; 'completed' below is derived
// from this reaching 'fini' rather than toggled directly.
export const pieceStatus = pgEnum('piece_status', ['a_couper', 'coupe', 'cousu', 'fini']);

// Per-project completion of a pattern's pieces — each project making the same
// pattern tracks its own progress independently. What actually drives
// 'completed' depends on the pattern's craft: couture pieces use `status`
// (cut/sewn/...), tricot & crochet pieces use their own row counter
// (`currentRow`/`totalRows`, mirroring the project-level one) once a target
// is set, and otherwise just the plain checkbox that `completed` always was.
export const projectPieceProgress = pgTable(
	'project_piece_progress',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		pieceId: uuid('piece_id')
			.notNull()
			.references(() => patternPieces.id, { onDelete: 'cascade' }),
		completed: boolean('completed').notNull().default(false),
		status: pieceStatus('status'),
		currentRow: integer('current_row').notNull().default(0),
		totalRows: integer('total_rows'),
		completedAt: timestamp('completed_at', { withTimezone: true })
	},
	(t) => ({
		projectIdx: index('project_piece_progress_project_idx').on(t.projectId),
		uniquePair: uniqueIndex('project_piece_progress_unique').on(t.projectId, t.pieceId)
	})
);

// Materials consumed by a project (yarn — tricot/crochet).
// Each row is added when the person logs yarn used for progress on the
// project; the same amount is deducted from the yarn's stash quantity
// (yarns.skeins) so the stash always reflects what is actually left.
export const projectYarns = pgTable(
	'project_yarns',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		yarnId: uuid('yarn_id').references(() => yarns.id, { onDelete: 'set null' }),
		skeinsUsed: real('skeins_used').notNull().default(0)
	},
	(t) => ({ projectIdx: index('project_yarns_project_idx').on(t.projectId) })
);

// Materials consumed by a project (fabric — couture). Mirrors projectYarns:
// logging usage here deducts the same length from fabrics.lengthCm.
export const projectFabrics = pgTable(
	'project_fabrics',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		fabricId: uuid('fabric_id').references(() => fabrics.id, { onDelete: 'set null' }),
		lengthUsedCm: integer('length_used_cm').notNull().default(0)
	},
	(t) => ({ projectIdx: index('project_fabrics_project_idx').on(t.projectId) })
);

// Progress photos (timeline)
export const projectPhotos = pgTable(
	'project_photos',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		storedPath: text('stored_path').notNull(),
		caption: varchar('caption', { length: 255 }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ projectIdx: index('project_photos_project_idx').on(t.projectId) })
);

// Work sessions -> actual pace (deadline prediction)
export const paceLogs = pgTable(
	'pace_logs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		projectId: uuid('project_id')
			.notNull()
			.references(() => projects.id, { onDelete: 'cascade' }),
		rowsDone: integer('rows_done').notNull(),
		minutes: integer('minutes').notNull(),
		loggedAt: timestamp('logged_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ projectIdx: index('pace_logs_project_idx').on(t.projectId) })
);

/* ------------------------------------------------------------------ */
/* Gallery, goals, badges, inspiration, storage                       */
/* ------------------------------------------------------------------ */

export const finishedObjects = pgTable(
	'finished_objects',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
		title: varchar('title', { length: 255 }).notNull(),
		photoPath: text('photo_path'),
		craft: craft('craft'),
		careInstructions: text('care_instructions'), // care label
		notes: text('notes'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('fo_owner_idx').on(t.ownerId) })
);

export const goals = pgTable(
	'goals',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		title: varchar('title', { length: 200 }).notNull(),
		kind: varchar('kind', { length: 40 }).notNull(), // projects_year, stash_busting, monthly_challenge...
		targetValue: integer('target_value').notNull().default(1),
		currentValue: integer('current_value').notNull().default(0),
		periodStart: date('period_start'),
		periodEnd: date('period_end'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('goals_owner_idx').on(t.ownerId) })
);

export const achievements = pgTable(
	'achievements',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		code: varchar('code', { length: 80 }).notNull(), // badge identifier
		unlockedAt: timestamp('unlocked_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerCode: uniqueIndex('achievements_owner_code').on(t.ownerId, t.code) })
);

export const moodBoards = pgTable(
	'mood_boards',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		title: varchar('title', { length: 200 }).notNull(),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('mood_boards_owner_idx').on(t.ownerId) })
);

export const moodItems = pgTable(
	'mood_items',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		boardId: uuid('board_id')
			.notNull()
			.references(() => moodBoards.id, { onDelete: 'cascade' }),
		imagePath: text('image_path'),
		sourceUrl: text('source_url'),
		palette: jsonb('palette').$type<string[]>().notNull().default([]), // extracted colors
		note: text('note'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ boardIdx: index('mood_items_board_idx').on(t.boardId) })
);

export const storageBins = pgTable(
	'storage_bins',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		label: varchar('label', { length: 160 }).notNull(),
		location: varchar('location', { length: 160 }), // cupboard, shelf...
		qrCode: varchar('qr_code', { length: 80 }).notNull().unique(), // scanned identifier
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('bins_owner_idx').on(t.ownerId) })
);

// Embroidered patches of the Écussons tab: the source picture, a stitch
// preview and the .pes file, plus the settings to reopen them in the editor.
// Imported patches (a .pes made elsewhere) have no source picture -- their
// image is the preview -- and can't be reopened in the editor.
export type EmbroiderySettings = {
	sizeMm: number;
	colors: number;
	removeBackground: boolean;
	shape: 'none' | 'circle' | 'rounded';
	borderThread: number;
	backgroundThread: number;
	density: 'light' | 'normal' | 'dense';
	fabric: string;
	swaps: Record<string, number>;
	// A text patch: what was typed and how, to redraw and edit it.
	text?: TextSettings;
};

export const embroideryDesigns = pgTable(
	'embroidery_designs',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		title: varchar('title', { length: 200 }).notNull(),
		source: varchar('source', { length: 10 }).$type<'editor' | 'import'>().notNull().default('editor'),
		imagePath: text('image_path').notNull(), // source picture (downscaled)
		previewPath: text('preview_path').notNull(), // stitch preview (PNG/WebP)
		pesPath: text('pes_path').notNull(),
		settings: jsonb('settings').$type<EmbroiderySettings>().notNull(),
		threads: jsonb('threads').$type<number[]>().notNull(), // PEC indices, sewing order
		widthMm: real('width_mm').notNull(),
		heightMm: real('height_mm').notNull(),
		stitchCount: integer('stitch_count').notNull(),
		// The project the patch is for (shown on the project page).
		projectId: uuid('project_id').references(() => projects.id, { onDelete: 'set null' }),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({ ownerIdx: index('embroidery_designs_owner_idx').on(t.ownerId, t.updatedAt) })
);

/* ------------------------------------------------------------------ */
/* App settings                                                       */
/* ------------------------------------------------------------------ */

// Instance-wide key/value state the app itself maintains (not user
// preferences). E.g. "embedding_scheme": which embedding model + text
// prefixes produced the stored vectors (see $lib/server/embeddings.ts).
export const appSettings = pgTable('app_settings', {
	key: varchar('key', { length: 80 }).primaryKey(),
	value: text('value').notNull(),
	updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow()
});

/* ------------------------------------------------------------------ */
/* Advent calendar                                                    */
/* ------------------------------------------------------------------ */

// One account (the "lutin") prepares a calendar of 24 doors for another
// account. Rules in $lib/advent.ts; enforcement in $lib/server/advent.ts.
export const adventCalendars = pgTable(
	'advent_calendars',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		ownerId: uuid('owner_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		recipientId: uuid('recipient_id')
			.notNull()
			.references(() => users.id, { onDelete: 'cascade' }),
		year: integer('year').notNull(),
		title: varchar('title', { length: 160 }).notNull(),
		// Shown on the board under the title, e.g. a word to the recipient.
		message: text('message'),
		// Show the calendar to the recipient before December 1st (a teaser).
		revealEarly: boolean('reveal_early').notNull().default(false),
		// Ticked items of the lutin's checklist (ids from ADVENT_TODO).
		todoDone: jsonb('todo_done').$type<string[]>().notNull().default([]),
		// The lutin's own tasks, added to the checklist (see parseTodoText).
		todoCustom: jsonb('todo_custom').$type<CustomTodo[]>().notNull().default([]),
		// Phone notifications to the recipient: 'off' | 'first' | 'daily'.
		notify: varchar('notify', { length: 10 }).$type<NotifyMode>().notNull().default('first'),
		// Time of day of the notifications (Paris), weekdays and weekends.
		notifyTimeWeek: varchar('notify_time_week', { length: 5 }).notNull().default('08:00'),
		notifyTimeWeekend: varchar('notify_time_weekend', { length: 5 }).notNull().default('09:00'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow()
	},
	(t) => ({
		recipientYearIdx: uniqueIndex('advent_calendars_recipient_year_idx').on(t.recipientId, t.year),
		ownerIdx: index('advent_calendars_owner_idx').on(t.ownerId)
	})
);

export const adventDays = pgTable(
	'advent_days',
	{
		id: uuid('id').primaryKey().defaultRandom(),
		calendarId: uuid('calendar_id')
			.notNull()
			.references(() => adventCalendars.id, { onDelete: 'cascade' }),
		day: integer('day').notNull(), // 1..24
		title: varchar('title', { length: 160 }),
		// Part of the "fil rouge" (the big project in several instalments).
		isMain: boolean('is_main').notNull().default(false),
		// Where the yarn is hidden: shown once the door's date has come.
		hint: text('hint'),
		hintPhotoPath: text('hint_photo_path'),
		// The answer to the hint (where the lutin actually hid the yarn), for
		// the lutin's own memory. Never sent to the recipient.
		hidingPlace: text('hiding_place'),
		// Kept readable on purpose: the lutin needs to see it again. Never sent
		// to the recipient (see $lib/server/advent.ts).
		code: varchar('code', { length: 80 }),
		// A pattern of the lutin's library; copied into the recipient's library
		// when the door opens.
		patternId: uuid('pattern_id').references(() => patterns.id, { onDelete: 'set null' }),
		yarns: jsonb('yarns').$type<AdventYarn[]>().notNull().default([]),
		message: text('message'), // a word revealed with the pattern
		// Time of this day's notification ("HH:MM", Paris); empty = the
		// calendar's weekday or weekend time.
		notifyTime: varchar('notify_time', { length: 5 }),
		openedAt: timestamp('opened_at', { withTimezone: true }),
		openedPatternId: uuid('opened_pattern_id').references(() => patterns.id, { onDelete: 'set null' }),
		failedAttempts: integer('failed_attempts').notNull().default(0),
		lastAttemptAt: timestamp('last_attempt_at', { withTimezone: true })
	},
	(t) => ({ calendarDayIdx: uniqueIndex('advent_days_calendar_day_idx').on(t.calendarId, t.day) })
);

/* ------------------------------------------------------------------ */
/* Inferred types                                                     */
/* ------------------------------------------------------------------ */

export type User = typeof users.$inferSelect;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type Pattern = typeof patterns.$inferSelect;
export type PatternFile = typeof patternFiles.$inferSelect;
export type EmbroideryDesign = typeof embroideryDesigns.$inferSelect;
export type Yarn = typeof yarns.$inferSelect;
export type Project = typeof projects.$inferSelect;
export type ProjectYarn = typeof projectYarns.$inferSelect;
export type ProjectCounter = typeof projectCounters.$inferSelect;
export type ProjectFabric = typeof projectFabrics.$inferSelect;
export type ProjectStatus = (typeof projectStatus.enumValues)[number];
export type Craft = (typeof craft.enumValues)[number];
export type PieceStatus = (typeof pieceStatus.enumValues)[number];
export type AdventCalendar = typeof adventCalendars.$inferSelect;
export type AdventDay = typeof adventDays.$inferSelect;

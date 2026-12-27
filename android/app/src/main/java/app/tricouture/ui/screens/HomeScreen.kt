package app.tricouture.ui.screens

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.AutoAwesome
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.Dp
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.unit.sp
import app.tricouture.data.*
import app.tricouture.ui.LocalNav
import app.tricouture.ui.Routes
import app.tricouture.ui.components.*
import com.google.gson.JsonObject
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

/**
 * Accueil : le décor du site avec le projet en cours et ses rangs (Ouvrage),
 * des tuiles (Avent, stock, échéance, assistant), puis les projets et patrons
 * récents.
 */
@Composable
fun HomeScreen() {
    val nav = LocalNav.current
    val page = rememberPage("/")
    val toast = rememberToast()
    val ai by Session.ai.collectAsState()
    val advent by Session.advent.collectAsState()
    Scaffold(snackbarHost = { SnackbarHost(LocalSnackbar.current) }) { padding ->
        // Le décor monte derrière la barre d'état.
        PageBody(page, Modifier.padding(bottom = padding.calculateBottomPadding())) { d ->
            val scroll = rememberScrollState()
            val haut = padding.calculateTopPadding()
            BoxWithConstraints(Modifier.fillMaxSize()) {
            // Sur un petit écran, la barre d'action reste au-dessus de la navigation.
            val decor = (HERO + haut).coerceAtMost(maxHeight + 24.dp).coerceAtLeast(440.dp + haut)
            val bas = with(LocalDensity.current) { (decor - haut).roundToPx() }
            val passe by remember(bas) { derivedStateOf { scroll.value > bas } }
            Column(Modifier.fillMaxSize().verticalScroll(scroll)) {
                Hero(page, d, ai, haut, decor, toast)
                Column(Modifier.padding(horizontal = 16.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Tiles(d, advent, ai)

                val recent = d.objs("recentProjects")
                if (recent.isNotEmpty()) {
                    SectionHeader(tr("dash.recent"), tr("nav.projects") + " →") { nav.navigate(Routes.PROJECTS) }
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(recent) { p ->
                            MiniCard(p.str("title").orEmpty(), p.str("coverPath"), "🧶",
                                "${p.int("progressPct") ?: 0} %" + (p.str("deadline")?.let { " · " + tr("dash.deadline") + " " + formatDate(it) } ?: "")) {
                                nav.navigate("project/${p.str("id")}")
                            }
                        }
                    }
                }

                val patterns = d.objs("recentPatterns")
                if (patterns.isNotEmpty()) {
                    SectionHeader(tr("dash.recentPatterns"), tr("dash.allPatterns") + " →") { nav.navigate(Routes.PATTERNS) }
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        items(patterns) { p ->
                            MiniCard(p.str("title").orEmpty(), p.str("coverPath"), "📄", craftLabel(p.str("craft"))) {
                                nav.navigate("pattern/${p.str("id")}")
                            }
                        }
                    }
                }
                Spacer(Modifier.height(16.dp))
                }
            }
            // Une fois le décor passé, l'heure et la batterie restent lisibles.
            if (passe) Box(Modifier.fillMaxWidth().height(haut).background(MaterialTheme.colorScheme.background.copy(alpha = 0.94f)))
            }
        }
    }
}

@Composable
private fun SectionHeader(title: String, action: String, onAction: () -> Unit) {
    Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(title, Modifier.weight(1f), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Black)
        TextButton(onClick = onAction) { Text(action, fontWeight = FontWeight.Bold) }
    }
}

/** Hauteur du décor, sans la barre d'état. */
private val HERO = 584.dp

/** L'ouvrage bord à bord, le compteur en grand, et l'action du moment en bas. */
@Composable
private fun Hero(page: PageModel, d: JsonObject, ai: Boolean, haut: Dp, hauteur: Dp, toast: (String) -> Unit) {
    val nav = LocalNav.current
    val cs = MaterialTheme.colorScheme
    val locale by Session.locale.collectAsState()
    val context = LocalContext.current
    // Les projets en cours (jusqu'à 5), d'un geste sur le compteur ou d'une pastille.
    // Un serveur pas encore à jour n'envoie que « resume ».
    val wips = d.objs("wips").ifEmpty { listOfNotNull(d.obj("resume")) }
    val prefs = remember { context.getSharedPreferences("home", android.content.Context.MODE_PRIVATE) }
    var selected by rememberSaveable { mutableStateOf(prefs.getString("wip", null)) }
    fun pick(wid: String?) { selected = wid; prefs.edit().putString("wip", wid).apply() }
    val r = wips.firstOrNull { it.str("id") == selected } ?: wips.firstOrNull()
    fun shift(by: Int) {
        if (r == null || wips.size < 2) return
        val i = wips.indexOf(r)
        pick(wips[Math.floorMod(i + by, wips.size)].str("id"))
    }
    val id = r?.str("id")
    val row = r?.int("currentRow") ?: 0
    val total = r?.int("totalRows")?.takeIf { it > 0 }
    val pct = r?.int("progressPct") ?: 0
    // La couture ne se compte pas en rangs : on montre l'avancement.
    val sewing = r?.str("craft") == "couture"
    val done = !sewing && total != null && row >= total
    fun step(delta: Int) {
        // Affichage immédiat, le site confirme ensuite.
        page.patch { data ->
            (data.objs("wips") + listOfNotNull(data.obj("resume"))).filter { it.str("id") == id }.forEach { pr ->
                val n = ((pr.int("currentRow") ?: 0) + delta).coerceAtLeast(0)
                pr.addProperty("currentRow", n)
                val t = pr.int("totalRows")
                if (t != null && t > 0) pr.addProperty("progressPct", (n * 100 / t).coerceIn(0, 100))
            }
        }
        page.submit(path = "/projects/$id", action = "row", fields = listOf("delta" to delta.toString()), onError = toast)
    }
    Box(Modifier.fillMaxWidth().height(hauteur)) {
        Ouvrage(
            r?.str("craft"), row, total, pct, r?.strs("colors")?.ifEmpty { null } ?: d.strs("yarnColors"),
            vide = r == null, fondu = cs.background,
            motif = if (r?.has("colors") == true) r?.str("motif") else d.str("motif"),
            // Le compteur tient sur 200 dp ; l'aiguille est au tiers du décor.
            descente = (haut + 224.dp - hauteur * 0.35f).coerceAtLeast(0.dp),
            modifier = Modifier.fillMaxSize(),
        )
        Column(Modifier.fillMaxSize().padding(start = 16.dp, end = 16.dp, top = haut + 4.dp, bottom = 40.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(tr("dash.hello", "name" to d.obj("user")?.str("displayName").orEmpty()),
                        style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(
                        LocalDate.now().format(DateTimeFormatter.ofPattern("EEEE d MMMM", Locale.forLanguageTag(locale))),
                        style = MaterialTheme.typography.bodyMedium,
                    )
                }
                if (ai) IconButton(onClick = { nav.navigate("assistant?kind=&id=&title=&q=") }) {
                    Icon(Icons.Default.AutoAwesome, tr("nav.assistant"))
                }
                IconButton(onClick = { nav.navigate(Routes.SETTINGS) }) { Icon(Icons.Default.Settings, tr("app.settings")) }
            }
            if (r == null) {
                Text(tr("dash.none"), Modifier.padding(top = 8.dp), style = MaterialTheme.typography.headlineLarge)
                Text(tr("app.home.emptyHint"), Modifier.padding(top = 8.dp).widthIn(max = 420.dp), style = MaterialTheme.typography.bodyLarge)
            } else Column(
                Modifier.fillMaxWidth()
                    .pointerInput(wips.size) {
                        // Un glissement horizontal passe au projet voisin.
                        var dx = 0f
                        detectHorizontalDragGestures(
                            onDragStart = { dx = 0f },
                            onDragEnd = { if (dx < -80) shift(1) else if (dx > 80) shift(-1) },
                        ) { _, amount -> dx += amount }
                    }
                    .clickable { nav.navigate("project/$id") },
            ) {
                Text(r.str("title").orEmpty(), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                if (wips.size > 1) Row(Modifier.padding(top = 6.dp), horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically) {
                    for (w in wips) {
                        val on = w.str("id") == id
                        val teinte = w.strs("colors").firstOrNull()?.let { hex ->
                            runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrNull()
                        } ?: cs.primary
                        Box(
                            Modifier.height(14.dp).width(if (on) 30.dp else 14.dp).clip(CircleShape)
                                .background(if (on) teinte else teinte.copy(alpha = .35f))
                                .border(2.dp, teinte, CircleShape)
                                .clickable { pick(w.str("id")) }
                                .semantics { contentDescription = w.str("title").orEmpty() },
                        )
                    }
                }
                Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                    Text(if (sewing) "$pct%" else "$row", style = MaterialTheme.typography.displayLarge.copy(
                        fontSize = 88.sp, lineHeight = 88.sp, letterSpacing = (-0.02).em), maxLines = 1)
                    Column(Modifier.padding(bottom = 10.dp)) {
                        Text(
                            if (sewing) tr("dash.sewProgress") else if (total != null) tr("dash.rowsOf", "total" to total) else tr("dash.rows"),
                            style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.SemiBold,
                        )
                        if (done) Text(tr("dash.pieceDone"), style = MaterialTheme.typography.bodyLarge)
                        else if (!sewing && total != null) Text(tr("dash.rowsLeft", "n" to total - row, "pct" to pct),
                            style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
            Spacer(Modifier.weight(1f))
            Surface(
                Modifier.align(Alignment.CenterHorizontally).widthIn(max = 420.dp).fillMaxWidth(),
                shape = CircleShape, color = cs.surfaceContainerLow, shadowElevation = 8.dp,
            ) {
                Row(Modifier.padding(8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    val cote = ButtonDefaults.filledTonalButtonColors(containerColor = cs.surfaceContainerHighest, contentColor = cs.onSurface)
                    @Composable
                    fun RowScope.principal(texte: String, onClick: () -> Unit) = Button(
                        onClick, Modifier.weight(1f).height(56.dp), contentPadding = PaddingValues(horizontal = 12.dp),
                    ) { Text(texte, fontSize = 20.sp, fontWeight = FontWeight.Bold, maxLines = 1, overflow = TextOverflow.Ellipsis) }
                    @Composable
                    fun secondaire(texte: String, onClick: () -> Unit) = FilledTonalButton(
                        onClick, Modifier.height(56.dp), colors = cote, contentPadding = PaddingValues(horizontal = 18.dp),
                    ) { Text(texte, fontSize = 16.sp, fontWeight = FontWeight.SemiBold, maxLines = 1) }
                    when {
                        r == null -> {
                            principal(tr("dash.create")) { nav.navigate("projects/new?pattern=") }
                            secondaire(tr("nav.patterns")) { nav.navigate(Routes.PATTERNS) }
                        }
                        sewing -> principal(tr("dash.open")) { nav.navigate("project/$id") }
                        else -> {
                            FilledTonalIconButton(
                                onClick = { step(-1) }, enabled = row > 0, modifier = Modifier.size(56.dp),
                                colors = IconButtonDefaults.filledTonalIconButtonColors(
                                    containerColor = cs.surfaceContainerHighest, contentColor = cs.onSurface),
                            ) { Icon(Icons.Default.Remove, tr("app.focus.removeRow")) }
                            if (done) principal(tr("dash.open")) { nav.navigate("project/$id") }
                            else {
                                principal("+ " + tr("dash.oneRow")) { step(1) }
                                secondaire(tr("app.focus.open")) { nav.navigate("project/$id/focus") }
                            }
                        }
                    }
                }
            }
        }
    }
}

/** Les tuiles : Avent (si le calendrier concerne la personne), stock, échéance, assistant. */
@Composable
private fun Tiles(d: JsonObject, advent: JsonObject?, ai: Boolean) {
    val nav = LocalNav.current
    val cs = MaterialTheme.colorScheme
    val tiles = mutableListOf<@Composable (Modifier) -> Unit>()
    // Comme le menu : rien avant la révélation pour la personne qui le reçoit,
    // sinon la surprise est gâchée. Le lutin voit son compte à rebours.
    val adventShown = advent != null && (advent.bool("recipient") || advent.bool("owner"))
    if (adventShown) tiles += { m ->
        BentoTile(cs.tertiaryContainer, cs.onTertiaryContainer, onClick = { nav.navigate("avent") }, m) {
            Text(tr("nav.advent"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1)
            val door = advent!!.int("waitingDoor")
            val today = LocalDate.now()
            // En novembre : le compte à rebours jusqu'à la première porte.
            val daysToFirst = if (today.monthValue == 11) 31 - today.dayOfMonth else null
            when {
                door != null -> Text(
                    if (door == 1) tr("app.home.adventFirst") else tr("app.home.adventDoor", "n" to door),
                    style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Black, maxLines = 2,
                )
                daysToFirst != null -> Column {
                    Text(tr("app.home.adventIn", "n" to daysToFirst), style = MaterialTheme.typography.headlineMedium,
                        fontWeight = FontWeight.Black)
                    Text(tr("app.home.adventUntil"), style = MaterialTheme.typography.bodyMedium)
                }
                else -> Text(tr("advent.notif.open"), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Black)
            }
        }
    }
    tiles += { m ->
        BentoTile(cs.secondaryContainer, cs.onSecondaryContainer, onClick = { nav.navigate(Routes.STASH) }, m,
            shape = RoundedCornerShape(28.dp, 28.dp, 28.dp, 8.dp)) {
            Text(tr("nav.stash"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
            Column {
                Text("${d.int("yarnCount") ?: 0}", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
                Text(tr("dash.yarns"), style = MaterialTheme.typography.bodyMedium)
            }
        }
    }
    val deadline = d.objs("deadlines").firstOrNull()
    tiles += { m ->
        if (deadline != null) {
            BentoTile(cs.surfaceContainerHigh, cs.onSurface, onClick = { nav.navigate("project/${deadline.str("id")}") }, m,
                shape = RoundedCornerShape(28.dp, 8.dp, 28.dp, 28.dp)) {
                Text(tr("projects.detail.deadline"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1)
                Column {
                    Text(deadline.str("title").orEmpty(), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                    val late = (daysFromToday(deadline.str("deadline")) ?: 1) < 0
                    Text(formatDeadline(deadline.str("deadline")), style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Bold, color = if (late) cs.error else cs.onSurfaceVariant, maxLines = 2)
                }
            }
        } else {
            BentoTile(cs.surfaceContainerHigh, cs.onSurface, onClick = { nav.navigate(Routes.PROJECTS) }, m,
                shape = RoundedCornerShape(28.dp, 8.dp, 28.dp, 28.dp)) {
                Text(tr("nav.projects"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Column {
                    Text("${d.int("wip") ?: 0}", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
                    Text(tr("dash.wip"), style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
    tiles += { m ->
        if (ai) {
            BentoTile(cs.primaryContainer, cs.onPrimaryContainer, onClick = { nav.navigate("assistant?kind=&id=&title=&q=") }, m) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Default.AutoAwesome, null, Modifier.size(16.dp))
                    Text(tr("nav.assistant"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold, maxLines = 1)
                }
                Surface(shape = RoundedCornerShape(16.dp), color = cs.surface, contentColor = cs.onSurface) {
                    Text(tr("app.home.ask"), Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        style = MaterialTheme.typography.bodyMedium, fontWeight = FontWeight.SemiBold, maxLines = 2)
                }
            }
        } else {
            BentoTile(cs.primaryContainer, cs.onPrimaryContainer, onClick = { nav.navigate(Routes.PATTERNS) }, m) {
                Text(tr("nav.patterns"), style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.Bold)
                Column {
                    Text("${d.int("patternCount") ?: 0}", style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Black)
                    Text(tr("dash.patterns"), style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        tiles.chunked(2).forEach { pair ->
            Row(Modifier.height(124.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                pair.forEach { tile -> tile(Modifier.weight(1f)) }
                if (pair.size == 1) Spacer(Modifier.weight(1f))
            }
        }
    }
}

@Composable
private fun MiniCard(title: String, cover: String?, emoji: String, sub: String, onClick: () -> Unit) {
    Column(
        Modifier.width(156.dp).clip(RoundedCornerShape(24.dp)).clickable(onClick = onClick).padding(bottom = 4.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        MediaImage(cover, Modifier.fillMaxWidth().height(132.dp).clip(RoundedCornerShape(22.dp)), width = 400, placeholder = emoji)
        Column(Modifier.padding(horizontal = 4.dp)) {
            Text(title, style = MaterialTheme.typography.titleSmall, fontWeight = FontWeight.ExtraBold, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(sub, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        }
    }
}

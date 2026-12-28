package app.tricouture.ui.screens.projects

import android.view.HapticFeedbackConstants
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.filled.DragHandle
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material.icons.filled.Straighten
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tricouture.data.*
import app.tricouture.ui.LocalNav
import app.tricouture.ui.components.*
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/**
 * Mode atelier : le PDF du patron en plein écran, une règle semi-transparente
 * à faire glisser sur la ligne qu'on tricote, et un mini-compteur flottant.
 * La page, la place dans la page et la règle sont gardées par projet
 * (saveReading du site), comme sur le site.
 */
@Composable
fun ProjectWorkshopScreen(id: String) {
    val nav = LocalNav.current
    val page = rememberPage("/projects/$id/atelier")
    val data by page.data.collectAsState()
    val toast = rememberToast()
    val cs = MaterialTheme.colorScheme
    val view = LocalView.current
    val scope = rememberCoroutineScope()

    val d = data
    val file = d?.obj("file")
    val reading = d?.obj("reading")
    val project = d?.obj("project")
    val canEdit = d?.bool("canEdit") == true

    var rulerY by remember(reading?.toString()) { mutableFloatStateOf(reading?.double("rulerY")?.toFloat() ?: .4f) }
    var rulerOn by remember(reading?.toString()) { mutableStateOf(reading?.let { !it.has("rulerOn") || it.bool("rulerOn") } ?: true) }
    // La reprise n'est donnée qu'une fois par fichier : sinon chaque rechargement ramènerait en arrière.
    val start = remember(file?.str("id")) {
        reading?.let { (it.int("page") ?: 1) to (it.double("pageOffset")?.toFloat() ?: 0f) }
    }
    var place by remember { mutableStateOf(start ?: (1 to 0f)) }
    var saving by remember { mutableStateOf<Job?>(null) }
    fun save() {
        if (!canEdit || file == null) return
        saving?.cancel()
        saving = scope.launch {
            delay(800)
            page.submit(path = "/projects/$id", action = "saveReading", reload = false, fields = listOf(
                "fileId" to file.str("id").orEmpty(), "page" to place.first.toString(),
                "offset" to "%.4f".format(java.util.Locale.ROOT, place.second),
                "rulerY" to "%.4f".format(java.util.Locale.ROOT, rulerY), "rulerOn" to if (rulerOn) "1" else "0",
            ))
        }
    }

    // Le mini-compteur : le rang principal, affiché tout de suite.
    val row = project?.int("currentRow") ?: 0
    val total = project?.int("totalRows")?.takeIf { it > 0 }
    fun step(delta: Int) {
        if (!canEdit || (delta < 0 && row == 0)) return
        view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        page.patch { dd -> dd.obj("project")?.addProperty("currentRow", (row + delta).coerceAtLeast(0)) }
        page.submit(path = "/projects/$id", action = "row", fields = listOf("delta" to delta.toString()), onError = toast)
    }
    val keyCounters = d?.objs("counters").orEmpty().filter { isKeyRow(it.int("value") ?: 0, it.int("every")) }

    Surface(Modifier.fillMaxSize(), color = cs.surface) {
        Column(Modifier.fillMaxSize().systemBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(8.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = { nav.popBackStack() }) { Icon(Icons.AutoMirrored.Filled.ArrowBack, tr("workshop.back")) }
                Text(project?.str("title").orEmpty(), Modifier.weight(1f), style = MaterialTheme.typography.titleMedium,
                    maxLines = 1, overflow = TextOverflow.Ellipsis)
                FilledTonalIconToggleButton(checked = rulerOn, onCheckedChange = { rulerOn = it; save() }) {
                    Icon(Icons.Default.Straighten, tr("workshop.ruler"))
                }
            }
            when {
                d == null -> Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                file == null -> Text(tr("workshop.noPdf"), Modifier.padding(16.dp))
                else -> BoxWithConstraints(Modifier.fillMaxSize()) {
                    val hauteur = constraints.maxHeight.toFloat()
                    PdfPages(
                        file.str("storedPath").orEmpty(), Modifier.fillMaxSize(), start = start,
                        onPosition = { p, f -> place = p to f; save() },
                    )
                    if (rulerOn) {
                        val y = with(LocalDensity.current) { (rulerY * hauteur).toDp() }
                        Row(
                            Modifier.fillMaxWidth().height(40.dp).offset(y = y - 20.dp)
                                .pointerInput(hauteur) {
                                    detectVerticalDragGestures(onDragEnd = { save() }) { change, amount ->
                                        change.consume()
                                        rulerY = (rulerY + amount / hauteur).coerceIn(.03f, .97f)
                                    }
                                },
                        ) {
                            Box(Modifier.weight(1f).fillMaxHeight().background(cs.primary.copy(alpha = .16f)))
                            Box(
                                Modifier.width(40.dp).fillMaxHeight().background(cs.primary, RoundedCornerShape(bottomStart = 10.dp)),
                                contentAlignment = Alignment.Center,
                            ) { Icon(Icons.Default.DragHandle, tr("workshop.ruler"), tint = cs.onPrimary) }
                        }
                    }
                    Surface(
                        Modifier.align(Alignment.BottomEnd).padding(16.dp),
                        shape = RoundedCornerShape(32.dp), color = cs.surfaceContainerHigh, shadowElevation = 8.dp,
                    ) {
                        Row(Modifier.padding(6.dp), verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            if (keyCounters.isNotEmpty()) Text("✦ " + keyCounters.joinToString { it.str("label").orEmpty() },
                                Modifier.padding(horizontal = 6.dp), fontWeight = FontWeight.Bold, maxLines = 1)
                            if (canEdit) FilledTonalIconButton(onClick = { step(-1) }, enabled = row > 0) {
                                Icon(Icons.Default.Remove, tr("dash.removeRow"))
                            }
                            Text(if (total != null) "$row / $total" else "$row",
                                style = MaterialTheme.typography.headlineSmall, modifier = Modifier.padding(horizontal = 4.dp))
                            if (canEdit) Button(onClick = { step(1) }, shape = RoundedCornerShape(24.dp)) {
                                Text("+1", fontSize = 20.sp, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                }
            }
        }
    }
}

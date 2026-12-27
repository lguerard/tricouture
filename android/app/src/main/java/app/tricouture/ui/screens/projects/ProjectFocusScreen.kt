package app.tricouture.ui.screens.projects

import android.app.Activity
import android.view.HapticFeedbackConstants
import android.view.WindowManager
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.filled.ArrowBack
import androidx.compose.material.icons.automirrored.filled.VolumeOff
import androidx.compose.material.icons.automirrored.filled.VolumeUp
import androidx.compose.material.icons.filled.Mic
import androidx.compose.material.icons.filled.Remove
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.max
import androidx.compose.ui.unit.sp
import app.tricouture.data.*
import app.tricouture.ui.LocalNav
import app.tricouture.ui.components.*
import java.util.Locale

/**
 * Mode focus du compteur : l'ouvrage en plein écran (le décor de l'accueil),
 * le rang en très grand en Gloock, et en bas un seul gros bouton « +1 rang ».
 * L'écran reste allumé ; en option, les boutons de volume comptent +1 / −1
 * avec une petite vibration.
 */
@Composable
fun ProjectFocusScreen(id: String) {
    val nav = LocalNav.current
    val page = rememberPage("/projects/$id")
    val data by page.data.collectAsState()
    val toast = rememberToast()
    val cs = MaterialTheme.colorScheme
    val context = LocalContext.current
    val view = LocalView.current

    DisposableEffect(Unit) {
        val window = (context as? Activity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose { window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON) }
    }

    val p = data?.obj("project")
    val readOnly = data?.str("access") == "view"
    fun step(delta: Int) {
        if (readOnly) return
        if (delta < 0 && (p?.int("currentRow") ?: 0) == 0) return
        // Affichage immédiat, le site confirme ensuite.
        page.patch { d ->
            d.obj("project")?.let { pr ->
                val row = ((pr.int("currentRow") ?: 0) + delta).coerceAtLeast(0)
                pr.addProperty("currentRow", row)
                val total = pr.int("totalRows")
                if (total != null && total > 0) pr.addProperty("progressPct", (row * 100 / total).coerceIn(0, 100))
            }
        }
        page.submit(action = "row", fields = listOf("delta" to delta.toString()), onError = toast)
    }

    // Boutons de volume : actifs seulement ici, et seulement si l'option est choisie.
    var volume by remember { mutableStateOf(VolumeKeys.enabled(context)) }
    val stepNow by rememberUpdatedState<(Int) -> Unit>({ d ->
        view.performHapticFeedback(HapticFeedbackConstants.KEYBOARD_TAP)
        step(d)
    })
    DisposableEffect(volume, readOnly) {
        VolumeKeys.handler = if (volume && !readOnly) { d -> stepNow(d) } else null
        onDispose { VolumeKeys.handler = null }
    }

    var heard by remember { mutableStateOf<String?>(null) }
    val speech = rememberSpeech { text ->
        val t0 = text.lowercase(Locale.ROOT)
        heard = if (t0.isBlank()) t("projects.detail.heardNothing") else t("projects.detail.heardQuote", "text" to t0)
        if (Regex("""suivant|plus un|rang|incr|\bun\b|\+|next|plus one|row""").containsMatchIn(t0)) step(1)
    }

    val craft = data?.obj("pattern")?.str("craft")
    val sewing = craft == "couture"
    val colors = if (sewing) data?.objs("usedFabrics").orEmpty().mapNotNull { it.str("colorHex") }
        else data?.objs("usedYarns").orEmpty().mapNotNull { it.str("colorHex") }
    val motif = if (sewing) data?.objs("usedFabrics").orEmpty().firstNotNullOfOrNull { it.str("motif") } else null
    val row = p?.int("currentRow") ?: 0
    val total = p?.int("totalRows")?.takeIf { it > 0 }
    val pct = p?.int("progressPct") ?: 0

    BoxWithConstraints(Modifier.fillMaxSize().background(cs.background)) {
        // L'aiguille un peu sous le milieu de l'écran, sous le compteur.
        val s = max(maxWidth / 1600f, maxHeight / 600f)
        val needle = 224 * s + maxHeight - 600 * s
        Ouvrage(
            craft, row, total, pct, colors.distinct().take(4), vide = p == null, fondu = cs.background,
            descente = (maxHeight * 0.5f - needle).coerceAtLeast(0.dp),
            modifier = Modifier.fillMaxSize(), motif = motif,
        )
        Column(
            Modifier.fillMaxSize().systemBarsPadding().padding(horizontal = 20.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                FilledTonalIconButton(onClick = { nav.popBackStack() }, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.AutoMirrored.Filled.ArrowBack, tr("app.back"))
                }
                Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(p?.str("title").orEmpty(), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
                        maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(tr(if (volume) "app.focus.volumeOn" else "app.focus.screenOn"),
                        style = MaterialTheme.typography.labelMedium, color = cs.onSurfaceVariant)
                }
                if (!readOnly && !sewing) FilledTonalIconToggleButton(
                    checked = volume,
                    onCheckedChange = { volume = it; VolumeKeys.setEnabled(context, it) },
                    modifier = Modifier.size(48.dp),
                ) {
                    Icon(if (volume) Icons.AutoMirrored.Filled.VolumeUp else Icons.AutoMirrored.Filled.VolumeOff,
                        tr(if (volume) "app.focus.volumeOn" else "app.focus.volumeOff"))
                } else Spacer(Modifier.size(48.dp))
            }

            if (p == null) {
                Box(Modifier.weight(1f).fillMaxWidth(), contentAlignment = Alignment.Center) { CircularProgressIndicator() }
                return@Column
            }

            Column(Modifier.fillMaxWidth().padding(top = 8.dp)) {
                Text(if (sewing) "$pct%" else "$row",
                    style = MaterialTheme.typography.displayLarge.copy(fontSize = 132.sp, lineHeight = 124.sp))
                Text(
                    when {
                        sewing -> tr("dash.sewProgress")
                        total != null -> tr("app.focus.ofRows", "total" to total)
                        else -> tr("app.focus.rows")
                    },
                    style = MaterialTheme.typography.titleMedium, color = cs.onSurfaceVariant,
                )
            }
            Spacer(Modifier.weight(1f))
            heard?.let { Text(it, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.align(Alignment.CenterHorizontally)) }

            if (!readOnly && !sewing) Surface(
                shape = RoundedCornerShape(36.dp), color = cs.surface.copy(alpha = .86f), tonalElevation = 2.dp,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Row(Modifier.padding(10.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        OutlinedButton(
                            onClick = { step(-1) }, enabled = row > 0,
                            shape = RoundedCornerShape(24.dp), border = BorderStroke(1.5.dp, cs.outline),
                            contentPadding = PaddingValues(0.dp), modifier = Modifier.width(76.dp).height(60.dp),
                        ) { Icon(Icons.Default.Remove, tr("app.focus.removeRow")) }
                        FilledTonalButton(
                            onClick = speech, shape = RoundedCornerShape(24.dp),
                            contentPadding = PaddingValues(0.dp), modifier = Modifier.width(76.dp).height(60.dp),
                        ) { Icon(Icons.Default.Mic, tr("projects.detail.micStart")) }
                    }
                    Button(
                        onClick = { step(1) }, shape = RoundedCornerShape(30.dp),
                        modifier = Modifier.weight(1f).height(130.dp),
                    ) { Text(tr("projects.detail.addRow"), fontSize = 40.sp, fontWeight = FontWeight.Bold) }
                }
            }
        }
    }
}

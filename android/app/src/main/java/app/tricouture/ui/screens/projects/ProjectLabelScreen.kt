package app.tricouture.ui.screens.projects

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.layer.drawLayer
import androidx.compose.ui.graphics.rememberGraphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import app.tricouture.data.*
import app.tricouture.ui.LocalNav
import app.tricouture.ui.components.*
import kotlinx.coroutines.launch

/** L'étiquette cadeau / entretien d'un ouvrage, à partager en image. */
@Composable
fun ProjectLabelScreen(id: String) {
    val nav = LocalNav.current
    val page = rememberPage("/projects/$id/etiquette")
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val layer = rememberGraphicsLayer()
    Screen(tr("label.title"), onBack = { nav.popBackStack() }) { padding ->
        PageBody(page, Modifier.padding(padding)) { d ->
            val l = d.obj("label") ?: return@PageBody
            val ink = Color(0xFF2C2228)
            val muted = Color(0xFF8A6D55)
            Column(
                Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Column(
                    Modifier.widthIn(max = 420.dp).fillMaxWidth()
                        .drawWithContent { layer.record { this@drawWithContent.drawContent() }; drawLayer(layer) }
                        .background(Color(0xFFFFFAF2), RoundedCornerShape(14.dp))
                        .border(1.dp, Color(0xFFB9A58F), RoundedCornerShape(14.dp))
                        .padding(22.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(tr("label.handmade").uppercase(), color = muted, fontSize = 11.sp, letterSpacing = 2.sp)
                    Text(l.str("title").orEmpty(), color = ink, style = MaterialTheme.typography.headlineMedium)
                    val materials = l.objs("materials")
                    if (materials.isNotEmpty()) {
                        Text(tr("label.composition").uppercase(), color = muted, fontSize = 11.sp, letterSpacing = 1.sp)
                        for (m in materials) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            m.str("colorHex")?.let { Box(Modifier.size(12.dp).clip(CircleShape).background(hexColor(it))) }
                            Text(m.str("name").orEmpty() + (m.str("detail")?.let { " — $it" } ?: ""), color = ink, fontSize = 14.sp)
                        }
                    }
                    Text(tr("label.care").uppercase(), color = muted, fontSize = 11.sp, letterSpacing = 1.sp)
                    Text(l.str("care") ?: tr("label.careDefault"), color = ink, fontSize = 14.sp)
                    HorizontalDivider(color = Color(0xFFE6D8C6))
                    val year = l.str("finishedAt")?.take(4) ?: java.time.Year.now().toString()
                    Text(
                        (l.str("maker")?.let { tr("label.by", "name" to it) } ?: tr("label.handmade")) +
                            (l.str("recipient")?.let { " " + tr("label.for", "name" to it) } ?: "") + " · $year",
                        color = ink, fontSize = 13.sp, fontStyle = FontStyle.Italic,
                    )
                }
                Button(onClick = {
                    scope.launch {
                        shareImage(context, layer.toImageBitmap(), "etiquette", tr0("label.png"))
                    }
                }) { Text("📤 " + tr("label.png")) }
                if (l.str("care") == null) Text(tr("label.careHint"), style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

private fun tr0(key: String) = t(key)

package app.tricouture.ui.screens.stash

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import app.tricouture.data.*
import app.tricouture.ui.LocalNav
import app.tricouture.ui.components.*
import com.google.gson.JsonObject
import java.text.Normalizer

/**
 * Un bac de rangement, ouvert par son QR code (ou la liste des bacs) : ce
 * qu'il contient, et ranger ou sortir des articles du stock.
 */
@Composable
fun BinScreen(code: String) {
    val nav = LocalNav.current
    val page = rememberPage("/bins/$code")
    val toast = rememberToast()
    var query by remember { mutableStateOf("") }
    val data by page.data.collectAsState()
    Screen(data?.obj("bin")?.str("label")?.let { "📦 $it" } ?: tr("bins.title"), onBack = { nav.popBackStack() }) { padding ->
        PageBody(page, Modifier.padding(padding)) { d ->
            val items = d.objs("items")
            val others = d.objs("others")
            val wanted = fold(query.trim())
            val found = if (wanted.isEmpty()) others.take(12)
                else others.filter { fold(itemName(it) + " " + tr("bins.kind.${it.str("kind")}")).contains(wanted) }.take(40)
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                d.obj("bin")?.str("location")?.let { loc -> item { Text(loc, color = MaterialTheme.colorScheme.onSurfaceVariant) } }
                item { Text(tr("bins.contents"), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
                if (items.isEmpty()) item { Text(tr("bins.empty"), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                items(items, key = { "in" + it.str("kind") + it.str("id") }) { i ->
                    ItemRow(i, tr("bins.unstore"), tonal = true) {
                        page.submit(action = "unstore", onError = toast,
                            fields = listOf("kind" to i.str("kind").orEmpty(), "id" to i.str("id").orEmpty()))
                    }
                }
                item {
                    Text(tr("bins.storeHere"), Modifier.padding(top = 12.dp), style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                }
                item {
                    OutlinedTextField(query, { query = it }, placeholder = { Text(tr("bins.search")) }, singleLine = true,
                        modifier = Modifier.fillMaxWidth())
                }
                if (found.isEmpty()) item { Text(tr("bins.nothingFound"), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                items(found, key = { "out" + it.str("kind") + it.str("id") }) { i ->
                    ItemRow(i, tr("bins.store"), tonal = false) {
                        page.submit(action = "store", onError = toast,
                            fields = listOf("kind" to i.str("kind").orEmpty(), "id" to i.str("id").orEmpty())) {
                            if (it.ok) toast(t("bins.stored"))
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun ItemRow(i: JsonObject, action: String, tonal: Boolean, onClick: () -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        i.str("colorHex")?.let { hex ->
            Box(Modifier.size(18.dp).clip(CircleShape).background(hexColor(hex, MaterialTheme.colorScheme.surfaceVariant)))
        }
        Column(Modifier.weight(1f)) {
            Text(itemName(i), maxLines = 2)
            Text(tr("bins.kind.${i.str("kind")}") + if (!tonal && i.str("binId") != null) " · " + tr("bins.inOther") else "",
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (tonal) OutlinedButton(onClick = onClick) { Text(action) } else Button(onClick = onClick) { Text(action) }
    }
}

@Composable
private fun itemName(i: JsonObject): String =
    if (i.str("kind") == "tool") listOfNotNull(i.str("toolType")?.let { tr("tool.$it") }, i.double("sizeMm")?.let { "$it mm" }).joinToString(" · ")
    else i.str("label").orEmpty()

private fun fold(s: String): String =
    Normalizer.normalize(s, Normalizer.Form.NFD).replace(Regex("\\p{M}+"), "").lowercase()

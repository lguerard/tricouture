package app.tricouture.ui.screens.patterns

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.KeyboardArrowDown
import androidx.compose.material.icons.filled.KeyboardArrowUp
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import app.tricouture.data.*
import app.tricouture.ui.LocalNav
import app.tricouture.ui.Routes
import app.tricouture.ui.components.*
import com.google.gson.JsonObject

/** Réunit les étapes d'un même ouvrage en un seul patron : choix, ordre, titre. */
@Composable
fun PatternMergeScreen() {
    val nav = LocalNav.current
    val page = rememberPage("/patterns/merge")
    val busy by page.busy.collectAsState()
    val toast = rememberToast()
    var picked by remember { mutableStateOf<List<String>>(emptyList()) } // dans l'ordre de réalisation
    var title by remember { mutableStateOf("") }
    var q by remember { mutableStateOf("") }
    var confirm by remember { mutableStateOf(false) }

    Screen(tr("merge.title"), onBack = { nav.popBackStack() }) { padding ->
        PageBody(page, Modifier.padding(padding)) { d ->
            val rows = d.objs("rows")
            val groups = d.objs("groups")
            val byId = remember(d) { rows.associateBy { it.str("id").orEmpty() } }
            val chosen = picked.mapNotNull { byId[it] }
            val craft = chosen.firstOrNull()?.str("craft")
            val shown = rows.filter { it.str("title").orEmpty().contains(q.trim(), ignoreCase = true) }

            fun toggle(id: String) {
                picked = if (id in picked) picked - id else picked + id
                if (title.isBlank()) title = byId[id]?.str("title").orEmpty()
            }
            fun move(i: Int, by: Int) {
                picked = picked.toMutableList().apply { add(i + by, removeAt(i)) }
            }

            LazyColumn(
                Modifier.fillMaxSize().imePadding(),
                contentPadding = PaddingValues(16.dp, 8.dp, 16.dp, 32.dp),
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                item { Text(tr("merge.intro"), color = MaterialTheme.colorScheme.onSurfaceVariant) }
                if (groups.isNotEmpty()) {
                    item { Text(tr("merge.suggestions"), style = MaterialTheme.typography.titleMedium) }
                    items(groups) { g ->
                        val ids = g.strs("ids")
                        OutlinedButton(onClick = { picked = ids; title = g.str("title").orEmpty() }) {
                            Text(tr("merge.group", "title" to g.str("title"), "n" to ids.size))
                        }
                    }
                }
                if (chosen.isNotEmpty()) {
                    item { Text(tr("merge.order"), style = MaterialTheme.typography.titleMedium) }
                    itemsIndexed(chosen) { i, r ->
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text("${i + 1}. " + r.str("title").orEmpty(), maxLines = 2, overflow = TextOverflow.Ellipsis)
                                doorOf(r)?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant) }
                            }
                            IconButton(onClick = { move(i, -1) }, enabled = i > 0) { Icon(Icons.Default.KeyboardArrowUp, tr("merge.up")) }
                            IconButton(onClick = { move(i, 1) }, enabled = i < chosen.lastIndex) { Icon(Icons.Default.KeyboardArrowDown, tr("merge.down")) }
                            IconButton(onClick = { toggle(r.str("id").orEmpty()) }) { Icon(Icons.Default.Close, tr("merge.remove")) }
                        }
                    }
                    item {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            OutlinedTextField(title, { title = it.take(255) }, label = { Text(tr("merge.newTitle")) }, modifier = Modifier.fillMaxWidth())
                            Text(tr("merge.summary", "n" to chosen.size, "files" to chosen.sumOf { it.int("files") ?: 0 }),
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            Button(onClick = { confirm = true }, enabled = !busy && chosen.size > 1 && title.isNotBlank(),
                                modifier = Modifier.fillMaxWidth()) { Text(tr("merge.submit")) }
                        }
                    }
                }
                item { Text(tr("merge.pick"), style = MaterialTheme.typography.titleMedium) }
                item { PillSearchField(q, { q = it }, placeholder = tr("merge.search"), modifier = Modifier.fillMaxWidth()) }
                if (rows.isEmpty()) item { EmptyState(tr("patterns.list.empty"), emoji = "📄") }
                items(shown, key = { it.str("id").orEmpty() }) { r ->
                    val id = r.str("id").orEmpty()
                    val on = !r.bool("locked") && (craft == null || r.str("craft") == craft)
                    Row(
                        Modifier.fillMaxWidth().alpha(if (on) 1f else .5f).clickable(enabled = on) { toggle(id) },
                        verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Checkbox(id in picked, onCheckedChange = { toggle(id) }, enabled = on)
                        MediaImage(r.str("coverPath"), Modifier.size(48.dp).clip(RoundedCornerShape(8.dp)), width = 200, placeholder = "📄")
                        Column(Modifier.weight(1f)) {
                            Text(r.str("title").orEmpty(), maxLines = 2, overflow = TextOverflow.Ellipsis)
                            Text(listOfNotNull(craftLabel(r.str("craft")), doorOf(r), if (r.bool("locked")) tr("merge.locked") else null).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
        }
    }
    if (confirm) ConfirmDialog(tr("merge.confirm", "n" to picked.size, "title" to title.trim()), confirm = tr("merge.submit"), onConfirm = {
        page.submit(fields = listOf("ids" to picked.joinToString(","), "title" to title.trim()), onError = toast) { res ->
            if (res is ActionResult.Redirect) {
                nav.popBackStack()
                Routes.fromSitePath(res.location)?.let { nav.navigate(it) }
            }
        }
    }, onDismiss = { confirm = false })
}

@Composable
private fun doorOf(r: JsonObject): String? = r.int("day")?.let { tr("merge.door", "day" to it, "year" to (r.int("year") ?: "")) }

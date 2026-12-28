package app.tricouture.widget

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.Button
import androidx.glance.ButtonDefaults
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.GlanceTheme
import androidx.glance.action.ActionParameters
import androidx.glance.action.actionParametersOf
import androidx.glance.action.actionStartActivity
import androidx.glance.action.clickable
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.action.ActionCallback
import androidx.glance.appwidget.action.actionRunCallback
import androidx.glance.appwidget.cornerRadius
import androidx.glance.appwidget.provideContent
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import app.tricouture.MainActivity
import app.tricouture.data.*
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import kotlinx.coroutines.flow.first

/**
 * Widget d'écran d'accueil : le projet en cours (le premier de l'accueil),
 * son rang, les couleurs de ses laines et un bouton +1. Il lit l'accueil
 * gardé sur le téléphone (Offline) : il marche sans réseau, et le +1 passe
 * par la même file que l'appli.
 */
class TricoutureWidget : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        Offline.init(context)
        I18n.init(context)
        val project = current()
        provideContent { GlanceTheme { Contenu(project) } }
    }
}

class TricoutureWidgetReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = TricoutureWidget()
}

private val PROJET = ActionParameters.Key<String>("project")

/** Le premier projet en cours de l'accueil gardé, rangs en attente compris. */
private fun current(): JsonObject? {
    val d = Offline.cached("/") ?: return null
    Offline.applyPending(d)
    return (d.get("wips") as? JsonArray)?.firstOrNull()?.asJsonObject ?: d.obj("resume")
}

private fun couleurs(p: JsonObject): List<Color> =
    p.strs("colors").mapNotNull { hex -> runCatching { Color(android.graphics.Color.parseColor(hex)) }.getOrNull() }.take(4)

@Composable
private fun Contenu(p: JsonObject?) {
    val ouvrir = actionStartActivity<MainActivity>()
    Column(
        GlanceModifier.fillMaxSize().background(GlanceTheme.colors.widgetBackground).cornerRadius(24.dp)
            .padding(14.dp).clickable(ouvrir),
    ) {
        if (p == null) {
            Text(t("app.widget.empty"), style = TextStyle(color = GlanceTheme.colors.onSurface, fontSize = 15.sp))
            return@Column
        }
        Text(p.str("title").orEmpty(), maxLines = 1,
            style = TextStyle(color = GlanceTheme.colors.onSurface, fontSize = 15.sp, fontWeight = FontWeight.Bold))
        // Les laines du projet, en pastilles.
        val laines = couleurs(p)
        if (laines.isNotEmpty()) Row(GlanceModifier.padding(top = 6.dp)) {
            for (c in laines) {
                Box(GlanceModifier.width(22.dp).height(8.dp).background(c).cornerRadius(4.dp)) {}
                Spacer(GlanceModifier.width(4.dp))
            }
        }
        Spacer(GlanceModifier.defaultWeight())
        val couture = p.str("craft") == "couture"
        val row = p.int("currentRow") ?: 0
        val total = p.int("totalRows")?.takeIf { it > 0 }
        Row(GlanceModifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Column(GlanceModifier.defaultWeight()) {
                Text(if (couture) "${p.int("progressPct") ?: 0}%" else "$row",
                    style = TextStyle(color = GlanceTheme.colors.onSurface, fontSize = 34.sp, fontWeight = FontWeight.Bold))
                Text(if (couture) t("dash.sewProgress") else if (total != null) t("app.focus.ofRows", "total" to total) else t("app.focus.rows"),
                    style = TextStyle(color = GlanceTheme.colors.onSurfaceVariant, fontSize = 12.sp))
            }
            if (!couture && (total == null || row < total)) Button(
                text = "+1",
                onClick = actionRunCallback<PlusUn>(actionParametersOf(PROJET to p.str("id").orEmpty())),
                colors = ButtonDefaults.buttonColors(backgroundColor = GlanceTheme.colors.primary, contentColor = GlanceTheme.colors.onPrimary),
            )
        }
    }
}

/** +1 rang depuis le widget : affiché tout de suite, envoyé (ou mis en file) ensuite. */
class PlusUn : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) {
        val id = parameters[PROJET]?.takeIf { it.isNotBlank() } ?: return
        Session.init(context)
        Offline.init(context)
        Session.ready.first { it }
        if (Session.token.value == null) return
        Offline.countRow(id, 1)
        // Sans réseau, la file ajoute le rang au compte affiché ; avec, l'accueil gardé est à jour.
        Offline.cached("/")?.let { d ->
            if (Offline.pending.value[id] == null) {
                (d.get("wips") as? JsonArray)?.map { it.asJsonObject }.orEmpty().plus(listOfNotNull(d.obj("resume")))
                    .filter { it.str("id") == id }.forEach { it.addProperty("currentRow", (it.int("currentRow") ?: 0) + 1) }
                Offline.save("/", emptyMap(), d)
            }
        }
        TricoutureWidget().update(context, glanceId)
    }
}

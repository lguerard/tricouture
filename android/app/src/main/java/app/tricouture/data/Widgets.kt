package app.tricouture.data

import android.content.Context
import androidx.glance.appwidget.updateAll
import app.tricouture.widget.TricoutureWidget
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/** Redessine le widget d'écran d'accueil quand l'accueil (ou un rang) change. */
object Widgets {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    fun refresh(context: Context) {
        val app = context.applicationContext
        scope.launch { runCatching { TricoutureWidget().updateAll(app) } }
    }
}

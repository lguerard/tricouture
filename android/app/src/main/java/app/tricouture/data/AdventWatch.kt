package app.tricouture.data

import android.content.Context
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.google.gson.JsonElement
import kotlinx.coroutines.flow.first
import java.util.concurrent.TimeUnit

/**
 * Pour le lutin : une notification quand la personne qui reçoit son
 * calendrier ouvre une porte. Le site ne peut pas réveiller le téléphone ;
 * l'appli demande donc au serveur, en arrière-plan toutes les 15 minutes
 * (le minimum d'Android) et à chaque ouverture, quelles portes sont
 * ouvertes (/api/advent/opened), et signale les nouvelles.
 */
object AdventWatch {
    private const val PERIODIC = "advent-watch"
    private const val NOW = "advent-watch-now"
    private const val PREFS = "advent_watch"
    private const val SEEN = "seen"
    private const val ID_BASE = 890_000

    /** Le lutin a un calendrier : vérifier maintenant, puis régulièrement. */
    fun start(context: Context) {
        val wm = WorkManager.getInstance(context)
        val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        wm.enqueueUniquePeriodicWork(
            PERIODIC, ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<AdventWatchWorker>(15, TimeUnit.MINUTES).setConstraints(net).build(),
        )
        wm.enqueueUniqueWork(NOW, ExistingWorkPolicy.REPLACE, OneTimeWorkRequestBuilder<AdventWatchWorker>().setConstraints(net).build())
    }

    fun stop(context: Context) {
        WorkManager.getInstance(context).cancelUniqueWork(PERIODIC)
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().clear().apply()
    }

    /**
     * Notifie les portes pas encore vues. La toute première fois, celles
     * déjà ouvertes sont seulement notées : pas de rafale de notifications
     * en installant la mise à jour en plein mois de décembre.
     */
    fun handle(context: Context, response: JsonElement) {
        val prefs = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)
        val first = !prefs.contains(SEEN)
        val seen = prefs.getStringSet(SEEN, emptySet())!!.toMutableSet()
        val opened = response.takeIf { it.isJsonObject }?.asJsonObject?.arr("opened") ?: return
        for (e in opened) {
            val o = e.takeIf { it.isJsonObject }?.asJsonObject ?: continue
            val day = o.int("day") ?: continue
            val key = "${o.str("calendarId")}:$day"
            if (!seen.add(key) || first) continue
            Reminders.show(
                context, ID_BASE + day,
                t("app.adventOpened", "name" to (o.str("recipient") ?: ""), "n" to day),
                t("app.adventOpenedBody", "title" to (o.str("title") ?: t("advent.doorLabel", "n" to day))),
                "/avent/atelier",
            )
        }
        prefs.edit().putStringSet(SEEN, seen).apply()
    }
}

class AdventWatchWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        Session.init(applicationContext)
        I18n.init(applicationContext)
        Session.ready.first { it }
        if (Session.token.value == null) return Result.success()
        val res = try {
            Session.kit.api("GET", "/api/advent/opened")
        } catch (e: UnauthorizedException) {
            return Result.success()
        } catch (e: Exception) {
            return Result.retry()
        }
        AdventWatch.handle(applicationContext, res)
        return Result.success()
    }
}

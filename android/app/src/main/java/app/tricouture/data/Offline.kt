package app.tricouture.data

import android.content.Context
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.google.gson.JsonArray
import com.google.gson.JsonObject
import com.google.gson.JsonParser
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import java.io.File
import java.security.MessageDigest
import java.util.concurrent.TimeUnit

/**
 * Hors ligne, pour le compteur de rangs :
 * - les dernières pages lues (accueil, projets) sont gardées sur le téléphone
 *   et réaffichées quand le serveur est injoignable ;
 * - les rangs comptés sans réseau attendent dans une file, conservée même si
 *   l'appli est fermée, et partent tout seuls au retour du réseau
 *   (WorkManager). Ce sont des écarts (+1, −1) : l'ordre n'importe pas ;
 * - en attendant, ils s'ajoutent aux compteurs affichés.
 */
object Offline {
    private lateinit var app: Context
    private const val PREFS = "offline"
    private const val QUEUE = "rows"
    private const val WORK = "rows-sync"

    private val _pending = MutableStateFlow<Map<String, Int>>(emptyMap())
    /** Rangs pas encore envoyés, par projet. */
    val pending: StateFlow<Map<String, Int>> = _pending.asStateFlow()

    fun init(context: Context) {
        if (::app.isInitialized) return
        app = context.applicationContext
        _pending.value = readQueue()
    }

    // --- Pages gardées ------------------------------------------------------

    private fun cacheable(path: String) = path == "/" || path.startsWith("/projects/")

    private fun file(path: String, query: Map<String, String?>): File {
        val key = path + "?" + query.entries.filter { it.value != null }.sortedBy { it.key }.joinToString("&") { "${it.key}=${it.value}" }
        val name = MessageDigest.getInstance("SHA-1").digest(key.toByteArray()).joinToString("") { "%02x".format(it) }
        return File(File(app.cacheDir, "pages").apply { mkdirs() }, "$name.json")
    }

    fun save(path: String, query: Map<String, String?>, data: JsonObject) {
        if (!::app.isInitialized || !cacheable(path)) return
        runCatching { file(path, query).writeText(data.toString()) }
        if (path == "/") Widgets.refresh(app)
    }

    fun cached(path: String, query: Map<String, String?> = emptyMap()): JsonObject? {
        if (!::app.isInitialized || !cacheable(path)) return null
        return runCatching { JsonParser.parseString(file(path, query).readText()).asJsonObject }.getOrNull()
    }

    // --- File des rangs -------------------------------------------------------

    private fun readQueue(): Map<String, Int> = runCatching {
        val raw = app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(QUEUE, null) ?: return emptyMap()
        JsonParser.parseString(raw).asJsonObject.entrySet().associate { it.key to it.value.asInt }.filterValues { it != 0 }
    }.getOrDefault(emptyMap())

    private fun writeQueue(q: Map<String, Int>) {
        val o = JsonObject().apply { q.filterValues { it != 0 }.forEach { (k, v) -> addProperty(k, v) } }
        app.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(QUEUE, o.toString()).apply()
        _pending.value = q.filterValues { it != 0 }
    }

    @Synchronized
    fun enqueue(projectId: String, delta: Int) {
        val q = readQueue().toMutableMap()
        q[projectId] = (q[projectId] ?: 0) + delta
        writeQueue(q)
        schedule()
    }

    /** Fait partir la file dès que le réseau le permet. */
    fun schedule() {
        if (!::app.isInitialized || readQueue().isEmpty()) return
        val net = Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()
        WorkManager.getInstance(app).enqueueUniqueWork(
            WORK, ExistingWorkPolicy.KEEP,
            OneTimeWorkRequestBuilder<RowSyncWorker>().setConstraints(net)
                .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS).build(),
        )
    }

    /**
     * Le serveur n'a pas pu répondre (pas de réseau, redémarrage, passerelle
     * en erreur) : à réessayer, contrairement à un vrai refus.
     */
    fun unreachable(e: KitException) = e.status == 0 || e.status == 408 || e.status == 429 || e.status >= 500

    /**
     * Envoie la file ; faux s'il faut réessayer. Un rang n'en sort que si le
     * serveur l'a compté ou refusé (projet supprimé, plus partagé…).
     */
    suspend fun flush(): Boolean {
        while (true) {
            val (id, delta) = readQueue().entries.firstOrNull() ?: break
            try {
                Session.kit.action("/projects/$id", "row", listOf("delta" to delta.toString()))
            } catch (e: UnauthorizedException) {
                return true // la file reste : elle partira après la reconnexion
            } catch (e: KitException) {
                if (unreachable(e)) return false
            }
            remove(id, delta)
        }
        Session.changed()
        return true
    }

    @Synchronized
    private fun remove(projectId: String, delta: Int) {
        val q = readQueue().toMutableMap()
        q[projectId] = (q[projectId] ?: 0) - delta
        writeQueue(q)
    }

    /** Déconnexion : les pages gardées ne doivent pas s'afficher pour le compte suivant. */
    fun forgetPages() {
        if (!::app.isInitialized) return
        runCatching { File(app.cacheDir, "pages").deleteRecursively() }
        Widgets.refresh(app)
    }

    /**
     * Ajoute les rangs en attente aux projets d'une page (« project », « resume »,
     * « wips », « recentProjects ») : l'écran montre le compte réel du téléphone.
     */
    fun applyPending(d: JsonObject) {
        val q = _pending.value
        if (q.isEmpty()) return
        fun fix(o: JsonObject?) {
            val p = o ?: return
            val delta = q[p.str("id")] ?: return
            val row = maxOf(0, (p.int("currentRow") ?: 0) + delta)
            p.addProperty("currentRow", row)
            val total = p.int("totalRows")
            if (total != null && total > 0) p.addProperty("progressPct", (row * 100 / total).coerceIn(0, 100))
        }
        fix(d.obj("project")); fix(d.obj("resume"))
        for (key in listOf("wips", "recentProjects")) (d.get(key) as? JsonArray)?.forEach { fix(it as? JsonObject) }
    }

    /** Ce qu'est devenu un rang compté. */
    enum class Counted { SENT, QUEUED, REFUSED }

    /**
     * Compte un rang : envoyé tout de suite si possible, sinon mis en file.
     * [onError] ne reçoit que les vrais refus du serveur, pas l'absence de réseau.
     */
    suspend fun countRow(projectId: String, delta: Int, onError: (String) -> Unit = {}): Counted {
        try {
            val res = Session.kit.action("/projects/$projectId", "row", listOf("delta" to delta.toString()))
            if (res is ActionResult.Failure) {
                onError(res.error ?: "Erreur")
                return Counted.REFUSED
            }
            schedule() // une file restée en attente peut partir aussi
            return Counted.SENT
        } catch (e: KitException) {
            if (e is UnauthorizedException || unreachable(e)) {
                enqueue(projectId, delta)
                return Counted.QUEUED
            }
            onError(e.message ?: "Erreur")
            return Counted.REFUSED
        }
    }

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main.immediate)

    /** Comme [countRow], hors de tout écran : le quitter aussitôt ne perd pas le rang. */
    fun count(projectId: String, delta: Int, onError: (String) -> Unit) {
        scope.launch { countRow(projectId, delta, onError) }
    }
}

/** Envoie les rangs comptés hors ligne, au retour du réseau. */
class RowSyncWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result {
        Session.init(applicationContext)
        Offline.init(applicationContext)
        Session.ready.first { it }
        if (Session.token.value == null) return Result.success()
        return if (Offline.flush()) Result.success() else Result.retry()
    }
}

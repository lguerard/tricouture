package app.tricouture.data

/*
 * Compteurs secondaires et sessions de travail : les mêmes règles que le site
 * (app/src/lib/counters.ts).
 */

/** Avec un cycle [every], le compteur va 1, 2, … N puis revient à 1 ; 0 = pas commencé. */
fun stepCounter(value: Int, delta: Int, every: Int?): Int {
    if (every == null || every < 1) return maxOf(0, value + delta)
    if (value <= 0 && delta < 0) return 0
    val from = if (value <= 0) -1 else value - 1
    return Math.floorMod(from + delta, every) + 1
}

/** Le rang clé d'un cycle (le 6e de « tous les 6 rangs ») : celui où agir. */
fun isKeyRow(value: Int, every: Int?): Boolean = every != null && every > 0 && value == every

/** Le chronomètre : h:mm:ss ou m:ss. */
fun formatElapsed(ms: Long): String {
    val s = maxOf(0L, ms / 1000)
    val h = s / 3600
    val m = (s % 3600) / 60
    val sec = "%02d".format(s % 60)
    return if (h > 0) "$h:${"%02d".format(m)}:$sec" else "$m:$sec"
}

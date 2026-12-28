package app.tricouture.data

import android.content.Context

/**
 * Les boutons de volume comme compteur (mode focus) : l'écran qui veut les
 * recevoir pose son [handler] et l'enlève en partant ; MainActivity le lui
 * transmet à la place du réglage du volume.
 */
object VolumeKeys {
    @Volatile var handler: ((Int) -> Unit)? = null

    private const val PREFS = "focus"
    private const val KEY = "volume_keys"

    fun enabled(context: Context): Boolean = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getBoolean(KEY, false)

    fun setEnabled(context: Context, on: Boolean) {
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putBoolean(KEY, on).apply()
    }
}

package app.tricouture.ui.screens.more

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.BitmapShader
import android.graphics.Canvas
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.PorterDuff
import android.graphics.PorterDuffXfermode
import android.graphics.Shader
import android.graphics.Typeface
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.core.content.res.ResourcesCompat
import app.tricouture.R
import app.tricouture.data.*
import app.tricouture.ui.components.*
import com.google.gson.JsonObject
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate

/** Une case de la carte de l'année : semaine (colonne), jour (0 = lundi), intensité de 0 à 4. */
class DayCell(val week: Int, val weekday: Int, val level: Int)

/** Les jours de l'année en cases : les mêmes règles que le site (app/src/lib/yearStats.ts). */
fun yearCells(year: Int, activity: JsonObject): List<DayCell> {
    val list = activity.objs("days")
    val days = list.associateBy { it.str("date").orEmpty() }
    val max = (list.maxOfOrNull { it.int("minutes") ?: 0 } ?: 0).coerceAtLeast(1)
    val first = LocalDate.of(year, 1, 1)
    val lead = first.dayOfWeek.value - 1
    return (0 until first.lengthOfYear()).map { i ->
        val d = days[first.plusDays(i.toLong()).toString()]
        val level = if (d == null) 0 else {
            val ratio = maxOf(
                (d.int("minutes") ?: 0).toFloat() / max,
                if ((d.int("finished") ?: 0) > 0) .75f else 0f,
                if ((d.int("rows") ?: 0) > 0) .2f else 0f,
            )
            when { ratio > .75f -> 4; ratio > .5f -> 3; ratio > .25f -> 2; else -> 1 }
        }
        DayCell((i + lead) / 7, (i + lead) % 7, level)
    }
}

private const val W = 1080
private const val H = 1350
private val CARD_FILL = intArrayOf(0xFFE7D8EE.toInt(), 0xFFCDAEDB.toInt(), 0xFFB083C4.toInt(), 0xFF9563AA.toInt(), 0xFF7C4D8B.toInt())

/** La carte bilan 1080 × 1350, comme sur le site : Gloock sur le plâtre. */
private fun drawYearCard(
    context: Context, title: String, name: String, figures: List<Pair<String, String>>, cells: List<DayCell>,
): ImageBitmap {
    val bitmap = Bitmap.createBitmap(W, H, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val gloock = ResourcesCompat.getFont(context, R.font.gloock_400) ?: Typeface.SERIF
    val sans = ResourcesCompat.getFont(context, R.font.instrument_sans_400) ?: Typeface.SANS_SERIF

    val wall = Paint().apply {
        shader = LinearGradient(0f, 0f, W.toFloat(), H.toFloat(), 0xFFEFE4F4.toInt(), 0xFFD6BFE2.toInt(), Shader.TileMode.CLAMP)
    }
    canvas.drawRect(0f, 0f, W.toFloat(), H.toFloat(), wall)
    BitmapFactory.decodeResource(context.resources, R.drawable.img_platre)?.let { plaster ->
        canvas.drawRect(0f, 0f, W.toFloat(), H.toFloat(), Paint().apply {
            shader = BitmapShader(plaster, Shader.TileMode.REPEAT, Shader.TileMode.REPEAT)
            xfermode = PorterDuffXfermode(PorterDuff.Mode.MULTIPLY)
        })
    }

    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    // Écrit une ligne, en la rétrécissant s'il le faut pour qu'elle tienne dans `max`.
    fun write(text: String, x: Float, y: Float, font: Typeface, size: Float, color: Int, max: Float) {
        paint.typeface = font
        paint.color = color
        paint.textSize = size
        val width = paint.measureText(text)
        if (width > max) paint.textSize = size * max / width
        canvas.drawText(text, x, y, paint)
    }
    val ink = 0xFF2C2228.toInt()
    val muted = 0xFF5B4A57.toInt()
    write(title, 90f, 200f, gloock, 74f, ink, 900f)
    write(name, 90f, 262f, sans, 34f, muted, 900f)
    figures.forEachIndexed { i, (n, label) ->
        val x = (i % 2) * 460f
        val y = (i / 2) * 330f
        write(n, 90 + x, 520 + y, gloock, 170f, 0xFF7C4D8B.toInt(), 430f)
        write(label, 96 + x, 590 + y, sans, 34f, ink, 424f)
    }
    for (c in cells) {
        paint.color = CARD_FILL[c.level]
        val x = 90 + c.week * 17.3f
        val y = 1110 + c.weekday * 17.3f
        canvas.drawRoundRect(x, y, x + 14, y + 14, 3f, 3f, paint)
    }
    write("🪡 Tricouture", 90f, 1290f, sans, 28f, muted, 900f)
    return bitmap.asImageBitmap()
}

/** La carte bilan de l'année : un aperçu, et le partage en image. */
@Composable
fun YearCard(data: JsonObject) {
    val stats = data.obj("stats") ?: return
    val activity = data.obj("activity") ?: return
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val toast = rememberToast()
    val year = stats.int("year") ?: java.time.Year.now().value
    val title = tr("year.cardTitle", "year" to year)
    val figures = listOf(
        (stats.str("finishedThisYear") ?: "0") to tr("stats.finishedThisYear"),
        (stats.str("metersThisYear") ?: "0") to tr("stats.metersThisYear"),
        (stats.str("hoursThisYear") ?: "0") to tr("stats.hoursThisYear"),
        (activity.int("streak") ?: 0).toString() to tr("year.streak"),
    )
    val name = data.obj("user")?.str("displayName").orEmpty()
    val image by produceState<ImageBitmap?>(null, data, title) {
        value = withContext(Dispatchers.Default) { drawYearCard(context, title, name, figures, yearCells(year, activity)) }
    }
    OutlinedCard(Modifier.fillMaxWidth()) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(tr("year.card"), style = MaterialTheme.typography.titleMedium)
            val shape = Modifier.widthIn(max = 320.dp).fillMaxWidth().aspectRatio(W / H.toFloat()).clip(RoundedCornerShape(12.dp))
            image?.let { Image(it, contentDescription = title, modifier = shape) } ?: Box(shape)
            Button(enabled = image != null, onClick = {
                val card = image ?: return@Button
                scope.launch {
                    try {
                        shareImage(context, card, "tricouture-$year", title)
                    } catch (e: Exception) {
                        toast(e.message ?: t("toast.error"))
                    }
                }
            }) { Text("📤 " + tr("app.shareImage")) }
        }
    }
}

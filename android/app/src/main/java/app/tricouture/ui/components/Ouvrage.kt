package app.tricouture.ui.components

import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.snap
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.BlendMode
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.ColorFilter
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.ImageShader
import androidx.compose.ui.graphics.ShaderBrush
import androidx.compose.ui.graphics.TileMode
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipPath
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.imageResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import app.tricouture.R
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min

/*
 * L'ouvrage du site (app/src/lib/components/Ouvrage.svelte), dessiné par
 * l'appli dans le même repère de 1600 × 600 : le tricot pend à l'aiguille et
 * gagne un rang à chaque tour compté, ou une couture traverse le tissu.
 */

private const val L = 1600f
private const val H = 600f
private const val MAILLE = 18
private const val RANG = 15
private const val COLONNES = 89
private const val VISIBLES = 27          // rangs qui tiennent sous l'aiguille
private const val MOTIF = 28             // le jacquard se répète

/** Points, étoile nordique, vague : la couleur (0 à 3) de la maille [c] au rang [rang]. */
internal fun couleurMaille(rang: Int, c: Int): Int {
    val r = Math.floorMod(rang, MOTIF)
    if (r == 1 || r == 19) return if (c % 4 == 0) 2 else 0
    if (r in 3..17) {
        val a = abs(c % 16 - 8)
        val b = abs(r - 10)
        val grand = max(a, b)
        val petit = min(a, b)
        if ((grand <= 7 && petit > 0 && petit < grand && grand + petit <= 8) || grand == 0) return 1
        return if ((a == 8 && b < 2) || (a == 7 && b == 0)) 2 else 0
    }
    if (r in 21..26) {
        val z = abs(c % 8 - 4)
        return if (r - 21 == z) 3 else if (r - 22 == z) 1 else 0
    }
    return 0
}

/**
 * Un rang : un tracé par couleur. Au tricot, une maille est un V de deux
 * jambes ; au crochet, une chaînette (une boucle percée, tracé pair-impair)
 * sur un petit pilier. Mêmes formes que le site.
 */
private fun traces(rang: Int, crochet: Boolean): List<Path> {
    val p = List(4) { Path().apply { fillType = PathFillType.EvenOdd } }
    for (c in 0 until COLONNES) {
        val x = (c * MAILLE - 1).toFloat()
        p[couleurMaille(rang, c)].apply {
            if (crochet) {
                addOval(Rect(x, 0f, x + 18, 8f))
                addOval(Rect(x + 5, 2.4f, x + 13, 5.6f))
                moveTo(x + 1.5f, 6.5f); quadraticBezierTo(x + 9, 9.5f, x + 16.5f, 6.5f)
                lineTo(x + 14.5f, 21f); quadraticBezierTo(x + 9, 23.5f, x + 3.5f, 21f); close()
            } else {
                moveTo(x, 0f); relativeQuadraticBezierTo(9f, 4f, 9f, 22f); relativeQuadraticBezierTo(-9f, -5f, -9f, -22f); close()
                moveTo(x + 18, 0f); relativeQuadraticBezierTo(-9f, 4f, -9f, 22f); relativeQuadraticBezierTo(9f, -5f, 9f, -22f); close()
            }
        }
    }
    return p
}

/** Imprimés dessinés sur le tissu (même liste que le site) ; les autres restent unis. */
private val IMPRIMES = setOf("stripes", "dots", "plaid", "chevron", "floral")

private fun DrawScope.imprime(motif: String, p: List<Color>) {
    when (motif) {
        "stripes" -> { var y = 200f; while (y < 640f) { drawRect(p[1], Offset(0f, y), Size(L, 18f)); y += 60f } }
        "dots" -> for (gy in 0..10) for (gx in 0..37) {
            drawCircle(p[1], 6f, Offset(gx * 44f + 11, 200 + gy * 44f + 11))
            drawCircle(p[1], 6f, Offset(gx * 44f + 33, 200 + gy * 44f + 33))
        }
        "plaid" -> {
            var k = 0f
            while (k < L) {
                drawRect(p[1].copy(alpha = .45f), Offset(k + 30, 200f), Size(22f, 440f))
                drawRect(p[2].copy(alpha = .55f), Offset(k + 70, 200f), Size(4f, 440f)); k += 96f
            }
            var y = 192f
            while (y < 640f) {
                drawRect(p[1].copy(alpha = .45f), Offset(0f, y + 30), Size(L, 22f))
                drawRect(p[2].copy(alpha = .55f), Offset(0f, y + 70), Size(L, 4f)); y += 96f
            }
        }
        "chevron" -> for (gy in 0..11) {
            val zig = Path()
            val y = 200 + gy * 40f
            zig.moveTo(-2f, y + 30)
            var x = -2f
            while (x < L) { zig.lineTo(x + 34, y + 6); zig.lineTo(x + 66, y + 30); x += 64f }
            drawPath(zig, p[1], style = Stroke(9f))
        }
        "floral" -> for (gy in 0..5) for (gx in 0..18) {
            val ox = gx * 90f
            val oy = 200 + gy * 90f
            for ((cx, cy, r) in listOf(Triple(22f, 14f, 7f), Triple(14f, 24f, 7f), Triple(30f, 24f, 7f), Triple(22f, 32f, 7f),
                Triple(67f, 59f, 6f), Triple(60f, 68f, 6f), Triple(74f, 68f, 6f), Triple(67f, 76f, 6f))) {
                drawCircle(p[1], r, Offset(ox + cx, oy + cy))
            }
            drawCircle(p[2], 5f, Offset(ox + 22, oy + 23)); drawCircle(p[2], 4f, Offset(ox + 67, oy + 67))
        }
    }
}

private val CROCHET_ACIER = arrayOf(0f to Color(0xFFCFD6DE), .5f to Color(0xFFF4F6F8), 1f to Color(0xFF8C96A1))

/** Le crochet, la pointe prise dans le dernier rang, la laine enroulée autour. */
private fun DrawScope.crochet(laine: Color, vide: Boolean) {
    val acier = Brush.linearGradient(*CROCHET_ACIER, start = Offset(1180f, 0f), end = Offset(1470f, 0f))
    drawLine(Color.Black.copy(alpha = .16f), Offset(1186f, 236f), Offset(1462f, -46f), 16f, StrokeCap.Round)
    drawLine(acier, Offset(1192f, 220f), Offset(1460f, -54f), 13f, StrokeCap.Round)
    drawPath(Path().apply { moveTo(1290f, 133f); lineTo(1330f, 92f); lineTo(1356f, 118f); lineTo(1316f, 159f); close() },
        Brush.verticalGradient(*BOIS, startY = 92f, endY = 159f))
    drawPath(Path().apply { moveTo(1194f, 218f); cubicTo(1188f, 225f, 1178f, 230f, 1170f, 224f); cubicTo(1162f, 218f, 1168f, 210f, 1176f, 208f) },
        acier, style = Stroke(9f, cap = StrokeCap.Round))
    if (vide) return
    rotate(-46f, Offset(1212f, 200f)) { drawOval(laine, Offset(1197f, 193f), Size(30f, 14f), style = Stroke(6f)) }
    drawPath(Path().apply {
        moveTo(1226f, 190f); cubicTo(1256f, 160f, 1296f, 170f, 1336f, 120f); cubicTo(1376f, 70f, 1426f, 80f, 1476f, 60f)
    }, laine, style = Stroke(5f, cap = StrokeCap.Round))
}

private fun couleur(hex: String): Color? =
    hex.takeIf { Regex("#[0-9a-fA-F]{6}").matches(it) }?.let { Color(0xFF000000 or it.drop(1).toLong(16)) }

private fun Color.claire() = 0.299f * red + 0.587f * green + 0.114f * blue > 150 / 255f
private fun Color.foncee(f: Float) = Color(red * f, green * f, blue * f)

private fun DrawScope.scene(descente: Float, dessiner: DrawScope.() -> Unit) {
    val s = max(size.width / L, size.height / H)
    withTransform({
        translate((size.width - L * s) / 2, size.height - H * s + descente)
        scale(s, s, Offset.Zero)
    }, dessiner)
}

private val PLIS = arrayOf(
    0f to Color.Black.copy(alpha = .22f), .12f to Color.Transparent, .3f to Color.Black.copy(alpha = .12f),
    .44f to Color.White.copy(alpha = .14f), .56f to Color.Black.copy(alpha = .02f), .7f to Color.Black.copy(alpha = .14f),
    .84f to Color.White.copy(alpha = .1f), 1f to Color.Black.copy(alpha = .2f),
)
private val BOIS = arrayOf(0f to Color(0xFFF6D9A6), .4f to Color(0xFFD7A35C), 1f to Color(0xFF8F5C26))
private const val TISSU = "M0 226c200-14 420 12 800 0s560-10 800 2v412H0z"

/** La trame du tissu (ov-weave du site) : un damier de 8 px, clair et sombre, répété. */
private fun trame(): ShaderBrush {
    val img = ImageBitmap(8, 8)
    val c = androidx.compose.ui.graphics.Canvas(img)
    val clair = androidx.compose.ui.graphics.Paint().apply { color = Color.White.copy(alpha = .07f) }
    val sombre = androidx.compose.ui.graphics.Paint().apply { color = Color.Black.copy(alpha = .08f) }
    c.drawRect(0f, 0f, 4f, 4f, clair); c.drawRect(4f, 4f, 8f, 8f, clair)
    c.drawRect(4f, 0f, 8f, 4f, sombre); c.drawRect(0f, 4f, 4f, 8f, sombre)
    return ShaderBrush(ImageShader(img, TileMode.Repeated, TileMode.Repeated))
}

/**
 * @param laines couleurs des laines du projet ; celles du thème complètent.
 * @param descente baisse l'aiguille d'autant, pour laisser la place au texte.
 * @param fondu ce que le bas du décor rejoint en se fondant.
 * @param motif imprimé du tissu en couture (stripes, dots, plaid, chevron, floral).
 */
@Composable
fun Ouvrage(
    metier: String?, rang: Int, total: Int?, pct: Int, laines: List<String>, vide: Boolean, fondu: Color,
    descente: Dp,
    modifier: Modifier = Modifier,
    motif: String? = null,
) {
    val cs = MaterialTheme.colorScheme
    val sombre = cs.background.luminance() < 0.5f
    val couture = metier == "couture"
    val auCrochet = metier == "crochet"
    val fini = !couture && total != null && rang >= total
    // Lumière dorée quand les derniers rangs arrivent.
    val doree = if (vide) 0f else if (fini || pct >= 100) 1f else max(0f, (pct - 70) / 45f)
    val base = if (sombre) Color(0xFF0D090F) else Color.White
    // En sombre, un ambre profond : le mur se réchauffe sans s'éclaircir derrière le texte clair.
    val or1 = if (sombre) Color(0xFF6B4A22) else Color(0xFFF3C98F)
    val or2 = if (sombre) Color(0xFF8C5A24) else Color(0xFFE8A552)
    val haut = lerp(lerp(base, cs.primary, if (sombre) .12f else .13f), lerp(cs.background, or1, .45f), doree * .55f)
    val bas = lerp(lerp(base, cs.primary, .34f), lerp(cs.background, or2, .7f), doree * .55f)
    val soleil = if (sombre) Color(0xFFC9925A) else Color(0xFFFFE9C4)
    val fil = cs.primary.foncee(if (sombre) .66f else .88f)
    val palette = remember(laines, fil) {
        val a = laines.mapNotNull(::couleur)
        listOf(
            a.getOrNull(0) ?: fil,
            a.getOrNull(1) ?: if (a.isNotEmpty() && a[0].claire()) fil else Color(0xFFF8ECD8),
            a.getOrNull(2) ?: Color(0xFFE6A53B), a.getOrNull(3) ?: Color(0xFF2F8C86),
        )
    }
    val platre = ImageBitmap.imageResource(R.drawable.img_platre)
    val fenetre = ImageBitmap.imageResource(R.drawable.img_fenetre)
    val motifs = remember(auCrochet) { arrayOfNulls<List<Path>>(MOTIF) }
    val imprimeTissu = motif?.takeIf { it in IMPRIMES }
    val tissu = remember { PathParser().parsePathString(TISSU).toPath() }
    val trameTissu = remember { trame() }
    // « Supprimer les animations » d'Android (échelle d'animation à 0) : on saute aux positions finales.
    val context = LocalContext.current
    val immobile = remember {
        android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val doux = CubicBezierEasing(.3f, 0f, .2f, 1f)
    val pose by animateFloatAsState(rang.toFloat(), if (immobile) snap() else tween(500, easing = doux), label = "rang")
    val aiguille by animateFloatAsState(if (fini) 1700f else 0f,
        if (immobile) snap() else tween(1200, easing = CubicBezierEasing(.6f, 0f, .4f, 1f)), label = "aiguille")
    val couseuse by animateFloatAsState(620f + 3.6f * pct.coerceIn(0, 100), if (immobile) snap() else tween(800), label = "couture")

    Box(modifier.clipToBounds()) {
        Canvas(Modifier.fillMaxSize().graphicsLayer {}) {
            scene(descente.toPx()) {
                val coin = Offset(-400f, -1200f)
                val tout = Size(L + 800, H + 1240)
                drawRect(Brush.linearGradient(listOf(haut, bas), Offset(0f, -200f), Offset(L, 640f)), coin, tout)
                // Multiply s'efface sur un mur sombre : soft-light, plus doux, y garde le relief (Android 10+).
                val (fusion, opacite) = when {
                    !sombre -> BlendMode.Multiply to 1f
                    android.os.Build.VERSION.SDK_INT >= 29 -> BlendMode.Softlight to .45f
                    else -> BlendMode.Screen to .12f
                }
                for (x in listOf(-1040, 0, 1040)) for (y in listOf(-2000, -1000, 0)) {
                    drawImage(platre, dstOffset = IntOffset(x, y), dstSize = IntSize(1040, 1000), alpha = opacite, blendMode = fusion)
                }
                drawImage(
                    fenetre, dstOffset = IntOffset(690, -330), dstSize = IntSize(1024, 960), alpha = if (sombre) .2f else .7f,
                    colorFilter = ColorFilter.tint(soleil), filterQuality = FilterQuality.Medium,
                )
            }
        }
        Canvas(Modifier.fillMaxSize()) {
            scene(descente.toPx()) {
                if (couture && !vide) {
                    drawPath(tissu, palette[0])
                    if (imprimeTissu != null) clipPath(tissu) { imprime(imprimeTissu, palette) }
                    drawPath(tissu, trameTissu)
                    drawPath(tissu, Brush.horizontalGradient(*PLIS, startX = 0f, endX = L))
                    drawLine(Color.White.copy(alpha = .45f), Offset(0f, 330f), Offset(L, 330f), 2f,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(2f, 10f)))
                    clipRect(right = couseuse, top = 300f, bottom = 360f) {
                        drawLine(palette[1], Offset(8f, 330f), Offset(L, 330f), 6f, StrokeCap.Round,
                            PathEffect.dashPathEffect(floatArrayOf(16f, 12f)))
                    }
                    translate(couseuse) {
                        drawPath(Path().apply { moveTo(-6f, 330f); cubicTo(14f, 330f, 18f, 296f, 38f, 284f) }, palette[1], style = Stroke(3f))
                        val aig = Path().apply { moveTo(0f, 334f); lineTo(64f, 262f); cubicTo(70f, 256f, 78f, 264f, 72f, 270f); close() }
                        drawPath(aig, Color(0xFFE9EDF2)); drawPath(aig, Color(0xFF7D8793), style = Stroke(1f))
                        drawLine(Color(0xFF7D8793), Offset(56f, 277f), Offset(64f, 268f), 3f, StrokeCap.Round)
                    }
                    return@scene
                }
                if (!vide) {
                    // Un ouvrage à peine commencé est court.
                    val fin = (208f + pose * RANG).coerceIn(226f, 640f)
                    if (rang > 0 || pose > 0f) clipRect(left = -400f, top = 226f, right = L + 400, bottom = 640f) {
                        translate(top = 222f + (pose - 1) * RANG) {
                            val dernier = max(0, rang - VISIBLES)
                            drawRect(palette[0].foncee(.68f), Offset(0f, -(rang + 1f) * RANG),
                                Size(L, (rang + 1f - dernier) * RANG + if (rang > VISIBLES) 0 else 4))
                            for (r in rang + 1 downTo max(1, rang + 1 - VISIBLES)) translate(top = -r * RANG.toFloat()) {
                                val k = r % MOTIF
                                val t = motifs[k] ?: traces(k, auCrochet).also { motifs[k] = it }
                                t.forEachIndexed { i, trace -> drawPath(trace, palette[i]) }
                            }
                        }
                        drawRect(Brush.horizontalGradient(*PLIS, startX = 0f, endX = L), Offset(0f, 226f), Size(L, fin - 226))
                        drawRect(Brush.verticalGradient(listOf(Color.Black.copy(alpha = .38f), Color.Transparent), 226f, 252f),
                            Offset(0f, 226f), Size(L, min(26f, fin - 226)))
                    }
                }
                if (auCrochet) translate(aiguille) { crochet(palette[0], vide) }
                else translate(aiguille) {
                    drawRect(Color.Black.copy(alpha = .18f), Offset(0f, 224f), Size(L, 8f))
                    drawRect(Brush.verticalGradient(*BOIS, startY = 208f, endY = 224f), Offset(-20f, 208f), Size(L + 20, 16f))
                    if (!vide) for (c in 0 until COLONNES) {
                        val x = c * MAILLE + 5f
                        val boucle = Path().apply {
                            moveTo(x, 230f); lineTo(x, 210f); cubicTo(x, 202f, x + 7, 202f, x + 7, 210f); lineTo(x + 7, 230f)
                        }
                        drawPath(boucle, palette[couleurMaille(rang, c)], style = Stroke(5f, cap = StrokeCap.Round))
                    }
                }
            }
            drawRect(Brush.verticalGradient(listOf(fondu.copy(alpha = 0f), fondu), startY = size.height * .92f, endY = size.height))
        }
    }
}

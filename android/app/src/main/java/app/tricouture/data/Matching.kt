package app.tricouture.data

/* Calcul d'échantillon : les mêmes règles que le site (app/src/lib/matching.ts). */

/** Le nombre de mailles (ou de rangs) du patron, refait pour mon échantillon (par 10 cm). */
fun adjustCount(count: Int, theirs: Double, mine: Double): Int =
    if (count > 0 && theirs > 0 && mine > 0) Math.round(count * mine / theirs).toInt() else count

/** De combien la pièce grandit (> 0) ou rétrécit (< 0), en %, avec les chiffres du patron. */
fun sizeChangePct(theirs: Double, mine: Double): Int =
    if (theirs > 0 && mine > 0) Math.round((theirs / mine - 1) * 100).toInt() else 0

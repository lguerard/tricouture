package app.tricouture.ui.components

import android.content.Context
import android.net.Uri
import com.google.mlkit.vision.barcode.BarcodeScanning
import com.google.mlkit.vision.common.InputImage
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlin.coroutines.resume

/** Lit un code-barres ou un QR code sur une photo (ML Kit, sur le téléphone). */
suspend fun readBarcode(context: Context, uri: Uri): String? = suspendCancellableCoroutine { cont ->
    try {
        val image = InputImage.fromFilePath(context, uri)
        BarcodeScanning.getClient().process(image)
            .addOnSuccessListener { codes -> cont.resume(codes.firstNotNullOfOrNull { it.rawValue }) }
            .addOnFailureListener { cont.resume(null) }
    } catch (e: Exception) {
        cont.resume(null)
    }
}

/** Le code d'un bac dans ce que lit l'appareil : « tricouture://bin/<code> » (son QR code) ou le code seul. */
fun binCode(raw: String): String? {
    val s = raw.trim()
    val code = if (s.startsWith("tricouture://bin/")) s.removePrefix("tricouture://bin/") else s
    return code.takeIf { Regex("[A-Za-z0-9-]{4,40}").matches(it) }
}

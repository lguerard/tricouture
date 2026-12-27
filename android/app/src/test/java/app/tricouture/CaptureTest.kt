package app.tricouture

import android.os.Looper
import android.view.MotionEvent
import app.tricouture.data.Session
import okhttp3.mockwebserver.Dispatcher
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import okhttp3.mockwebserver.RecordedRequest
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.Shadows.shadowOf

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "fr-w393dp-h852dp-xhdpi")
abstract class CaptureTest {
    private fun flux(champ: String, v: Any) {
        val f = Session::class.java.getDeclaredField(champ).apply { isAccessible = true }
        @Suppress("UNCHECKED_CAST") (f.get(Session) as kotlinx.coroutines.flow.MutableStateFlow<Any?>).value = v
    }

    protected fun run(file: String, name: String, scrolls: Int = 0, taps: List<Pair<Float, Float>> = emptyList()) {
        val body = javaClass.getResource("/cap/$file.json")!!.readText()
        var envoye = false
        val server = MockWebServer()
        server.dispatcher = object : Dispatcher() {
            override fun dispatch(request: RecordedRequest): MockResponse =
                if (request.method == "GET") MockResponse().setHeader("Content-Type", "application/json").setBody(if (envoye) body.replace(",93,", ",94,").replace(",112,", ",113,") else body)
                else { envoye = true; MockResponse().setHeader("Content-Type", "application/json").setBody("{\"type\":\"success\",\"status\":200,\"data\":\"[{}]\"}") }
        }
        server.start()
        settle(600)
        flux("_server", server.url("/").toString().trimEnd('/')); flux("_token", "t"); flux("_ready", true); flux("_locale", "fr")
        val c = Robolectric.buildActivity(MainActivity::class.java).setup()
        settle(300); bars(c.get())
        settle(4000)
        val v = c.get().window.decorView
        val d = c.get().resources.displayMetrics.density
        shot(v, name)
        taps.forEachIndexed { i, (x, y) ->
            val t = android.os.SystemClock.uptimeMillis()
            v.dispatchTouchEvent(MotionEvent.obtain(t, t, MotionEvent.ACTION_DOWN, x * d, y * d, 0))
            v.dispatchTouchEvent(MotionEvent.obtain(t, t + 50, MotionEvent.ACTION_UP, x * d, y * d, 0))
            settle(700); shot(v, "$name-${i + 1}")
        }
        repeat(scrolls) { i ->
            val t = android.os.SystemClock.uptimeMillis()
            fun ev(a: Int, y: Float, dt: Long) = v.dispatchTouchEvent(MotionEvent.obtain(t, t + dt, a, 150f * d, y * d, 0))
            ev(MotionEvent.ACTION_DOWN, 700f, 0)
            for (k in 1..20) { ev(MotionEvent.ACTION_MOVE, 700f - 30f * k, 30L * k); shadowOf(Looper.getMainLooper()).idleFor(java.time.Duration.ofMillis(30)) }
            ev(MotionEvent.ACTION_MOVE, 100f, 900); ev(MotionEvent.ACTION_UP, 100f, 1000)
            settle(900); shot(v, "$name-s${i + 1}")
        }
        c.pause().stop().destroy()
        server.shutdown()
    }
}

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "fr-w393dp-h852dp-xhdpi")
class CapTricotTest : CaptureTest() { @Test fun tricot() = run("tricot", "tricot", scrolls = 1, taps = listOf(170f to 560f)) }

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "fr-w393dp-h852dp-night-xhdpi")
class CapNuitTest : CaptureTest() { @Test fun nuit() = run("tricot", "nuit", scrolls = 1) }

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "fr-w393dp-h852dp-xhdpi")
class CapDebutTest : CaptureTest() { @Test fun debut() = run("debut", "debut") }

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "fr-w393dp-h852dp-xhdpi")
class CapCoutureTest : CaptureTest() { @Test fun couture() = run("couture", "couture") }

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "fr-w393dp-h852dp-xhdpi")
class CapVideTest : CaptureTest() { @Test fun vide() = run("vide", "vide") }

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [34], qualifiers = "fr-w360dp-h640dp-xhdpi")
class CapPetitTest : CaptureTest() { @Test fun petit() = run("tricot", "petit") }

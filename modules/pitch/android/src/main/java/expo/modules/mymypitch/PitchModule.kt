package expo.modules.mymypitch

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import kotlin.math.log10
import kotlin.math.sqrt

// 튜너: 마이크 소리를 메모리에서만 받아 YIN 알고리즘으로 기본 주파수를 구한다.
// 파일로 저장하지 않고, 소리 자체를 JS로 넘기지도 않는다(주파수와 음량 숫자만 보낸다).
// RECORD_AUDIO 권한은 JS(expo-audio)에서 먼저 받는다.
class PitchModule : Module() {
  private val sampleRate = 44100
  private val window = 4096 // 약 93ms. 50Hz까지 잡으려면 최소 2×882 샘플 필요
  private val hop = 2048 // 약 46ms마다 한 번 계산
  @Volatile private var running = false
  private var thread: Thread? = null
  private var recorder: AudioRecord? = null

  override fun definition() = ModuleDefinition {
    Name("MyMyPitch")
    Events("onPitch")

    Function("start") {
      if (running) return@Function true
      val minBuf = AudioRecord.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      val rec = try {
        AudioRecord(MediaRecorder.AudioSource.MIC, sampleRate, AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT, maxOf(minBuf, window * 2))
      } catch (e: SecurityException) {
        throw IllegalStateException("마이크 권한이 없어요")
      }
      if (rec.state != AudioRecord.STATE_INITIALIZED) {
        rec.release()
        throw IllegalStateException("마이크를 열 수 없어요(다른 앱이 쓰는 중일 수 있어요)")
      }
      recorder = rec
      running = true
      rec.startRecording()
      thread = Thread {
        val frame = FloatArray(window)
        val chunk = ShortArray(hop)
        while (running) {
          var got = 0
          while (got < hop && running) {
            val n = rec.read(chunk, got, hop - got)
            if (n <= 0) break
            got += n
          }
          if (!running || got < hop) continue
          // 창을 hop만큼 밀고 새 샘플을 뒤에 붙인다
          System.arraycopy(frame, hop, frame, 0, window - hop)
          for (i in 0 until hop) frame[window - hop + i] = chunk[i] / 32768f
          var sum = 0.0
          for (v in frame) sum += (v * v).toDouble()
          val rms = sqrt(sum / window)
          val db = if (rms > 0) 20 * log10(rms) else -120.0
          val (hz, clarity) = if (rms < 0.005) Pair(0f, 0f) else yin(frame)
          sendEvent("onPitch", mapOf("hz" to hz.toDouble(), "clarity" to clarity.toDouble(), "dbfs" to db))
        }
      }.apply { name = "mymy-pitch"; start() }
      true
    }

    Function("stop") { stopAll() }

    OnDestroy { stopAll() }
  }

  private fun stopAll() {
    running = false
    try { thread?.join(300) } catch (_: Exception) {}
    thread = null
    recorder?.let {
      try { it.stop() } catch (_: Exception) {}
      it.release()
    }
    recorder = null
  }

  // YIN: 차이 함수 → 누적 평균 정규화 → 임계값 아래 첫 극소 → 포물선 보간. 50~1500Hz
  private fun yin(buf: FloatArray): Pair<Float, Float> {
    val minTau = sampleRate / 1500
    val maxTau = sampleRate / 50
    val half = buf.size / 2
    val d = FloatArray(maxTau + 2)
    for (tau in 1..maxTau + 1) {
      var s = 0f
      for (i in 0 until half) {
        val diff = buf[i] - buf[i + tau]
        s += diff * diff
      }
      d[tau] = s
    }
    d[0] = 1f
    var running = 0f
    for (tau in 1..maxTau + 1) {
      running += d[tau]
      d[tau] = if (running == 0f) 1f else d[tau] * tau / running
    }
    val threshold = 0.15f
    var tau = minTau
    var best = -1
    while (tau <= maxTau) {
      if (d[tau] < threshold) {
        while (tau + 1 <= maxTau && d[tau + 1] < d[tau]) tau++
        best = tau
        break
      }
      tau++
    }
    if (best < 0) return Pair(0f, 0f)
    val x0 = d[best - 1]; val x1 = d[best]; val x2 = d[best + 1]
    val denom = x0 + x2 - 2 * x1
    val shift = if (denom != 0f) 0.5f * (x0 - x2) / denom else 0f
    val period = best + shift
    return Pair(sampleRate / period, 1f - x1)
  }
}

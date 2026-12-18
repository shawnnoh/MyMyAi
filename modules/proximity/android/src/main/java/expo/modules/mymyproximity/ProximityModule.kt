package expo.modules.mymyproximity

import android.content.Context
import android.hardware.Sensor
import android.hardware.SensorEvent
import android.hardware.SensorEventListener
import android.hardware.SensorManager
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// 근접 센서: 화면 위쪽이 가려졌는지(near). 대부분의 폰은 가까움 0cm / 멀어짐 최대값(5cm 등) 두 값만 준다.
// JS가 onChange를 구독하는 동안만 센서를 켠다.
class ProximityModule : Module() {
  private var listener: SensorEventListener? = null

  private val manager: SensorManager?
    get() = appContext.reactContext?.getSystemService(Context.SENSOR_SERVICE) as? SensorManager

  private val sensor: Sensor?
    get() = manager?.getDefaultSensor(Sensor.TYPE_PROXIMITY)

  override fun definition() = ModuleDefinition {
    Name("MyMyProximity")

    Events("onChange")

    Function("isAvailable") { sensor != null }

    Function("maxRange") { (sensor?.maximumRange ?: 0f).toDouble() }

    OnStartObserving { start() }

    OnStopObserving { stop() }

    OnDestroy { stop() }
  }

  private fun start() {
    if (listener != null) return
    val s = sensor ?: return
    val max = s.maximumRange
    val l = object : SensorEventListener {
      override fun onSensorChanged(event: SensorEvent) {
        val d = event.values[0]
        sendEvent("onChange", mapOf("distance" to d.toDouble(), "near" to (d < max)))
      }

      override fun onAccuracyChanged(s: Sensor?, accuracy: Int) {}
    }
    listener = l
    manager?.registerListener(l, s, SensorManager.SENSOR_DELAY_NORMAL)
  }

  private fun stop() {
    listener?.let { manager?.unregisterListener(it) }
    listener = null
  }
}

package expo.modules.mymywifi

import android.content.Context
import android.location.LocationManager
import android.net.wifi.WifiManager
import android.os.Build
import android.os.SystemClock
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Wi-Fi 세기 읽기. 기기 안의 상태만 읽고 네트워크 요청은 하지 않는다.
// - SSID와 주변 목록은 Android가 위치 권한 + 위치 켜짐을 요구한다(없으면 이름이 비어 온다)
// - 주변 스캔은 Android 9+에서 2분에 4번으로 제한된다. startScan이 false면 제한에 걸린 것
class WifiModule : Module() {
  private fun wifi(): WifiManager? =
    appContext.reactContext?.applicationContext?.getSystemService(Context.WIFI_SERVICE) as? WifiManager

  private fun cleanSsid(raw: String?): String? {
    if (raw == null) return null
    val s = raw.removePrefix("\"").removeSuffix("\"")
    return if (s.isEmpty() || s == "<unknown ssid>") null else s
  }

  override fun definition() = ModuleDefinition {
    Name("MyMyWifi")

    Function("isAvailable") { wifi() != null }

    Function("isEnabled") { wifi()?.isWifiEnabled == true }

    Function("isLocationOn") {
      val lm = appContext.reactContext?.getSystemService(Context.LOCATION_SERVICE) as? LocationManager
      if (lm == null) false
      else if (Build.VERSION.SDK_INT >= 28) lm.isLocationEnabled
      else lm.isProviderEnabled(LocationManager.GPS_PROVIDER) || lm.isProviderEnabled(LocationManager.NETWORK_PROVIDER)
    }

    // 연결된 Wi-Fi. 연결 안 됐으면 connected=false
    Function("read") {
      val m = wifi() ?: return@Function mapOf("connected" to false, "enabled" to false)
      @Suppress("DEPRECATION")
      val info = m.connectionInfo
      val connected = m.isWifiEnabled && info != null && info.networkId != -1 && info.rssi > -127
      if (!connected) return@Function mapOf("connected" to false, "enabled" to m.isWifiEnabled)
      val out = mutableMapOf<String, Any?>(
        "connected" to true,
        "enabled" to true,
        "ssid" to cleanSsid(info.ssid),
        "bssid" to info.bssid?.takeIf { it != "02:00:00:00:00:00" },
        "rssi" to info.rssi,
        "linkMbps" to info.linkSpeed,
        "freqMHz" to info.frequency,
      )
      if (Build.VERSION.SDK_INT >= 29) {
        out["txMbps"] = info.txLinkSpeedMbps
        out["rxMbps"] = info.rxLinkSpeedMbps
      }
      if (Build.VERSION.SDK_INT >= 30) out["standard"] = info.wifiStandard
      out
    }

    // 마지막 스캔 결과(시스템이 갖고 있는 것)
    Function("scanResults") {
      val m = wifi() ?: return@Function emptyList<Map<String, Any?>>()
      val nowUs = SystemClock.elapsedRealtime() * 1000
      try {
        m.scanResults.map { r ->
          @Suppress("DEPRECATION")
          mapOf(
            "ssid" to cleanSsid(r.SSID),
            "bssid" to r.BSSID,
            "rssi" to r.level,
            "freqMHz" to r.frequency,
            "ageSec" to ((nowUs - r.timestamp) / 1_000_000L).coerceAtLeast(0L).toDouble(),
            "secure" to (r.capabilities?.let { it.contains("WPA") || it.contains("WEP") || it.contains("SAE") || it.contains("OWE") } ?: false),
          )
        }
      } catch (_: SecurityException) {
        emptyList<Map<String, Any?>>()
      }
    }

    // 새로 스캔 요청. 제한에 걸리면 false(이전 결과는 그대로 쓸 수 있다)
    Function("startScan") {
      val m = wifi() ?: return@Function false
      try {
        @Suppress("DEPRECATION")
        m.startScan()
      } catch (_: Exception) {
        false
      }
    }
  }
}

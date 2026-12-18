package expo.modules.mymytorch

import android.content.Context
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.os.Handler
import android.os.Looper
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// 손전등. CameraManager.setTorchMode는 카메라 권한이 필요 없다.
// 다른 앱(카메라 등)이 카메라를 쓰는 중이면 켜지지 않을 수 있다.
class TorchModule : Module() {
  private var torchOn = false
  private var cameraId: String? = null
  private var callback: CameraManager.TorchCallback? = null

  private fun manager(): CameraManager? =
    appContext.reactContext?.getSystemService(Context.CAMERA_SERVICE) as? CameraManager

  // 플래시가 달린 카메라(보통 뒤 카메라)
  private fun findCamera(m: CameraManager): String? {
    cameraId?.let { return it }
    for (id in m.cameraIdList) {
      val ch = m.getCameraCharacteristics(id)
      if (ch.get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true) {
        cameraId = id
        return id
      }
    }
    return null
  }

  override fun definition() = ModuleDefinition {
    Name("MyMyTorch")

    OnCreate {
      val m = manager() ?: return@OnCreate
      // 상태 바 빠른 설정 등 앱 밖에서 켜고 꺼도 상태를 맞춘다
      val cb = object : CameraManager.TorchCallback() {
        override fun onTorchModeChanged(id: String, enabled: Boolean) {
          if (id == findCamera(m)) torchOn = enabled
        }
      }
      try {
        m.registerTorchCallback(cb, Handler(Looper.getMainLooper()))
        callback = cb
      } catch (_: Exception) {}
    }

    OnDestroy {
      callback?.let { manager()?.unregisterTorchCallback(it) }
      callback = null
    }

    Function("isAvailable") {
      val m = manager() ?: return@Function false
      try { findCamera(m) != null } catch (_: Exception) { false }
    }

    Function("isOn") { torchOn }

    // 성공하면 바뀐 상태, 실패하면 예외
    Function("set") { on: Boolean ->
      val m = manager() ?: throw IllegalStateException("카메라 서비스를 쓸 수 없어요")
      val id = findCamera(m) ?: throw IllegalStateException("이 기기에는 플래시가 없어요")
      m.setTorchMode(id, on)
      torchOn = on
      on
    }
  }
}

package expo.modules.mymyappexit

import android.os.Handler
import android.os.Looper
import android.os.Process
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// 완전 종료. BackHandler.exitApp은 화면만 닫고 프로세스(와 JS 상태)가 남아서,
// 다시 열면 모델을 내린 상태로 이어질 수 있다. 최근 앱 목록에서 지우고 프로세스를 끝낸다.
class AppExitModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("MyMyAppExit")

    Function("exit") {
      val activity = appContext.currentActivity
      Handler(Looper.getMainLooper()).post {
        try { activity?.finishAndRemoveTask() } catch (_: Exception) {}
        // 화면이 닫힐 틈을 조금 주고 프로세스를 끝낸다
        Handler(Looper.getMainLooper()).postDelayed({
          Process.killProcess(Process.myPid())
        }, 150)
      }
      true
    }
  }
}

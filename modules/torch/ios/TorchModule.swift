import AVFoundation
import ExpoModulesCore

// 손전등(iOS). AVCaptureDevice의 torch만 켜고 끈다. 카메라 화면은 열지 않는다.
// 다른 앱이나 앱 안 카메라가 카메라를 쓰는 중이면 실패할 수 있다.
// Mac에서 빌드해 본 적 없음(2026-12-17, Windows에서 작성).
final class TorchUnavailableException: Exception {
  override var reason: String { "이 기기에서는 손전등을 쓸 수 없어요" }
}

public class TorchModule: Module {
  private func device() -> AVCaptureDevice? {
    AVCaptureDevice.default(for: .video)
  }

  public func definition() -> ModuleDefinition {
    Name("MyMyTorch")

    Function("isAvailable") { () -> Bool in
      self.device()?.hasTorch ?? false
    }

    Function("isOn") { () -> Bool in
      self.device()?.torchMode == .on
    }

    // 성공하면 바뀐 상태, 실패하면 예외(Android와 같은 모양)
    Function("set") { (on: Bool) throws -> Bool in
      guard let d = self.device(), d.hasTorch else { throw TorchUnavailableException() }
      try d.lockForConfiguration()
      defer { d.unlockForConfiguration() }
      if on {
        try d.setTorchModeOn(level: AVCaptureDevice.maxAvailableTorchLevel)
      } else {
        d.torchMode = .off
      }
      return on
    }
  }
}

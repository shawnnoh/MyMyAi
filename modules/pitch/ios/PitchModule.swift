import AVFoundation
import ExpoModulesCore

// 튜너(iOS): 마이크 소리를 메모리에서만 받아 YIN으로 기본 주파수를 구한다. Android PitchModule.kt와 같은 계산.
// 파일로 저장하지 않고 소리 자체를 JS로 넘기지 않는다(주파수·선명도·음량 숫자만).
// 마이크 권한은 JS(expo-audio)에서 먼저 받는다.
// Mac에서 빌드해 본 적 없음(2026-12-17, Windows에서 작성).
final class MicUnavailableException: Exception {
  override var reason: String { "마이크를 열 수 없어요(권한이 없거나 다른 앱이 쓰는 중일 수 있어요)" }
}

public class PitchModule: Module {
  private let window = 4096
  private let hop = 2048
  private var engine: AVAudioEngine?
  private let queue = DispatchQueue(label: "mymy.pitch")
  private var frame = [Float]()
  private var pending = [Float]()
  private var sampleRate: Double = 44100

  public func definition() -> ModuleDefinition {
    Name("MyMyPitch")
    Events("onPitch")

    Function("start") { () throws -> Bool in
      if self.engine != nil { return true }
      let session = AVAudioSession.sharedInstance()
      do {
        try session.setCategory(.playAndRecord, mode: .measurement, options: [.mixWithOthers, .defaultToSpeaker])
        try session.setActive(true)
      } catch {
        throw MicUnavailableException()
      }
      let engine = AVAudioEngine()
      let input = engine.inputNode
      let format = input.inputFormat(forBus: 0)
      if format.sampleRate <= 0 || format.channelCount == 0 { throw MicUnavailableException() }
      self.sampleRate = format.sampleRate
      self.frame = [Float](repeating: 0, count: self.window)
      self.pending.removeAll()
      input.installTap(onBus: 0, bufferSize: AVAudioFrameCount(self.hop), format: format) { [weak self] buffer, _ in
        guard let self = self, let ch = buffer.floatChannelData?[0] else { return }
        let samples = Array(UnsafeBufferPointer(start: ch, count: Int(buffer.frameLength)))
        self.queue.async { self.feed(samples) }
      }
      do {
        try engine.start()
      } catch {
        input.removeTap(onBus: 0)
        throw MicUnavailableException()
      }
      self.engine = engine
      return true
    }

    Function("stop") {
      self.stopAll()
    }

    OnDestroy {
      self.stopAll()
    }
  }

  private func stopAll() {
    guard let e = engine else { return }
    e.inputNode.removeTap(onBus: 0)
    e.stop()
    engine = nil
    try? AVAudioSession.sharedInstance().setActive(false, options: .notifyOthersOnDeactivation)
  }

  // 받은 샘플을 모아 hop마다 창을 밀고 계산한다(queue 위에서만 부른다)
  private func feed(_ samples: [Float]) {
    pending.append(contentsOf: samples)
    while pending.count >= hop {
      frame.removeFirst(hop)
      frame.append(contentsOf: pending[0..<hop])
      pending.removeFirst(hop)
      var sum: Double = 0
      for v in frame { sum += Double(v * v) }
      let rms = (sum / Double(window)).squareRoot()
      let db = rms > 0 ? 20 * log10(rms) : -120
      let (hz, clarity) = rms < 0.005 ? (Float(0), Float(0)) : yin(frame)
      sendEvent("onPitch", ["hz": Double(hz), "clarity": Double(clarity), "dbfs": db])
    }
  }

  // YIN: 차이 함수 → 누적 평균 정규화 → 임계값 아래 첫 극소 → 포물선 보간. 50~1500Hz
  private func yin(_ buf: [Float]) -> (Float, Float) {
    let sr = Float(sampleRate)
    let minTau = Int(sr / 1500)
    let maxTau = Int(sr / 50)
    let half = buf.count / 2
    if maxTau + 1 >= half { return (0, 0) }
    var d = [Float](repeating: 0, count: maxTau + 2)
    buf.withUnsafeBufferPointer { b in
      for tau in 1...(maxTau + 1) {
        var s: Float = 0
        for i in 0..<half {
          let diff = b[i] - b[i + tau]
          s += diff * diff
        }
        d[tau] = s
      }
    }
    d[0] = 1
    var running: Float = 0
    for tau in 1...(maxTau + 1) {
      running += d[tau]
      d[tau] = running == 0 ? 1 : d[tau] * Float(tau) / running
    }
    let threshold: Float = 0.15
    var tau = minTau
    var best = -1
    while tau <= maxTau {
      if d[tau] < threshold {
        while tau + 1 <= maxTau && d[tau + 1] < d[tau] { tau += 1 }
        best = tau
        break
      }
      tau += 1
    }
    if best < 1 { return (0, 0) }
    let x0 = d[best - 1], x1 = d[best], x2 = d[best + 1]
    let denom = x0 + x2 - 2 * x1
    let shift = denom != 0 ? 0.5 * (x0 - x2) / denom : 0
    let period = Float(best) + shift
    return (sr / period, 1 - x1)
  }
}

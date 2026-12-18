Pod::Spec.new do |s|
  s.name           = 'MyMyTorch'
  s.version        = '1.0.0'
  s.summary        = 'Flashlight on/off (iOS: AVCaptureDevice torch)'
  s.description    = 'Flashlight on/off (iOS: AVCaptureDevice torch)'
  s.author         = ''
  s.homepage       = 'https://github.com/shawnnoh/MyMyAi'
  s.platforms      = { :ios => '15.1' }
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.pod_target_xcconfig = {
    'DEFINES_MODULE' => 'YES',
  }

  s.source_files = "**/*.{h,m,mm,swift}"
end

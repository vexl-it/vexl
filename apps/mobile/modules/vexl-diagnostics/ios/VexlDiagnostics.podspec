Pod::Spec.new do |s|
  s.name = 'VexlDiagnostics'
  s.version = '1.0.0'
  s.summary = 'Local crash stack capture for user-reviewed reports'
  s.author = 'Vexl'
  s.homepage = 'https://vexl.it'
  s.platforms = { :ios => '15.1' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.dependency 'PLCrashReporter', '1.12.0'
  s.source_files = '**/*.{h,m,swift}'
end

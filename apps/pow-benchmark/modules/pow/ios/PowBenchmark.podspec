Pod::Spec.new do |s|
  s.name = 'PowBenchmark'
  s.version = '1.0.0'
  s.summary = 'Offline proof of work benchmark'
  s.author = 'Vexl'
  s.homepage = 'https://vexl.it'
  s.platforms = { :ios => '15.1' }
  s.source = { git: '' }
  s.static_framework = true
  s.dependency 'ExpoModulesCore'
  s.source_files = '**/*.{h,m,swift}'
end

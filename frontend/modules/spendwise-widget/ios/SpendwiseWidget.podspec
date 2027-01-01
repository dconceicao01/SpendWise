Pod::Spec.new do |s|
  s.name           = 'SpendwiseWidget'
  s.version        = '1.0.0'
  s.summary        = 'Hands the home screen widget its content'
  s.license        = 'UNLICENSED'
  s.author         = 'SpendWise'
  s.homepage       = 'https://github.com/dconceicao01/SpendWise'
  s.platforms      = { :ios => '16.4' }
  s.swift_version  = '5.9'
  s.source         = { git: '' }
  s.static_framework = true

  s.dependency 'ExpoModulesCore'

  s.source_files = '**/*.swift'
  s.pod_target_xcconfig = { 'DEFINES_MODULE' => 'YES' }
end

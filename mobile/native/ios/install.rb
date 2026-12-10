require 'xcodeproj'
require 'fileutils'
require 'rexml/document'
root = File.expand_path('../..', __dir__)
app = File.join(root, 'ios/App/App')
project = Xcodeproj::Project.open(File.join(root, 'ios/App/App.xcodeproj'))
target = project.targets.find { |t| t.name == 'App' } or abort 'Missing App target'
group = project.main_group.find_subpath('App', false) or abort 'Missing App group'
%w[SecureSessionPlugin.swift SecureBridgeViewController.swift].each do |name|
  FileUtils.cp(File.join(__dir__, name), File.join(app, name))
  ref = group.files.find { |f| f.path == name } || group.new_file(name)
  target.add_file_references([ref]) unless target.source_build_phase.files_references.include?(ref)
end
storyboard = File.join(app, 'Base.lproj/Main.storyboard')
doc = REXML::Document.new(File.read(storyboard))
controllers = REXML::XPath.match(doc, '//viewController').select { |e| ['CAPBridgeViewController', 'SecureBridgeViewController'].include?(e.attributes['customClass']) }
abort 'Unexpected bridge storyboard' unless controllers.size == 1
controller = controllers.first
controller.attributes['customClass'] = 'SecureBridgeViewController'
controller.attributes['customModule'] = 'App'
controller.attributes['customModuleProvider'] = 'target'
File.write(storyboard, doc.to_s)
project.save

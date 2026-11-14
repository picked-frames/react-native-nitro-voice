import Foundation
import NitroModules

/**
 * Directory listing, so model-file resolution can live in TypeScript rather
 * than being duplicated across Swift and Kotlin — and so the library doesn't
 * need a filesystem peer dependency just to find a model file.
 */
class HybridFiles: HybridFilesSpec {

  func list(dir: String) throws -> [String] {
    let fm = FileManager.default
    guard let entries = try? fm.contentsOfDirectory(atPath: dir) else {
      return []
    }
    // Regular files only — subdirectories are probed via isDirectory().
    return entries.filter { name in
      var isDir: ObjCBool = false
      let path = (dir as NSString).appendingPathComponent(name)
      guard fm.fileExists(atPath: path, isDirectory: &isDir) else { return false }
      return !isDir.boolValue
    }
  }

  func isDirectory(path: String) throws -> Bool {
    var isDir: ObjCBool = false
    let exists = FileManager.default.fileExists(atPath: path, isDirectory: &isDir)
    return exists && isDir.boolValue
  }
}

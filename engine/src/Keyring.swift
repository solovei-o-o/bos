import Foundation
import Security
import LocalAuthentication
import Darwin

// Fixed namespace. The helper will not print keys to a terminal, read existing
// accounts outside this app, replace existing entries or synchronise to iCloud.
func stop(_ status: Int32) -> Never { exit(status) }
let args = CommandLine.arguments
guard args.count == 3, let id = UUID(uuidString: args[2]), isatty(STDOUT_FILENO) == 0 else { stop(2) }
var query: [String:Any] = [
    kSecClass as String: kSecClassGenericPassword,
    kSecAttrService as String: "app.workspace.bos.standalone.master.v1",
    kSecAttrAccount as String: id.uuidString,
    kSecAttrSynchronizable as String: false,
]
switch args[1] {
case "new":
    guard isatty(STDIN_FILENO) == 0 else { stop(3) }
    let key = FileHandle.standardInput.readDataToEndOfFile()
    guard key.count == 32 else { stop(4) }
    query[kSecAttrLabel as String] = "Workspace bOS · " + id.uuidString
    query[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    query[kSecValueData as String] = key
    guard SecItemAdd(query as CFDictionary, nil) == errSecSuccess else { stop(5) }
case "read":
    let local = LAContext()
    var problem: NSError?
    guard local.canEvaluatePolicy(.deviceOwnerAuthentication, error: &problem) else { stop(8) }
    let gate = DispatchSemaphore(value: 0)
    final class ResultBox: @unchecked Sendable { var authorized = false }
    let result = ResultBox()
    local.evaluatePolicy(.deviceOwnerAuthentication, localizedReason: "Відкрити локальне сховище Workspace bOS") { ok, _ in
        result.authorized = ok; gate.signal()
    }
    guard gate.wait(timeout: .now() + 100) == .success, result.authorized else { stop(9) }
    query[kSecMatchLimit as String] = kSecMatchLimitOne
    query[kSecReturnData as String] = true
    var object: CFTypeRef?
    guard SecItemCopyMatching(query as CFDictionary, &object) == errSecSuccess,
          let data = object as? Data, data.count == 32 else { stop(6) }
    FileHandle.standardOutput.write(data)
default: stop(7)
}

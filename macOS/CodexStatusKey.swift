// Dedicated signing key. Never export private key material to the launcher,
// build directory, configuration, logs or network. No general signing API.
import Foundation
import Security
import CryptoKit

enum Failure: Error { case key, input }
let service = "bOS Codex Live · status only"
let account = "device-v1"
let query: [String:Any] = [
  kSecClass as String:kSecClassGenericPassword,
  kSecAttrService as String:service,
  kSecAttrAccount as String:account
]
func fetchKey(enroll: Bool) throws -> P256.Signing.PrivateKey {
    var lookup = query
    lookup[kSecReturnData as String] = true
    lookup[kSecMatchLimit as String] = kSecMatchLimitOne
    var item: CFTypeRef?
    let status = SecItemCopyMatching(lookup as CFDictionary, &item)
    if status == errSecSuccess, let bytes = item as? Data {
        return try P256.Signing.PrivateKey(rawRepresentation: bytes)
    }
    guard enroll && status == errSecItemNotFound else { throw Failure.key }
    let key = P256.Signing.PrivateKey()
    var attributes = query
    attributes[kSecAttrAccessible as String] = kSecAttrAccessibleWhenUnlockedThisDeviceOnly
    attributes[kSecValueData as String] = key.rawRepresentation
    guard SecItemAdd(attributes as CFDictionary,nil) == errSecSuccess else { throw Failure.key }
    return key
}
do {
    let args = Array(CommandLine.arguments.dropFirst())
    if args == ["enroll"] {
        let key = try fetchKey(enroll:true)
        print(key.publicKey.x963Representation.base64EncodedString())
    } else if args == ["sign"] {
        let data = FileHandle.standardInput.readDataToEndOfFile()
        guard data.count <= 4096,
              let value = try JSONSerialization.jsonObject(with:data) as? [String:Any],
              Set(value.keys) == Set(["at","events"]), value["events"] is [Any] else { throw Failure.input }
        let key = try fetchKey(enroll:false)
        let signature = try key.signature(for:Data("bOS/Codex/phase/1\n".utf8) + data)
        print(signature.rawRepresentation.base64EncodedString())
    } else { throw Failure.input }
} catch {
    FileHandle.standardError.write(Data("bOS status key unavailable\n".utf8))
    exit(1)
}

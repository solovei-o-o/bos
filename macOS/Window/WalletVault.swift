import Foundation
import CryptoKit
import Security

// Encrypted, portable backup and separate seat-bound installation. Recovery
// uses a fresh salt and nonce. Bare entropy and passwords are never written to
// disk, to UserDefaults, to logs or to a browser/web account.
struct WalletVault: Sendable {
    private static let magic=Data("bOS-Wallet-1\n".utf8)
    private static let size=magic.count+32+12+32+16
    private static let archive=Data("offline-backup".utf8)
    private let file:URL
    private let context:Data
    private static let iterations:UInt32=750_000
    init(company:String,seat:String,storage:URL?=nil)throws {
        for id in [company,seat] {
            guard id.utf8.count==40,id.allSatisfy(\.isHexDigit) else {throw WalletFailure.invalid}
        }
        let store:URL
        if let storage {store=storage}
        else {
            let app=try FileManager.default.url(for:.applicationSupportDirectory,in:.userDomainMask,appropriateFor:nil,create:true)
            store=app.appendingPathComponent("Workspace bOS Standalone/Wallets/"+BOSSite.shared.identifier,isDirectory:true)
        }
        context=Data(("device/"+company+"/"+seat).utf8)
        file=store.appendingPathComponent(Data(SHA256.hash(data:context)).walletHex+".sealed")
    }
    var exists:Bool {FileManager.default.fileExists(atPath:file.path)}
    private static func derive(_ password:String,_ salt:Data)throws->SymmetricKey {
        guard password.count>=14,password.utf8.count<=512,!password.contains("\0"),
              password.trimmingCharacters(in:.whitespacesAndNewlines)==password,Set(password).count>=6,
              salt.count==32 else {throw WalletFailure.key}
        var p=Data(password.precomposedStringWithCanonicalMapping.utf8)
        var derived=Data(count:32)
        let bytes=p.count
        defer {
            p.resetBytes(in:0..<p.count)
            derived.resetBytes(in:0..<derived.count)
        }
        let code=p.withUnsafeBytes {pw in
            salt.withUnsafeBytes {s in
                derived.withUnsafeMutableBytes {out in
                    CCKeyDerivationPBKDF(CCPBKDFAlgorithm(kCCPBKDF2),pw.baseAddress!.assumingMemoryBound(to:Int8.self),bytes,
                      s.baseAddress!.assumingMemoryBound(to:UInt8.self),salt.count,CCPseudoRandomAlgorithm(kCCPRFHmacAlgSHA256),
                      iterations,out.baseAddress!.assumingMemoryBound(to:UInt8.self),32)
                }
            }
        }
        guard code==0 else {throw WalletFailure.key}
        return SymmetricKey(data:derived)
    }
    private static func seal(_ clear:Data,_ password:String,_ aad:Data)throws->Data {
        guard clear.count==32 else {throw WalletFailure.invalid}
        let salt=try Data.walletRandom(32),header=magic+salt
        let key=try derive(password,salt)
        guard let bytes=try AES.GCM.seal(clear,using:key,authenticating:header+aad).combined else {throw WalletFailure.key}
        return header+bytes
    }
    private static func read(_ url:URL)throws->Data {
        guard url.isFileURL else {throw WalletFailure.backup}
        let info=try url.resourceValues(forKeys:[.fileSizeKey,.isSymbolicLinkKey,.isRegularFileKey])
        guard info.isRegularFile==true,info.isSymbolicLink != true,info.fileSize==size else {throw WalletFailure.backup}
        let blob=try Data(contentsOf:url)
        guard blob.count==size,blob.starts(with:magic) else {throw WalletFailure.backup}
        return blob
    }
    private static func open(_ blob:Data,_ password:String,_ aad:Data)throws->Data {
        guard blob.count==size else {throw WalletFailure.locked}
        let header=blob.prefix(magic.count+32)
        let key=try derive(password,Data(header.suffix(32)))
        let box=try AES.GCM.SealedBox(combined:blob.dropFirst(header.count))
        guard let clear=try? AES.GCM.open(box,using:key,authenticating:header+aad),clear.count==32 else {throw WalletFailure.locked}
        return clear
    }
    private static func store(_ data:Data,at url:URL)throws {
        guard data.count==size,url.isFileURL else {throw WalletFailure.backup}
        try data.write(to:url,options:.withoutOverwriting)
        try FileManager.default.setAttributes([.posixPermissions:0o600],ofItemAtPath:url.path)
        guard try read(url)==data else {throw WalletFailure.backup}
    }
    private func install(_ entropy:Data,_ password:String)throws->String {
        guard !exists else {throw WalletFailure.invalid}
        let name=try TronKeys(entropy:entropy).address(0)
        let folder=file.deletingLastPathComponent()
        try FileManager.default.createDirectory(at:folder,withIntermediateDirectories:true,attributes:[.posixPermissions:0o700])
        var url=folder,values=URLResourceValues()
        values.isExcludedFromBackup=true
        try? url.setResourceValues(values)
        let blob=try Self.seal(entropy,password,context)
        try Self.store(blob,at:file)
        return name
    }
    func create(password:String,backup:URL)throws->String {
        guard !exists else {throw WalletFailure.invalid}
        var entropy=try Data.walletRandom(32)
        defer {entropy.resetBytes(in:0..<entropy.count)}
        let protected=try Self.seal(entropy,password,Self.archive)
        try Self.store(protected,at:backup)
        var test=try Self.open(Self.read(backup),password,Self.archive)
        defer {test.resetBytes(in:0..<test.count)}
        guard entropy==test else {throw WalletFailure.backup}
        return try install(entropy,password)
    }
    func restore(password:String,backup:URL)throws->String {
        guard !exists else {throw WalletFailure.invalid}
        var secret=try Self.open(Self.read(backup),password,Self.archive)
        defer {secret.resetBytes(in:0..<secret.count)}
        return try install(secret,password)
    }
    func backup(password:String,to target:URL)throws {
        var secret=try Self.open(Self.read(file),password,context)
        defer {secret.resetBytes(in:0..<secret.count)}
        try Self.store(Self.seal(secret,password,Self.archive),at:target)
    }
    func withKeys<T>(_ password:String,work:(TronKeys)throws->T)throws->T {
        var secret=try Self.open(Self.read(file),password,context)
        defer {secret.resetBytes(in:0..<secret.count)}
        return try work(TronKeys(entropy:secret))
    }
}

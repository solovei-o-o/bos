import Foundation
import CryptoKit
import Security

enum WalletFailure: Error {
    case invalid, declined, locked, backup, mismatch, unavailable, key, order
}

extension Data {
    var walletHex: String {map{String(format:"%02x",$0)}.joined()}
    init(walletHex: String) throws {
        let b = Array(walletHex.utf8)
        guard b.count % 2 == 0, b.count <= 1024 else {throw WalletFailure.invalid}
        func value(_ n:UInt8)throws->UInt8 {
            switch n {
            case 48...57: return n-48
            case 97...102: return n-87
            default: throw WalletFailure.invalid
            }
        }
        self.init()
        for i in stride(from:0,to:b.count,by:2) {
            try append(value(b[i]) * 16 + value(b[i+1]))
        }
    }
    static func walletRandom(_ size:Int) throws -> Data {
        var b = Data(count:size)
        let code = b.withUnsafeMutableBytes {SecRandomCopyBytes(kSecRandomDefault, size, $0.baseAddress!)}
        guard code == errSecSuccess else {throw WalletFailure.key}
        return b
    }
}

// This type has no Codable, logging or browser bridge. Never return a private
// key or seed to a user script. Every Wallet Core handle has an explicit owner.
final class TronKeys {
    private let handle: OpaquePointer
    init(entropy:Data) throws {
        guard entropy.count == 32 else {throw WalletFailure.key}
        let seed = entropy.withUnsafeBytes {TWDataCreateWithBytes($0.baseAddress!.assumingMemoryBound(to:UInt8.self),entropy.count)}
        let blank = TWStringCreateWithUTF8Bytes("")
        defer {
            memset_s(TWDataBytes(seed),TWDataSize(seed),0,TWDataSize(seed))
            TWDataDelete(seed)
            TWStringDelete(blank)
        }
        guard let wallet=TWHDWalletCreateWithEntropy(seed,blank) else {throw WalletFailure.key}
        handle = wallet
    }
    deinit {TWHDWalletDelete(handle)}
    static func path(_ index:Int) -> String {"m/44'/195'/\(index)'/0/0"}
    private func withKey<T>(_ index:Int,_ f:(OpaquePointer)throws->T)throws->T {
        guard (0...99999).contains(index) else {throw WalletFailure.invalid}
        let path=TWStringCreateWithUTF8Bytes(Self.path(index))
        defer {TWStringDelete(path)}
        guard let key=TWHDWalletGetKey(handle,TWCoinTypeTron,path) else {throw WalletFailure.key}
        defer {TWPrivateKeyDelete(key)}
        return try f(key)
    }
    func address(_ index:Int)throws->String {
        try withKey(index){key in
            let value=TWCoinTypeDeriveAddress(TWCoinTypeTron,key)
            defer {TWStringDelete(value)}
            let result=String(cString:TWStringUTF8Bytes(value))
            _=try Self.checkedAddress(result)
            return result
        }
    }
    static func checkedAddress(_ address:String)throws->Data {
        guard address.utf8.count == 34, address.first=="T" else {throw WalletFailure.invalid}
        let text=TWStringCreateWithUTF8Bytes(address)
        defer {TWStringDelete(text)}
        guard let decoded=TWBase58Decode(text) else {throw WalletFailure.invalid}
        defer {TWDataDelete(decoded)}
        guard TWDataSize(decoded)==21,TWDataBytes(decoded)[0]==65 else {throw WalletFailure.invalid}
        let encoded=TWBase58Encode(decoded)
        defer {TWStringDelete(encoded)}
        guard address == String(cString:TWStringUTF8Bytes(encoded)) else {throw WalletFailure.invalid}
        return Data(bytes:TWDataBytes(decoded),count:21)
    }
    func prove(slot:Int,challenge:Registration,expected:String)throws->String {
        guard challenge.message==expected,expected.hasPrefix("Workspace bOS | Verify TRON address only\nNo transfer. No token allowance.\n"),
              expected.utf8.count<950 else {throw WalletFailure.invalid}
        return try withKey(slot){key in
            let message=TWStringCreateWithUTF8Bytes(expected)
            defer {TWStringDelete(message)}
            let sig=TWTronMessageSignerSignMessage(key,message)
            defer {TWStringDelete(sig)}
            let signature=String(cString:TWStringUTF8Bytes(sig))
            guard signature.utf8.count==130 else {throw WalletFailure.invalid}
            return signature
        }
    }
    func approve(_ data:TransferReview,slot:Int,now:Int64)throws->String {
        let digest=try data.digest(now:now)
        guard try address(slot)==data.sender else {throw WalletFailure.mismatch}
        return try withKey(slot){key in
            let message=digest.withUnsafeBytes {TWDataCreateWithBytes($0.baseAddress!.assumingMemoryBound(to:UInt8.self),digest.count)}
            defer {TWDataDelete(message)}
            guard let sig=TWPrivateKeySign(key,message,TWCurveSECP256k1) else {throw WalletFailure.invalid}
            defer {TWDataDelete(sig)}
            guard TWDataSize(sig)==65 else {throw WalletFailure.invalid}
            return Data(bytes:TWDataBytes(sig),count:65).walletHex
        }
    }
}

struct Registration:Decodable {
    let nonce:String
    let expires:Int64
    let message:String
    let token:String
    func expected(origin:String,workspace:String,address:String,family:String,index:Int,now:Int64)throws->String {
        guard UUID(uuidString:nonce) != nil, token.count==96, token.allSatisfy(\.isHexDigit),
              expires>=now,expires<=now+305_000 else {throw WalletFailure.invalid}
        let formatter=ISO8601DateFormatter()
        formatter.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
        let iso=formatter.string(from:Date(timeIntervalSince1970:Double(expires)/1000))
        return ["Workspace bOS | Verify TRON address only","No transfer. No token allowance.",origin,"Workspace "+workspace,
                "Address "+address,"Family "+family,"Path "+TronKeys.path(index),"Expires "+iso,"Nonce "+nonce,"Binding "+token].joined(separator:"\n")
    }
}

// Rebuild the exact smart contract bytes independently. No digest, ABI,
// arbitrary method, parameters, network or asset supplied by the web UI.
struct TransferReview:Decodable,Equatable {
    // The public USDT contract address for display and transaction validation.
    static let usdtContract="TR7NHqjeKQxGTCi8q8ZY4pL8otSzgjLj6t"
    let sender:String
    let recipient:String
    let amount:String
    let fee:Int64
    let block:String
    let timestamp:Int64
    let expiration:Int64
    let tx:String
    private func scalar(_ n:Int64)->Data {
        var value=n,out=Data()
        while value>=128 {out.append(UInt8(value%128)+128);value/=128}
        out.append(UInt8(value))
        return out
    }
    private func field(_ key:Int64,_ data:Data)->Data {scalar(8*key+2)+scalar(Int64(data.count))+data}
    private func field(_ key:Int64,_ value:Int64)->Data {scalar(8*key)+scalar(value)}
    func digest(now:Int64)throws->Data {
        guard let units=Int64(amount),units>0,amount.utf8.count<=18,String(units)==amount,
              fee>=1_000_000,fee<=100_000_000,block.count==64,tx.count==64,
              timestamp>0,timestamp<=now+5_000,expiration==timestamp+180_000,expiration>now+5_000,
              sender != recipient else {throw WalletFailure.invalid}
        let from=try TronKeys.checkedAddress(sender),destination=try TronKeys.checkedAddress(recipient)
        let contract=try TronKeys.checkedAddress(Self.usdtContract)
        var call=Data([0xa9,0x05,0x9c,0xbb])+Data(repeating:0,count:12)+destination.dropFirst()
        call.append(Data(repeating:0,count:24))
        withUnsafeBytes(of:units.bigEndian) {call.append(contentsOf:$0)}
        let trigger=field(1,from)+field(2,contract)+field(4,call)
        let params=field(1,Data("type.googleapis.com/protocol.TriggerSmartContract".utf8))+field(2,trigger)
        let invocation=field(1,Int64(31))+field(2,params)
        let ref=try Data(walletHex:block)
        var raw=field(1,ref[6..<8])+field(4,ref[8..<16])
        raw.append(field(8,expiration))
        raw.append(field(11,invocation))
        raw.append(field(14,timestamp))
        raw.append(field(18,fee))
        let hash=Data(SHA256.hash(data:raw))
        guard hash.walletHex==tx else {throw WalletFailure.mismatch}
        return hash
    }
}

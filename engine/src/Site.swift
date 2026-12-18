import Foundation
import CryptoKit
import WebKit
import Security

// Exactly one origin is active for the lifetime of the process. No alternate
// origin can inherit this credential store or trigger native approval sheets.
final class BOSSite: @unchecked Sendable {
    static let shared = BOSSite()
    private let guardLock = NSLock()
    private var selected: URL?
    private var fingerprint: String?
    static let loopback = URL(string: "https://localhost:8864")!
    static let profileOrigin = URL(string:"https://localhost:\(30000 + (getuid() % 10000))")!
    static func localURL(_ raw:String?) -> URL? {
        [loopback,profileOrigin].first { $0.absoluteString==raw }
    }
    // This route can only focus an existing window or bring up first run.
    static func isLaunch(_ urls:[URL]) -> Bool {
        urls.count==1 && urls[0].absoluteString=="bosworkspace://open"
    }
    var url: URL {guardLock.withLock {selected ?? Self.loopback}}
    var pin: String? {guardLock.withLock {fingerprint}}
    var authority: String {url.host! + (url.port.map { ":" + String($0) } ?? "")}
    var identifier: String {
        "bos-" + SHA256.hash(data: Data(url.absoluteString.utf8)).map {String(format:"%02x",$0)}.joined()
    }
    @discardableResult
    func set(_ address: URL, pin: String? = nil) -> Bool {
        guardLock.withLock {
            guard selected == nil else {return false}
            if let pin {
                guard Self.localURL(address.absoluteString) != nil,
                      pin.range(of:"^([0-9A-F]{2}:){31}[0-9A-F]{2}$",options:.regularExpression) != nil else {return false}
            } else if Self.company(address.absoluteString) != address {return false}
            selected=address
            fingerprint=pin
            return true
        }
    }
    static func company(_ value: String) -> URL? {
        var s = value.trimmingCharacters(in:.whitespacesAndNewlines).lowercased()
        if s.hasSuffix("/") {s.removeLast()}
        if !s.contains("://") {s="https://"+s}
        guard s.utf8.count<260,
              s.range(of:"^https://(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?[.])+[a-z]{2,63}$",options:.regularExpression) != nil,
              let u=URL(string:s), let host=u.host, host.count<=253, "https://"+host==s, !host.hasSuffix(".localhost") else {return nil}
        return u
    }
    static func accepts(port:Int) -> Bool {
        if let actual=shared.url.port {return actual==port}
        return port==0 || port==443
    }
    static func handle(_ challenge: URLAuthenticationChallenge,
                       done:@escaping (URLSession.AuthChallengeDisposition,URLCredential?) -> Void) {
        let local=localURL(shared.url.absoluteString)
        handle(challenge,pin:local==nil ? nil:shared.pin,port:local?.port ?? 0,done:done)
    }
    static func handle(_ challenge:URLAuthenticationChallenge,pin:String?,port:Int,
                       done:@escaping (URLSession.AuthChallengeDisposition,URLCredential?) -> Void) {
        let space=challenge.protectionSpace
        #if BOS_TEST
        print("TLS",space.host=="localhost",space.port,space.protocol ?? "-",challenge.previousFailureCount)
        #endif
        guard space.authenticationMethod==NSURLAuthenticationMethodServerTrust else {done(.performDefaultHandling,nil);return}
        guard space.host=="localhost" else {done(.performDefaultHandling,nil);return}
        guard let expected=pin,space.port==port,space.protocol=="https",
              let trust=space.serverTrust, challenge.previousFailureCount==0,
              let chain=SecTrustCopyCertificateChain(trust) as? [SecCertificate],let leaf=chain.first else {
            done(.cancelAuthenticationChallenge,nil);return
        }
        let digest=SHA256.hash(data:SecCertificateCopyData(leaf) as Data).map {String(format:"%02X",$0)}.joined(separator:":")
        #if BOS_TEST
        print("TLS pin",digest==expected)
        #endif
        guard digest==expected, SecTrustSetAnchorCertificates(trust,[leaf] as CFArray)==errSecSuccess,
              SecTrustSetAnchorCertificatesOnly(trust,true)==errSecSuccess,SecTrustEvaluateWithError(trust,nil) else {
            done(.cancelAuthenticationChallenge,nil);return
        }
        done(.useCredential,URLCredential(trust:trust))
    }
}
#if !BOS_SHOWCASE
extension WindowBridge {
    func webView(_ webView:WKWebView,didReceive challenge:URLAuthenticationChallenge,
                 completionHandler:@escaping (URLSession.AuthChallengeDisposition, URLCredential?)->Void){
        BOSSite.handle(challenge,done:completionHandler)
    }
}
#endif

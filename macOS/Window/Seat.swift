import Foundation
import WebKit

@MainActor
protocol SeatTransport: AnyObject {
    var source: String { get }
    func status() async throws -> PairStatus
    func post(_ body: [String: Any]) async throws -> Event
    func current() async -> Bool
    func stop()
}

// Only this app's own host-only login, scoped to the selected window. Nothing
// is read from Safari, Chrome, an SSO window, or an external company account.
@MainActor
final class Seat: SeatTransport {
    private let store: WKHTTPCookieStore
    private let client = NoRedirect.ephemeral()
    private let origin: URL
    private let tab: String
    private let proof: String
    var source: String { BOSSite.shared.identifier }
    private var active = true

    static func selector(_ value: String) -> Bool {
        value == "default" || value.range(of: "^[a-f0-9]{32}$", options: .regularExpression) != nil
    }
    private static func verified(_ cookie: HTTPCookie, on host: String, tab: String) -> Bool {
        let name = "__Host-leadgen_session" + (tab == "default" ? "" : "-" + tab)
        return cookie.name == name && cookie.domain == host && cookie.path == "/" && cookie.isHTTPOnly &&
            cookie.isSecure && (cookie.expiresDate ?? .distantFuture) > Date() &&
            cookie.value.range(of: "^(?:sso[.])?[a-f0-9]{64}$", options: .regularExpression) != nil
    }
    private static func credential(_ store: WKHTTPCookieStore, _ host: String, _ tab: String) async -> String? {
        let cookies = await store.allCookies().filter { verified($0, on: host, tab: tab) }
        guard cookies.count == 1, let only = cookies.first else { return nil }
        return only.name + "=" + only.value
    }

    init(_ store: WKHTTPCookieStore, origin: URL, tab: String) async throws {
        guard AstraAddress.inside(origin), let host = origin.host, origin == BOSSite.shared.url,
              Seat.selector(tab), let cookie = await Seat.credential(store, host, tab) else {throw LinkError.auth}
        self.store = store
        self.origin = origin
        self.tab = tab
        self.proof = cookie
    }
    func current() async -> Bool {
        guard active, let host = origin.host else {return false}
        let value = await Seat.credential(store, host, tab)
        return active && value == proof
    }
    func stop() {
        active = false
        client.invalidateAndCancel()
    }
    private enum Route:Equatable {case assistant, accounts, payments, desk(NativeRoute)}
    func native<T:Decodable>(_ route:NativeRoute,_ body:[String:Any]? = nil) async throws -> T {
        try await perform(body,.desk(route))
    }
    private func perform<T: Decodable>(_ payload: [String: Any]?, _ route: Route = .assistant) async throws -> T {
        guard await current() else { throw LinkError.auth }
        try Task.checkCancellation()
        let path:String
        switch route {
        case .assistant: path=AstraAddress.status+(payload == nil ? "?view=link":"")
        case .accounts: path="/api/team/treasury"
        case .payments: path="/api/team/payment-orders"
        case .desk(let route):path=try route.path()
        }
        guard let url = URL(string: origin.absoluteString + path),
              url.host == origin.host, AstraAddress.inside(url) else { throw LinkError.invalid }
        var req = URLRequest(url: url, timeoutInterval: 22)
        req.httpShouldHandleCookies = false
        req.setValue(proof, forHTTPHeaderField: "Cookie")
        req.setValue(origin.absoluteString, forHTTPHeaderField: "Origin")
        req.setValue("same-origin", forHTTPHeaderField: "Sec-Fetch-Site")
        req.setValue(tab, forHTTPHeaderField: "X-CRM-Tab")
        req.setValue("application/json", forHTTPHeaderField: "Accept")
        req.setValue(AstraAddress.marker, forHTTPHeaderField: "User-Agent")
        if let payload {
            req.httpMethod = "POST"
            req.setValue("application/json", forHTTPHeaderField: "Content-Type")
            req.httpBody = try JSONSerialization.data(withJSONObject: payload)
        }
        let (bytes, result) = try await client.data(for: req)
        guard await current(), result.url == url else { throw LinkError.auth }
        try Task.checkCancellation()
        switch (result as? HTTPURLResponse)?.statusCode {
        case 200: break
        case 401: throw LinkError.auth
        case 403, 409: throw LinkError.changed
        default: throw LinkError.offline
        }
        let size:Int
        if case .desk = route {size=2_200_000} else {size=route == .assistant ? 30000:320000}
        guard bytes.count <= size, result.mimeType == "application/json" else { throw LinkError.invalid }
        return try JSONDecoder().decode(T.self, from: bytes)
    }
    var addressOrigin:String {origin.absoluteString}
    func accounts()async throws->TreasuryIndex {try await perform(nil,.accounts)}
    func paymentList()async throws->[WalletInstruction] {
        let result:PaymentIndex=try await perform(nil,.payments)
        return result.orders
    }
    func registration(_ details:WalletDetails)async throws->Registration {
        try await perform(["action":"challenge","details":details.params],.accounts)
    }
    func link(_ details:WalletDetails,_ c:Registration,_ proof:String,_ counter:String?)async throws {
        var action:[String:Any]=["action":"link","details":details.params,"nonce":c.nonce,"token":c.token,
                                "expires":c.expires,"signature":proof]
        if let counter {action["rootSignature"]=counter}
        let _:LinkedWallet=try await perform(action,.accounts)
    }
    func price(_ value:WalletInstruction)async throws->WalletInstruction {
        let _:OrderAck=try await perform(["action":"quote","id":value.id,"revision":value.revision,
                                       "nonce":UUID().uuidString.lowercased()],.payments)
        guard let result=try await paymentList().first(where:{$0.id==value.id}),result.revision==value.revision+1,
              result.wallet==value.wallet,result.request==value.request,result.sender==value.sender,
              result.recipient==value.recipient,result.amount==value.amount,result.fee==value.fee else {throw WalletFailure.mismatch}
        return result
    }
    func transmit(_ value:WalletInstruction,signature:String)async throws {
        guard let quote=value.quote,value.state=="quoted",value.canSign else {throw WalletFailure.order}
        let result:OrderAck=try await perform(["action":"broadcast","id":value.id,"revision":value.revision,
                "nonce":UUID().uuidString.lowercased(),"signature":signature,"checked":true,"tx":quote.tx],.payments)
        guard result.ok else {throw WalletFailure.unavailable}
    }
    func status() async throws -> PairStatus { try await perform(nil) }
    func post(_ body: [String: Any]) async throws -> Event { try await perform(body) }
}

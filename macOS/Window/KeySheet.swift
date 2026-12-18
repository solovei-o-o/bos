import AppKit
import AuthenticationServices
import WebKit

// Ad-hoc builds have no associated-domains entitlement. Authenticate with
// the system's web sheet on the same origin. Only a single, encrypted result
// may be passed back to the document that originated the request.
extension WindowBridge {
    private func replyWithKey(_ encrypted: String = "", to current: UUID) {
        guard requestID == current, web.url?.host == origin.host, AstraAddress.inside(web.url) else {return}
        Task { @MainActor [weak self] in
            guard let self, self.requestID == current, self.web.url?.host == self.origin.host else {return}
            _ = try? await self.web.callAsyncJavaScript(
                "window.dispatchEvent(new CustomEvent('ym:key-result',{detail:packet}))",
                arguments: ["packet":encrypted], in:nil, contentWorld:.page)
        }
    }

    func keySheet(_ url: URL) {
        let current=requestID
        guard systemPrompt == nil, AstraAddress.inside(url), url.host == origin.host, url.path == "/app-key",
              url.query == nil, let fragment=url.fragment,
              fragment.range(of:"^(en|uk|ru|he)[.]ym1[.][a-zA-Z0-9_-]{48,38000}$",options:.regularExpression) != nil,
              var sheet=URLComponents(url:origin,resolvingAgainstBaseURL:false) else {
            replyWithKey(to: current)
            return
        }
        sheet.path="/crm"
        sheet.query="app-key"
        sheet.fragment=fragment
        guard let target=sheet.url else {replyWithKey(to:current);return}
        present(target,key:true) { [weak self] value in
            guard let self,current == self.requestID else {return}
            guard let value, value.scheme == AstraAddress.callback, value.host == "key",
                  value.user == nil, value.password == nil, value.port == nil, value.query == nil,
                  value.path == "/finish", let result=value.fragment,
                  result.range(of:"^[a-zA-Z0-9_-]{16}[.][a-zA-Z0-9_-]{64,48000}$",options:.regularExpression) != nil else {
                self.replyWithKey(to:current)
                return
            }
            self.replyWithKey(result,to:current)
        }
    }
}

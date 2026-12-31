import AppKit
import AuthenticationServices
import WebKit

extension WindowBridge: WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {
    private func resumeLogin() {
        guard !authenticated else {toast(.signIn);return}
        // The web form is intentionally disabled during a redirect. When
        // macOS cancels it, re-enable a fresh login and forget its fallback
        // marker. Never reload a signed-in page that may have edits.
        let page = requestID
        Task { [weak self] in
            guard let self, page == requestID, systemPrompt == nil, !authenticated, !offline else {return}
            _ = try? await web.callAsyncJavaScript(
                "try {sessionStorage.removeItem('ym.signin.attempt')} catch {}",
                arguments:[:],in:nil,contentWorld:.defaultClient)
            guard page == requestID, systemPrompt == nil, !authenticated, !offline else {return}
            showHome()
        }
    }
    private func login(_ url: URL) {
        guard systemPrompt == nil else {return}
        guard let site = web.url, site.host == origin.host, AstraAddress.inside(site),
              AstraAddress.inside(url), url.host == origin.host, url.path == "/app-login", url.fragment == nil,
              url.absoluteString.utf8.count <= 10000,
              let params = URLComponents(url: url, resolvingAgainstBaseURL:false)?.queryItems,
              params.count == 1, params.first?.name == "ticket", let ticket = params.first?.value,
              ticket.range(of:"^[a-zA-Z0-9_-]{64,8500}$",options:.regularExpression) != nil else {
            resumeLogin()
            return
        }
        let page = requestID
        present(url,key:false) { [weak self] value in
            guard let self, page == self.requestID else {return}
            guard let value, let dest = AstraAddress.bridge(value,origin:self.origin) else {self.resumeLogin();return}
            self.web.load(URLRequest(url:dest,cachePolicy:.reloadIgnoringLocalCacheData,timeoutInterval:40))
        }
    }
    func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        guard let address = action.request.url else {decisionHandler(.cancel);return}
        let inside = AstraAddress.inside(address) && address.host == origin.host
        let initiator = trusted(action.sourceFrame)
        if address.scheme == "about" && address.absoluteString == "about:blank" && action.targetFrame?.isMainFrame == false {
            decisionHandler(.allow);return
        }
        if inside && address.path == "/app-google" {
            decisionHandler(.cancel)
            // Navigating this link can only show the blank native sheet.
            // All account checks and reads require separate native clicks.
            if initiator && authenticated && address.query == nil && address.fragment == nil &&
               action.targetFrame?.isMainFrame == true && action.navigationType == .linkActivated &&
               action.request.httpMethod == "GET" && !frontierSetup && !wallet && !models {
                open(.mail)
            }
            return
        }
        if inside && address.path == "/app-key" {
            decisionHandler(.cancel)
            if initiator && action.targetFrame?.isMainFrame == true && action.request.httpMethod == "GET" {keySheet(address)}
            return
        }
        if inside && address.path == "/app-login" {
            decisionHandler(.cancel)
            if initiator && action.targetFrame?.isMainFrame == true && action.request.httpMethod == "GET" {login(address)}
            return
        }
        if action.shouldPerformDownload && initiator && authenticated &&
            (inside || address.absoluteString.hasPrefix("blob:" + origin.absoluteString + "/")) {
            decisionHandler(.download);return
        }
        if inside {
            if action.targetFrame == nil {
                decisionHandler(.cancel)
                if initiator && action.targetFrame?.isMainFrame == true && action.request.httpMethod == "GET" {web.load(action.request)}
            } else {decisionHandler(.allow)}
            return
        }
        if initiator, authenticated, address.scheme == "https", let host = address.host, !host.isEmpty,
           address.user == nil, address.password == nil, address.port == nil || address.port == 443,
           action.navigationType == .linkActivated, action.request.httpMethod == "GET" {
            reading = address
        }
        decisionHandler(.cancel)
    }
    func webView(_ webView: WKWebView, decidePolicyFor response: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        guard response.isForMainFrame else {decisionHandler(.allow);return}
        let address = response.response.url
        if address?.absoluteString.hasPrefix("blob:" + origin.absoluteString + "/") == true, authenticated {
            decisionHandler(.download);return
        }
        guard AstraAddress.inside(address), address?.host == origin.host else {decisionHandler(.cancel);return}
        if let http = response.response as? HTTPURLResponse {
            if http.statusCode >= 400 {
                decisionHandler(.cancel)
                if http.statusCode == 401 || http.statusCode == 403 {
                    reset()
                    toast(.signIn)
                    showHome()
                } else {lost()}
                return
            }
            if authenticated && (http.value(forHTTPHeaderField:"Content-Disposition")?.lowercased().contains("attachment") == true
                || !response.canShowMIMEType) {decisionHandler(.download);return}
        }
        decisionHandler(.allow)
    }
    func webView(_ webView: WKWebView, didStartProvisionalNavigation navigation: WKNavigation!) {loading = true}
    func webView(_ webView: WKWebView, didCommit navigation: WKNavigation!) {reset()}
    func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
        offline = false
        loading = false
        if AstraAddress.inside(webView.url), webView.url?.host == origin.host { markGood() }
    }
    private func lost() {
        reset()
        offline = true
        loading = false
    }
    private func failure(_ error: Error) {
        loading = false
        let err = error as NSError
        if err.code == NSURLErrorCancelled || (err.domain == "WebKitErrorDomain" && err.code == 102) {return}
        lost()
    }
    func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) {
        failure(error)
    }
    func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) {failure(error)}
    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {lost()}

    // Keep the website's confirmation boundary in the native window.
    private func confirm(_ message: String, _ frame: WKFrameInfo, cancellable: Bool, done: @escaping (Bool) -> Void) {
        guard trusted(frame), let window = web.window, window.isVisible, window.attachedSheet == nil else {done(false);return}
        let tick = requestID
        let alert = NSAlert()
        alert.messageText = "Workspace bOS"
        alert.informativeText = String(message.prefix(2000))
        alert.addButton(withTitle:"OK")
        if cancellable {alert.addButton(withTitle:words.cancel).keyEquivalent = "\u{1b}"}
        alert.beginSheetModal(for:window) { [weak self] answer in
            done(answer == .alertFirstButtonReturn && self?.requestID == tick)
        }
    }
    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        confirm(message,frame,cancellable:true,done:completionHandler)
    }
    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        confirm(message,frame,cancellable:false) {_ in completionHandler()}
    }
    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String, defaultText: String?,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (String?) -> Void) {
        guard trusted(frame), let window = web.window, window.isVisible, window.attachedSheet == nil else {completionHandler(nil);return}
        let id = requestID
        let alert = NSAlert(), text = NSTextField(string:String((defaultText ?? "").prefix(512)))
        alert.messageText = "Workspace bOS"
        alert.informativeText = String(prompt.prefix(1000))
        alert.addButton(withTitle:"OK")
        alert.addButton(withTitle:words.cancel).keyEquivalent = "\u{1b}"
        text.frame = NSRect(x:0,y:0,width:320,height:26)
        alert.accessoryView = text
        alert.window.initialFirstResponder = text
        alert.beginSheetModal(for: window) { [weak self] answer in
            completionHandler(answer == .alertFirstButtonReturn && self?.requestID == id ? text.stringValue : nil)
        }
    }
    func webView(_ webView: WKWebView, requestMediaCapturePermissionFor site: WKSecurityOrigin,
                 initiatedByFrame frame: WKFrameInfo, type: WKMediaCaptureType,
                 decisionHandler: @escaping (WKPermissionDecision) -> Void) {
        let allowed = site.protocol == "https" && site.host == origin.host && BOSSite.accepts(port: site.port)
        let parts = web.url.flatMap { URLComponents(url: $0, resolvingAgainstBaseURL: false) }
        let service = parts?.path == "/crm" && parts?.queryItems?.first(where: {$0.name == "view"})?.value == "service"
        let permitted = type == .microphone || (service && (type == .camera || type == .cameraAndMicrophone))
        decisionHandler(allowed && authenticated && trusted(frame) && permitted && web.window?.isKeyWindow == true ? .prompt : .deny)
    }
    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        guard trusted(frame), authenticated, let window = web.window, !parameters.allowsDirectories,
              window.attachedSheet == nil, window.isVisible else {completionHandler(nil);return}
        let id = requestID
        let open = NSOpenPanel()
        open.canChooseDirectories = false
        open.canChooseFiles = true
        open.allowsMultipleSelection = parameters.allowsMultipleSelection
        open.beginSheetModal(for:window) { [weak self] answer in
            completionHandler(answer == .OK && self?.requestID == id ? open.urls : nil)
        }
    }
    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {download.delegate = self}
    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {download.delegate = self}
    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename filename: String,
                  completionHandler: @escaping (URL?) -> Void) {
        guard authenticated, let window = web.window, window.isVisible, window.attachedSheet == nil,
              let url = response.url, (AstraAddress.inside(url) && url.host == origin.host) ||
                url.absoluteString.hasPrefix("blob:" + origin.absoluteString + "/") else {completionHandler(nil);return}
        let token = requestID, panel = NSSavePanel()
        panel.nameFieldStringValue = String((filename as NSString).lastPathComponent.prefix(220))
        panel.canCreateDirectories = true
        panel.beginSheetModal(for:window) { [weak self] answer in
            guard answer == .OK, let self, self.requestID == token, let path = panel.url,
                  !FileManager.default.fileExists(atPath:path.path) else {
                if answer == .OK {self?.toast(.download)}
                completionHandler(nil)
                return
            }
            self.downloads[ObjectIdentifier(download)] = path
            completionHandler(path)
        }
    }
    func download(_ download: WKDownload, willPerformHTTPRedirection response: HTTPURLResponse,
                  newRequest request: URLRequest, decisionHandler: @escaping (WKDownload.RedirectPolicy) -> Void) {
        decisionHandler(AstraAddress.inside(request.url) && request.url?.host == origin.host ? .allow : .cancel)
    }
    func downloadDidFinish(_ download: WKDownload) {
        if let file = downloads.removeValue(forKey:ObjectIdentifier(download)) {NSWorkspace.shared.noteFileSystemChanged(file.path)}
    }
    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        if downloads.removeValue(forKey:ObjectIdentifier(download)) != nil {toast(.download)}
    }
}

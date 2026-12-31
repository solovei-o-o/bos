import Foundation
import Security

// This is only reachable from a native AppKit menu and a physical button
// in a sheet. No part of the command comes from the web view or a message.
enum FrontierClient: String, CaseIterable, Identifiable, Sendable {
    case codex, claude
    var id: String {rawValue}
    var name: String {self == .codex ? "ChatGPT · Codex" : "Claude Code"}
}
enum FrontierLink: Equatable, Sendable { case missing, ready, linked, other, modified, timeout }
struct FrontierInstaller: Sendable {
    static let name = "bos-company"
    private var endpoint: [String] { [BOSSite.shared.url.absoluteString,BOSSite.shared.pin ?? "public"] }
    let home: URL
    let bundle: URL
    let claude: [String]
    // New employee profiles may have a per-user copy of ChatGPT.
    #if BOS_TEST
    // The signing integration test always launches the newly staged CLI
    // against an explicit disposable config root, even on a developer Mac.
    private var testBinary:URL?
    #endif
    private var codex: String {
        #if BOS_TEST
        if let testBinary {return testBinary.path}
        #endif
        let path = "Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
        let shared = "/" + path
        return FileManager.default.fileExists(atPath:shared) ? shared : home.appendingPathComponent(path).path
    }
    private var node: String {bundle.appendingPathComponent("Contents/Helpers/node").path}
    private var script: String {bundle.appendingPathComponent("Contents/Resources/frontier-mcp.mjs").path}

    init() {
        home = FileManager.default.homeDirectoryForCurrentUser
        bundle = Bundle.main.bundleURL
        claude = [home.appendingPathComponent(".local/bin/claude").path,
                  "/opt/homebrew/bin/claude","/usr/local/bin/claude"]
    }
    #if BOS_TEST
    init(home: URL, bundle: URL, cli: URL) {
        self.home = home; self.bundle = bundle; self.claude = [cli.path]
        testBinary=cli
    }
    #endif

    // Validate the vendor's designated code signature, not just a filename.
    private func verified(_ url: URL, _ client: FrontierClient) -> Bool {
        let team = client == .codex ? "2DC432GLL2" : "Q6L2SF6YDW"
        let id = client == .codex ? "codex" : "com.anthropic.claude-code"
        var code: SecStaticCode?
        var req: SecRequirement?
        let match = "anchor apple generic and certificate leaf[subject.OU] = \"\(team)\" and identifier \"\(id)\""
        return SecStaticCodeCreateWithPath(url as CFURL, [], &code) == errSecSuccess &&
            SecRequirementCreateWithString(match as CFString, [], &req) == errSecSuccess &&
            code != nil && req != nil && SecStaticCodeCheckValidity(code!, [], req) == errSecSuccess
    }
    func signedWorkCLI() -> String? {
        let file=URL(fileURLWithPath:codex).resolvingSymlinksInPath()
        guard file.path == codex, verified(file,.codex) else {return nil}
        return file.path
    }
    private enum Operation { case inspect, add, remove }
    private func execute(_ client: FrontierClient,_ op: Operation) -> (Int32,String)? {
        let manager = FileManager.default
        let candidates = client == .codex ? [codex] : claude
        guard let found = candidates.first(where: {manager.isExecutableFile(atPath:$0)}) else {return nil}
        let url = URL(fileURLWithPath:found).resolvingSymlinksInPath()
        guard verified(url,client),manager.isExecutableFile(atPath:node),manager.fileExists(atPath:script),
              !node.contains("\n"),!script.contains("\n") else {return (-3,"")}
        let p = Process(),out = Pipe()
        p.executableURL = url
        p.standardInput = FileHandle.nullDevice
        p.standardOutput = out
        p.standardError = out
        p.currentDirectoryURL = manager.temporaryDirectory
        p.environment = ["HOME":home.path,"LANG":"en_US.UTF-8","PATH":"/usr/bin:/bin",
                         "CLAUDE_CONFIG_DIR":home.appendingPathComponent(".claude").path,
                         "DISABLE_AUTOUPDATER":"1","CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC":"1"]
        #if BOS_TEST
        guard testBinary != nil,home.lastPathComponent.hasPrefix("bos-desktop-"),
              home.path != FileManager.default.homeDirectoryForCurrentUser.path else {return (-3,"")}
        p.environment?["CODEX_HOME"]=home.appending(path:".codex").path
        p.environment?["XDG_CONFIG_HOME"]=home.appending(path:".config").path
        p.environment?["XDG_CACHE_HOME"]=home.appending(path:".cache").path
        #endif
        let options = client == .claude ? ["--scope","user"] : []
        switch op {
        case .inspect:p.arguments = ["mcp","get",Self.name] + (client == .codex ? ["--json"] : [])
        case .add:
            let transport = client == .claude ? ["--transport","stdio"] : []
            p.arguments = ["mcp","add"] + options + transport + [Self.name,"--",node,script,client.rawValue] + endpoint
        case .remove:p.arguments = ["mcp","remove"] + options + [Self.name]
        }
        do {try p.run()} catch {return (-3,"")}
        let timeout = DispatchWorkItem {if p.isRunning {p.terminate()}}
        DispatchQueue.global().asyncAfter(deadline:.now()+12,execute:timeout)
        defer {
            timeout.cancel()
            try? out.fileHandleForReading.close()
            if p.isRunning {p.terminate()}
        }
        var data = Data()
        do {
            while let part = try out.fileHandleForReading.read(upToCount:8192), !part.isEmpty {
                guard data.count + part.count <= 65536 else {return (-2,"")}
                data += part
            }
        } catch {return (-2,"")}
        p.waitUntilExit()
        return (p.terminationStatus,String(decoding:data,as:UTF8.self))
    }
    func state(_ client: FrontierClient) -> FrontierLink {
        guard let (exit,text) = execute(client,.inspect) else {return .missing}
        if exit == -3 {return .modified}
        if exit != 0 {
            return text.contains("No MCP server named") && text.contains(Self.name) ? .ready : .timeout
        }
        if client == .codex {
            guard let root = try? JSONSerialization.jsonObject(with:Data(text.utf8)) as? [String:Any],
                  root["name"] as? String == Self.name, root["enabled"] as? Bool == true,
                  let t = root["transport"] as? [String:Any],t["type"] as? String == "stdio",
                  t["command"] as? String == node,t["args"] as? [String] == [script,client.rawValue] + endpoint
            else {return .other}
        } else {
            let lines = text.components(separatedBy:.newlines).map{$0.trimmingCharacters(in:.whitespaces)}
            guard lines.contains("Command: " + node),lines.contains("Args: " + script + " claude " + endpoint.joined(separator:" ")),
                  lines.contains(where:{$0.hasPrefix("Scope: User config")}) else {return .other}
        }
        return .linked
    }
    func change(_ client: FrontierClient, connect: Bool) -> FrontierLink {
        let before = state(client)
        guard before == (connect ? .ready : .linked) else {return before}
        guard let (exit,_) = execute(client,connect ? .add : .remove), exit == 0 else {return .timeout}
        return state(client)
    }
}

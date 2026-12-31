import Foundation

// There is no interpreter or generic tool bridge exposed to JavaScript.
// The helper is a resource of this bundle, invoked once for a validated request.
private final class Child: @unchecked Sendable {
    private let lock = NSLock()
    private var process: Process?
    private var cancelled = false

    func stop() {
        lock.lock()
        cancelled = true
        let active = process
        lock.unlock()
        if let active, active.isRunning { active.terminate() }
    }

    func run(_ message: Data) throws -> LocalAnswer {
        let value: LocalAnswer = try request(message, helper:"paired")
        guard value.error == nil else { throw LinkError.unavailable }
        return value
    }

    func request<T: Decodable>(_ message: Data, helper:String) throws -> T {
        guard ["paired","display"].contains(helper) else {throw LinkError.invalid}
        guard let dir = Bundle.main.executableURL?.deletingLastPathComponent().deletingLastPathComponent(),
              let js = Bundle.main.url(forResource: helper, withExtension: "mjs") else { throw LinkError.unavailable }
        let runtime = dir.appending(path: "Helpers/node")
        let command = Process(), pipe = Pipe(), out = Pipe()
        command.executableURL = runtime
        command.standardInput = pipe
        command.standardOutput = out
        command.standardError = FileHandle.nullDevice
        command.arguments = [js.resolvingSymlinksInPath().path, "--" + helper]
        command.currentDirectoryURL = FileManager.default.temporaryDirectory
        command.environment = ["HOME": NSHomeDirectory(), "USER": NSUserName(), "LANG": "en_US.UTF-8",
                               "PATH": "/usr/bin:/bin:/usr/sbin:/sbin", "TMPDIR": NSTemporaryDirectory()]
        try lock.withLock {
            guard !cancelled else { throw LinkError.stopped }
            try command.run()
            process = command
        }
        defer {
            try? pipe.fileHandleForWriting.close()
            try? out.fileHandleForReading.close()
            if command.isRunning { command.terminate() }
            lock.withLock { process = nil }
        }
        try pipe.fileHandleForWriting.write(contentsOf: message + Data([10]))
        try pipe.fileHandleForWriting.close()
        var payload = Data()
        while let part = try out.fileHandleForReading.read(upToCount: 65536), !part.isEmpty {
            guard payload.count + part.count <= 1_600_000 else { throw LinkError.invalid }
            payload += part
        }
        command.waitUntilExit()
        guard !lock.withLock({cancelled}) else { throw LinkError.stopped }
        guard !payload.isEmpty, let value = try? JSONDecoder().decode(T.self, from: payload) else {throw LinkError.unavailable}
        guard command.terminationStatus == 0 else { throw LinkError.unavailable }
        return value
    }
}

protocol Adviser {
    func status(history: Bool) async throws -> LocalAnswer
    func submit(_ job: Turn, seat: String, model: String?) async throws -> LocalAnswer
}

final class PrivateAdviser: Adviser, @unchecked Sendable {
    var workProfile:String? {gate.withLock {account}}
    private var account: String?
    private let gate = NSLock()
    func status(history: Bool) async throws -> LocalAnswer {
        guard !history else {throw LinkError.invalid}
        let answer=try await invoke(["kind":"status"])
        guard let key=answer.fingerprint,AstraAddress.validSeat(key) else {throw LinkError.auth}
        try gate.withLock {
            if let previous=account, previous != key {throw LinkError.changed}
            account=key
        }
        return answer
    }

    func submit(_ job: Turn, seat: String, model: String?) async throws -> LocalAnswer {
        guard job.isValid, AstraAddress.validSeat(seat) else { throw LinkError.invalid }
        if job.engine == "claude" {
            guard let model, model.range(of: "^claude-[a-z0-9-]{3,60}$", options: .regularExpression) != nil else {
                throw LinkError.invalid
            }
            return try await ClaudeClient.ask(job, seat: seat, model: model)
        }
        guard let pin=gate.withLock({account}) else {throw LinkError.auth}
        var message=["fingerprint":pin,"kind":job.engine,"id":job.id,"prompt":job.prompt,"context":job.context]
        message["persistent"]=job.persistent
        return try await invoke(message)
    }

    static func readDisplay(_ fields:[String:String]) async throws -> DisplayResult {
        let child = Child(), payload = try JSONEncoder().encode(fields)
        return try await withTaskCancellationHandler {
            try Task.checkCancellation()
            let result: DisplayResult = try await Task.detached(priority:.utility) {try child.request(payload,helper:"display")}.value
            try Task.checkCancellation()
            return result
        } onCancel: { child.stop() }
    }

    private func invoke(_ fields: [String: String]) async throws -> LocalAnswer {
        let child = Child(), payload = try JSONEncoder().encode(fields)
        return try await withTaskCancellationHandler {
            try Task.checkCancellation()
            let result = try await Task.detached(priority: .utility) { try child.run(payload) }.value
            try Task.checkCancellation()
            return result
        } onCancel: { child.stop() }
    }
}

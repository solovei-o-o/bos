import Foundation
import SwiftUI
import CryptoKit

@MainActor
final class Station: ObservableObject {
    enum Notice { case signedOut, probing, online, available, notHere, paused, unavailable, network, key, stopped }
    @Published private(set) var notice = Notice.signedOut
    @Published private(set) var owner = false
    @Published private(set) var restricted = false
    private var pinned = false
    @Published private(set) var ready = false
    @Published private(set) var seatID = ""
    @Published private(set) var codex = ""
    private var persistentSupported=false
    @Published private(set) var claude = ""
    @Published private(set) var engines: [String] = []
    @Published private(set) var working: String?
    @Published private(set) var workLink: String?
    private let mirror: WorkExchange?
    private var relaying = false
    private var receipts = [String:Int64]()
    private func stopMirror() {
        mirror?.close()
        relaying=false;workLink=nil;receipts.removeAll()
    }
    @Published private(set) var busy = false
    @Published private(set) var privateLog: [TranscriptEntry]?
    var changed: () -> Void = {}
    var verified: (SeatTransport) -> Void = {_ in}
    var expired: () -> Void = {}
    var online: Bool { credentials != nil }
    private let adviser: Adviser
    private let preferences: UserDefaults
    private var transport: SeatTransport?
    private var credentials: Credentials?
    private var epoch = UUID()
    private var activeID: String?
    private var timer: Task<Void, Never>?
    private var execution: Task<Void, Never>?
    private var details: Task<Void, Never>?
    private var checking = false
    private var scopedID = ""
    private var remoteDevice: String?
    private var localAccount: String {
        SHA256.hash(data: Data(scopedID.utf8)).map {String(format:"%02x",$0)}.joined()
    }
    private var key: String { "link.v1." + scopedID }

    init(_ adviser: Adviser = PrivateAdviser(), defaults: UserDefaults = .standard, exchange:WorkExchange? = nil) {
        self.mirror = exchange ?? (adviser as? PrivateAdviser).map(OwnerMirror.init)
        self.adviser = adviser
        self.preferences = defaults
    }
    private func cancelTurn() {
        execution?.cancel()
        execution = nil
        activeID = nil
        working = nil
    }
    func end() {
        epoch = UUID()
        stopMirror()
        transport?.stop()
        timer?.cancel()
        details?.cancel()
        cancelTurn()
        transport = nil
        credentials = nil
        ready = false
        owner = false
        pinned = false
        restricted = false
        privateLog = nil
        notice = .signedOut
        engines = []
        codex = ""
        claude = ""
        seatID = ""
        scopedID = ""
        busy = false
        checking = false
        remoteDevice = nil
    }

    private func invalidated() {
        end()
        expired()
    }

    func open(_ source: SeatTransport) async {
        end()
        transport = source
        await probe(initial: true)
    }

    // Probe the signed local account without registering a device. Each
    // workspace seat explicitly connects its own Mac for this session.
    func probe(initial: Bool = false) async {
        guard let source = transport, !busy, working == nil, !checking else { return }
        let pass = epoch
        busy = true
        notice = .probing
        privateLog = nil
        defer { if pass == epoch { busy = false } }
        do {
            let profile = try await source.status()
            guard pass == epoch else {return}
            guard AstraAddress.validSeat(profile.seat),
                  profile.device.map({UUID(uuidString:$0) != nil}) ?? true,
                  seatID.isEmpty || (profile.seat == seatID && profile.owner == owner) else {
                invalidated()
                return
            }
            seatID = profile.seat
            scopedID = source.source + "." + profile.seat
            owner = profile.owner
            pinned = owner && profile.pinned == true && profile.restricted != true
            restricted = profile.restricted == true || (owner && !pinned)
            // A verified workspace session can start immediately. A signed
            // local model or an adviser process may still be warming up.
            verified(source)
            if restricted {
                stopMirror()
                notice = .unavailable
                credentials = nil
                remoteDevice = nil
                engines = []
                ready = false
                privateLog = nil
                return
            }
            remoteDevice = profile.device
            workLink=profile.work
            ready = true
            claude = preferences.string(forKey: key + ".claude") ?? ""
            let identity = try? await adviser.status(history: false)
            guard pass == epoch else { return }
            persistentSupported=identity?.connected==true && identity?.persistent==true
            codex = identity?.connected == true ? (identity?.model ?? "Codex") : ""
            if let c = credentials, c.device == profile.device {
                if c.engines == selected && (relaying || workLink == nil) { notice = .online; return }
            }
            credentials = nil
            engines = []
            guard await source.current(), pass == epoch else { if pass == epoch {invalidated()}; return }
            if remoteDevice != nil {
                notice = .notHere
            } else {
                notice = !selected.isEmpty ? .available : .unavailable
            }
        } catch { failed(error, pass) }
    }

    private var selected: [String] {
        (!restricted && !codex.isEmpty ? ["codex","research"] : []) + (!claude.isEmpty ? ["claude"] : [])
    }
    private func pair(_ source: SeatTransport, _ pass: UUID) async throws {
        guard ready, !selected.isEmpty, pass == epoch else { throw LinkError.invalid }
        let id = UUID().uuidString.lowercased()
        let available = !restricted && selected.contains("codex") && mirror != nil
        let paired = available ? (await mirror?.available(seatID) == true):false
        guard pass==epoch,await source.current(),pass==epoch else{throw LinkError.auth}
        // A disconnected Work profile must never silently redirect prompts
        // into a different, historical ChatGPT conversation.
        if workLink != nil && !paired {throw LinkError.unavailable}
        let new = Credentials(seat: seatID, device: id, secret: try AstraAddress.secret(), engines: selected)
        var command = new.request("attach")
        if paired {command["work"]=true}
        command["engines"] = new.engines
        if selected.contains("codex"), codex != "Codex", codex.range(of:"^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$",options:.regularExpression) != nil {
            command["brain"]=["model":codex,"persistent":persistentSupported] as [String:Any]
        }
        command["replace"] = remoteDevice as Any? ?? NSNull()
        let linked = try await source.post(command)
        guard pass == epoch else { return }
        guard linked.ok, linked.seat == seatID else { throw LinkError.invalid }
        relaying=paired
        workLink=paired ? (workLink ?? "auto"):nil
        receipts.removeAll()
        credentials = new
        remoteDevice = id
        engines = new.engines
        // Device is authorized until logout or restart.
        // Approval is per installation.
        notice = .online
        changed()
        startClock()
    }

    func connect() async {
        guard ready, !busy, !checking, working == nil, let source = transport, !selected.isEmpty else {return}
        busy = true
        let pass = epoch
        defer {if pass == epoch {busy = false}}
        do {try await pair(source, pass)} catch {failed(error, pass)}
    }
    private func unlink(_ source: SeatTransport, _ pass: UUID) async throws {
        guard let current = credentials, pass == epoch else { return }
        // Consent is already limited to this session.
        cancelTurn()
        stopMirror()
        timer?.cancel()
        let reply = try await source.post(["action":"disconnect", "device":current.device])
        guard epoch == pass, reply.ok else {return}
        credentials = nil
        remoteDevice = nil
        engines = []
        notice = .paused
        changed()
    }
    func disconnect() async {
        guard !busy, let source = transport else {return}
        busy = true
        let pass = epoch
        defer {if epoch == pass {busy = false}}
        do {try await unlink(source, pass)} catch {failed(error, pass)}
    }

    func claudeKey(_ value: String?, model: String) async {
        guard ready, !busy, !checking, let source = transport, working == nil else {return}
        busy = true
        let pass = epoch
        let account = localAccount
        defer {if pass == epoch {busy = false}}
        do {
            if let value {
                try await ClaudeClient.verify(value, model: model)
                guard await source.current(), pass == epoch else {throw LinkError.auth}
                try ClaudeKey.store(value, seat:account)
                preferences.set(model, forKey:key + ".claude")
                claude = model
            } else {
                try ClaudeKey.remove(account)
                preferences.removeObject(forKey:key + ".claude")
                claude = ""
            }
            if credentials != nil {
                if selected.isEmpty {try await unlink(source, pass)}
                else {try await pair(source, pass)}
            } else if remoteDevice == nil && !selected.isEmpty && value != nil {
                try await pair(source, pass)
            }
        } catch LinkError.auth {if pass == epoch {invalidated()}}
        catch { if pass == epoch {notice = .key} }
    }

    func readDisplay(service:GoogleSurface,stage:String,account:String,query:String,selection:String) async throws -> DisplayResult {
        guard let source=transport, ready, !restricted, !owner || pinned else {throw LinkError.auth}
        let before=epoch, scope=seatID
        let proof=try await source.post(["action":"display","service":service.rawValue,"stage":stage])
        guard epoch == before, proof.ok, proof.seat == scope, let key=proof.displayKey,
              (pinned ? key=="owner" : AstraAddress.validSeat(key)), await source.current() else {throw LinkError.auth}
        try Task.checkCancellation()
        let result=try await PrivateAdviser.readDisplay(["seat":scope,"displayKey":key,"service":service.rawValue,
                      "stage":stage,"account":account,"query":query,"selection":selection])
        try Task.checkCancellation()
        let snapshot=try await source.status()
        guard snapshot.seat == scope, snapshot.owner == owner, snapshot.restricted != true, (snapshot.owner && snapshot.pinned == true && snapshot.restricted != true) == pinned,
              await source.current(), epoch == before, !restricted, ready else {throw LinkError.auth}
        return result
    }
    func history() { hideHistory() }
    func hideHistory() {details?.cancel(); privateLog = nil}

    private func failed(_ error: Error, _ pass: UUID) {
        guard epoch == pass else { return }
        switch error {
        case LinkError.auth: invalidated()
        case LinkError.changed:
            stopMirror()
            cancelTurn()
            timer?.cancel()
            credentials = nil
            engines = []
            remoteDevice = nil
            privateLog = nil
            notice = .stopped
            changed()
        default: notice = .network
        }
    }
    private func pull(_ source:SeatTransport, _ c:Credentials, _ pass:UUID, _ status:Event) async throws {
        guard !restricted,relaying,let mirror,let since=status.since else{return}
        if since==0 {workLink="paused";mirror.close();receipts.removeAll();return}
        guard let after=status.after,after>=since else{throw LinkError.invalid}
        let rows:[WorkReceipt]
        do { rows=try await mirror.receive(c.seat,since:since,after:after) }
        catch {
            if pass==epoch && credentials?.device==c.device {workLink="unavailable"}
            return
        }
        guard pass==epoch,credentials?.device==c.device,!Task.isCancelled else{return}
        workLink="auto"
        receipts=receipts.filter{$0.value>=after-2000}
        for item in rows where receipts[item.id]==nil {
            guard pass==epoch,credentials?.device==c.device,await source.current(),pass==epoch,!Task.isCancelled else{return}
            let reply:Event
            do{reply=try await source.post(item.upload(c,since:since))}
            catch LinkError.changed {
                // A simultaneous pause or new registration is checked on the next pulse.
                if pass==epoch {mirror.close()}
                return
            }
            guard pass==epoch,credentials?.device==c.device,reply.ok,reply.seat==c.seat else{return}
            receipts[item.id]=item.started
            changed()
        }
    }

    private func startClock() {
        timer?.cancel()
        let pass = epoch
        timer = Task { [weak self] in
            while !Task.isCancelled, self?.epoch == pass {
                do {try await Task.sleep(for: .seconds(12))} catch {return}
                guard !Task.isCancelled, self?.epoch == pass else { return }
                await self?.pulse()
            }
        }
    }
    func pulse() async {
        guard !busy, !checking, let c = credentials, let source = transport else {return}
        let pass = epoch, watching = activeID
        checking = true
        defer {if pass == epoch { checking = false }}
        do {
            var request = c.request("pulse")
            if let watching {request["watch"] = watching}
            let status = try await source.post(request)
            guard pass == epoch, credentials?.device == c.device, !busy else {return}
            guard status.ok, status.seat == c.seat else { invalidated(); return }
            notice = .online
            if let watching {
                if status.running != true && activeID == watching { cancelTurn(); changed() }
                return
            }
            guard activeID == nil else{return}
            guard let job=status.task else{try await pull(source,c,pass,status);return}
            guard job.isValid, c.engines.contains(job.engine), !restricted else {
                invalidated()
                return
            }
            activeID = job.id
            working = job.engine
            let model = claude.isEmpty ? nil : claude
            let account = localAccount
            changed()
            execution = Task { [weak self] in
                guard let self, await source.current(), pass == epoch, !Task.isCancelled else {return}
                let value: LocalAnswer
                do {
                    if relaying && job.engine=="codex" {
                        guard let mirror,let since=status.since,since>0 else{throw LinkError.changed}
                        value=try await mirror.send(c.seat,job)
                    }else{
                        value = try await adviser.submit(job, seat: account, model: model)
                    }
                } catch {
                    value = LocalAnswer(error: "failed")
                }
                // Never run a model twice. A transient loss of connectivity
                // can retry delivery only, with the same seat, device and id.
                for delay in [0,2,5,12,20] {
                    if delay > 0 {try? await Task.sleep(for:.seconds(delay))}
                    guard !Task.isCancelled, pass == epoch, activeID == job.id,
                          credentials?.device == c.device else {return}
                    do {
                        let result = try await source.post(value.completion(job.id, c))
                        if result.ok {break}
                    } catch LinkError.changed {break}
                    catch LinkError.auth {if pass == epoch {invalidated()}; return}
                    catch {if pass == epoch {notice = .network}}
                }
                guard !Task.isCancelled, pass == epoch, activeID == job.id else {return}
                working = nil
                activeID = nil
                execution = nil
                changed()
            }
        } catch { failed(error, pass) }
    }
}

import Foundation

struct Demo: Decodable {
    var test: Bool
    var accounts: [Account]
    struct Account: Decodable, Identifiable { var id, name, role: String }
}
struct UserPilot: Decodable, Equatable {
    var name: String = "Astra"
    var skin: String = "orbit"
    var color: String = "violet"
}
struct Companion: Decodable {
    var pilot: UserPilot
    var revision, minutes: Int
    var progress: Growth
    var focus: Focus?
    var serverTime: Int64
    struct Growth: Decodable { var total, done, level, xp, goal, left, percent: Int }
    struct Focus: Decodable { var task: String; var until: Int64 }
}
struct Job: Decodable, Identifiable {
    var id, title, start, day, status: String
    var tier: String
    var urgent, locked, outside, points: Int
    var revision: Int
    var progress, node: String
    var sprint: String?
    var protected, needsReport: Bool
    var steps: [Step]
    struct Step: Decodable, Identifiable { var id, label: String; var done: Bool; var revision: Int }
}
struct Talent: Decodable, Identifiable {
    var id, title, details, metric, branch: String
    var value, threshold: Int
    var requires: String?
    var eligible, selected, active: Bool
}
struct Quest: Decodable {
    var day: String
    var choices: [Choice]
    var claimed: Bool
    var mission, badge: Int?
    var collection: [Emblem]
    var drops, round, drawn: Int
    var last: Int?
    struct Choice: Decodable, Identifiable { var id: Int; var title: String; var value, threshold: Int }
    struct Emblem: Decodable, Identifiable { var id: Int; var title: String; var rare, owned: Bool }
}
struct Proposal: Decodable, Equatable { var title, deadline: String; var items: [String] }
struct Goal: Decodable {
    var title, deadline, start: String
    var ids: [String]
    var paused, report, missing: Bool
    var done: Int
    var next: String?
    var finished, blocked: Bool
    var canSchedule: Bool?
    struct Booking: Decodable { var id, label, day: String }
    var booking: Booking?
}
struct Conversation: Decodable, Equatable { var who, text, time: String; var engine: String? }
struct SuggestedAction: Decodable, Equatable {
    var label, kind: String
    var lines: [String]
    var job, spot, tool: String?
}
struct PilotEvent: Decodable { var kind, time: String; var value: String? }
struct Journey: Decodable {
    var revision: Int
    var language, member, name, department, role, engine: String
    var pet: Companion
    var day: String
    var total: Int
    var tasks: [Job]
    var skills: [Talent]
    var quest: Quest
    var messages: [Conversation]
    var instruction: SuggestedAction?
    var log: [PilotEvent]
    var draft: Proposal?
    var goal: Goal?
    var needsSync, canPlan: Bool
    var mayScore: Bool { role == "owner" || role == "admin" }
    var unfinished: [Job] { tasks.filter { $0.status != "done" } }
    var suggested: Job? {
        if let id = goal?.next, let task = task(id) { return task }
        return unfinished.first
    }
    func task(_ id: String?) -> Job? { tasks.first { $0.id == id } }
}
struct Desk: Decodable {
    var name, department, role: String
    var owner, buyer, approver, wallets: Bool
    var rooms: [Room]
    var dmUnread: Int?
    var unreadChat:Int { rooms.reduce(dmUnread ?? 0) { $0 + $1.unread } }
    var finance: Totals
    var meetings: [Meeting]
    var buying: [String]
    var toolLinks: [String:String]?
    struct Room: Decodable, Identifiable { var id: String; var unread: Int }
    struct Totals: Decodable { var pending, review: Int }
}
struct Meeting: Decodable, Identifiable {
    var id, title, starts, ends: String
    var link, provider: String?
    var mine, guestCount: Int?
    var removable: Bool { mine == 1 && guestCount == 0 && provider == "team" }
}
struct Agenda: Decodable {
    var rows: [Meeting]
    var people: [Person]
    var more, subscribed: Bool
    struct Person: Decodable, Identifiable { var id, name: String }
}
struct Chat: Decodable {
    var room: String
    var more: Bool
    var messages: [Post]
    struct Post: Decodable, Identifiable {
        var seq: Int
        var id, author: String
        var mine: Int
        var body, at: String
        var parent, parentName, quote: String?
    }
}
struct Bills: Decodable { var more: Bool; var rows: [Bill] }
struct Bill: Decodable, Identifiable {
    var id, requester, purpose, category, currency, amount, due, state: String
    var comment, reviewerName, matchedAt: String?
    var revision: Int
    var mine, review: Bool
    var display: String {
        guard let n = Decimal(string: amount, locale: Locale(identifier: "en_US_POSIX")) else { return "—" }
        return NSDecimalNumber(decimal: n / (currency == "USDT" ? 1_000_000 : 100)).stringValue + " " + currency
    }
}
struct Inbox: Decodable {
    var rows: [Notice]
    struct Notice: Decodable, Identifiable {
        var id, topic, kind, at, href: String
        var title, room: String?
        var count: Int?
        var read: Bool
    }
}
struct League: Decodable {
    var periods: [Period]
    var period: Period
    var weekly: Bool
    var standings: [Player]
    struct Period: Decodable, Identifiable { var id, title, from, to: String }
    struct Player: Decodable, Identifiable {
        var key: String
        var mine: Bool
        var badge: Int?
        var pilot: UserPilot
        var label: String
        var total, done, points, ratio: Int
        var rank: Int?
        var id: String { key }
    }
}
enum SectionID: String, CaseIterable, Identifiable {
    case home, journey, plan, powers, arena, chat, finance, calendar, alerts, account, more
    var id: String { rawValue }
    var icon: String {
        switch self {
        case .home: "square.grid.2x2.fill"
        case .journey: "bubble.left.and.bubble.right.fill"
        case .plan: "checklist"
        case .powers: "point.3.connected.trianglepath.dotted"
        case .arena: "trophy.fill"
        case .chat: "person.2.fill"
        case .finance: "wallet.pass.fill"
        case .calendar: "calendar"
        case .alerts: "bell.fill"
        case .account: "person.crop.circle"
        case .more: "ellipsis.circle.fill"
        }
    }
    static let mobile: [Self] = [.home, .chat, .journey, .plan, .more]
}
extension String {
    var trimmed: String { trimmingCharacters(in: .whitespacesAndNewlines) }
    var encoded: String { addingPercentEncoding(withAllowedCharacters: .alphanumerics) ?? "" }
    var uiDate: Date? { Dates.day.date(from: self) }
    var uiTime: Date? { Dates.zoned.date(from: self) ?? Dates.iso.date(from: self) }
}
enum Dates {
    static let kyiv = TimeZone(identifier: "Europe/Kyiv") ?? TimeZone(identifier: "Europe/Kiev") ?? .current
    static let calendar: Calendar = {
        var c = Calendar(identifier: .gregorian)
        c.timeZone = kyiv
        return c
    }()
    static func shift(_ date: Date, _ count: Int) -> Date {
        calendar.date(byAdding: .day, value: count, to: date) ?? date
    }
    static func suggestedStart(on date: Date) -> Date {
        if calendar.isDateInToday(date) { return Date().addingTimeInterval(1800) }
        return calendar.date(bySettingHour: 10, minute: 0, second: 0, of: date) ?? date
    }
    static let day: DateFormatter = {
        let d = DateFormatter()
        d.locale = Locale(identifier: "en_US_POSIX")
        d.calendar = Calendar(identifier: .gregorian)
        d.dateFormat = "yyyy-MM-dd"
        d.timeZone = kyiv
        return d
    }()
    static let iso = ISO8601DateFormatter()
    static let zoned: ISO8601DateFormatter = {
        let d = ISO8601DateFormatter()
        d.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return d
    }()
}
struct Lexicon {
    static let languages = ["uk", "ru", "en", "he"]
    static let names = ["Українська", "Русский", "English", "עברית"]
    static let shared = Lexicon()
    private var table = [String: [String]]()
    init() {
        guard let path = Bundle.main.url(forResource: "strings", withExtension: "json"),
              let source = try? Data(contentsOf: path),
              let words = try? JSONDecoder().decode([String:[String]].self, from: source) else { return }
        table = words.filter { $0.value.count == Self.languages.count }
    }
    func text(_ key: String, _ lang: String) -> String {
        table[key]?[Self.languages.firstIndex(of: lang) ?? 0] ?? key
    }
}

struct Workday: Decodable {
    struct Counts: Decodable { var open, late, due, urgent, active, blocked, needed: Int }
    struct Note: Decodable { var summary, plan, tip: String }
    struct Review: Decodable {
        var available, auto: Bool
        var revision, retry: Int
        var digest, state: String
        var language, at: String?
        var note: Note?
    }
    struct Task: Decodable, Identifiable {
        var id, title, day, tier: String
        var points, urgent, outside: Int
        var closed: String?
    }
    struct Log: Decodable, Identifiable {
        var date: String
        var completed, points, onTime: Int
        var items: [Task]
        var advice: Note?
        var id: String { date }
    }
    var date: String
    var counts: Counts
    var hours: [[Int]]
    var slot: [Int]?
    var history: [Log]
    var focus: [Task]
    var blocker: Task?
    var recommendation: Note
    var review: Review
    var advice: Note { review.note ?? recommendation }
    var today: Log? { history.last }
}

struct WorkSchedule: Decodable {
    struct Person: Decodable, Identifiable { var id, name: String }
    var member: String
    var edit: Bool
    var revision: Int
    var people: [Person]
    var week: [[Int]?]
    static func time(_ minute: Int) -> String { String(format: "%02d:%02d", minute/60, minute%60) }
    // Keep the start and end in chronological order inside RTL sentences.
    static func range(_ w: [Int]) -> String { "\u{2066}" + w.map(time).joined(separator: "–") + "\u{2069}" }
    static func valid(_ week: [[Int]?]) -> Bool {
        guard week.count == 7, week.contains(where: { $0 != nil }) else { return false }
        return week.indices.allSatisfy { i in
            guard let window = week[i] else { return true }
            guard window.count == 2, window[0] != window[1], window.allSatisfy({ (0..<1440).contains($0) }) else { return false }
            guard let prior = week[(i+6)%7], prior.count == 2, prior[0] > prior[1] else { return true }
            return prior[1] <= window[0]
        }
    }
}
struct Weight: Equatable {
    var tier = "standard"
    var urgent = false
    var base: Int { tier == "complex" ? 20 : tier == "routine" ? 5 : 10 }
    var points: Int { base + (urgent ? 5 : 0) }
    var fields: [String: Any] { ["tier": tier, "urgent": urgent] }
}

// A guide is read through the same authenticated session as the planner.
// Never cache personal answers in UserDefaults, logs, notifications or URLs.
struct DayGuide: Decodable {
    struct Pattern: Decodable {
        var custom: Bool
        var days: [Bool]
        var start, end, pause: Int
        var fields: [String: Any] { ["custom": custom, "days": days, "start": start, "end": end, "pause": pause] }
        var duration: Int { (end - start + 1440) % 1440 }
        var valid: Bool {
            let gap = (pause - start + 1440) % 1440
            return !custom || (days.count == 7 && days.contains(true) && duration >= 60 &&
                (duration < 360 || (gap > 0 && gap + 60 < duration)))
        }
        // Split at the break before normalizing all times to a Kyiv week.
        // Only the preview runs on-device. Saved hours use the API's result.
        func preview(_ roster: [[Int]?]) -> (mine: Int, common: Int) {
            var mine = 0, common = 0
            guard valid else { return (0, 0) }
            for i in 0..<7 {
                let range = custom ? (days[i] ? [start, end] : nil) : roster[i]
                guard let range else { continue }
                let length = (range[1] - range[0] + 1440) % 1440
                let preferred = ((custom ? pause : 840) - range[0] + 1440) % 1440
                let gap = preferred > 0 && preferred + 60 < length ? preferred : (length - 60) / 30 * 15
                let spans = length >= 360 ? [0..<gap, (gap+60)..<length] : [0..<length]
                for span in spans {
                    let start = range[0] + span.lowerBound, end = range[0] + span.upperBound
                    mine += end - start
                    for offset in 0...1 where (1...5).contains((i+offset)%7) {
                        for company in [600..<840,900..<1140] {
                            let a = company.lowerBound + offset * 1440, b = company.upperBound + offset * 1440
                            common += max(0, min(b, end) - max(a, start))
                        }
                    }
                }
            }
            return (mine, common)
        }
    }
    struct Preferences: Decodable {
        var alias, context, voice: String
        var rhythm: Pattern
        var fields: [String: Any] { ["alias": alias, "context": context, "voice": voice, "rhythm": rhythm.fields] }
    }
    struct Summary: Decodable {
        struct Item: Decodable {
            var kind, label, at: String
            var id, day, source, room: String?
        }
        var items: [Item]
        var messages, jobs, meetings: Int
        var first, direction: Bool
        var since, through: String
        var count: Int { messages + jobs + meetings + (direction ? 1 : 0) }
    }
    struct Impact: Decodable {
        struct Direction: Decodable { var title, outcome: String }
        struct Result: Decodable, Identifiable {
            var id, title, evidence, at: String
            var linked, points: Int
        }
        struct Sprint: Decodable { var title: String; var mine, done, total: Int; var share: Double }
        var goal: Direction?
        var sprint: Sprint?
        var linked, target, completed, onTime, xp, weeklyLinked: Int
        var nextId: String?
        var results: [Result]
    }
    struct Rhythm: Decodable {
        struct Next: Decodable { var offset: Int; var range: [Int] }
        var next: Next?
        var shared, personal: Int
        var together: Bool
    }
    struct Today: Decodable {
        var stage, mood, approach, wish, mode: String
        var wishDone: Bool
        var first: String?
    }
    struct Choice: Decodable, Identifiable {
        var id, title, status, day: String
        var step: String?
        var urgent, points, company, protected, report: Int
    }
    var day, proof, signal, pilotName: String
    var revision, officialRevision, settings, risk, minutes, total, done, remaining: Int
    var setup, gentle: Bool
    var official: [[Int]?]
    var rhythm: Rhythm
    var preferences: Preferences
    var summary: Summary
    var impact: Impact
    var state: Today
    var choices, route: [Choice]
    var next: Choice?
    var slot: [Int]?
    var auto: Bool { state.stage == "live" && state.mode == "on" && remaining > 0 }
    var pending: Bool { auto && ["follow","ready"].contains(signal) }
    var stageKey: String {
        switch state.stage {
        case "welcome": return "gdMeet"
        case "updates": return "gdNews"
        case "impact": return "gdImpact"
        case "preview": return "gdPreview"
        case "live":
            if signal == "complete" { return "gdFinish" }
            if signal == "rest" { return "gdRest" }
            return auto ? "gdAutoOn" : "gdPlan"
        default: return "gdPlan"
        }
    }
    var prompt: String {
        switch state.stage {
        case "welcome": return "gdWelcome"
        case "updates": return summary.count == 0 ? "gdNoNews" : summary.first ? "gdFirst" : "gdBack"
        case "impact": return impact.completed > 0 ? "gdWork" : "gdZero"
        case "plan": return "gdHow"
        default:
            switch signal {
            case "review": return "gdProposed"
            case "complete": return preferences.voice == "kind" ? "gdYay" : "gdFinish"
            case "idle": return "gdNone"
            case "rest": return "gdHug"
            case "personal": return "gdPersonalLeft"
            case "stale": return "gdChanged"
            case "blocked": return "gdBlocked"
            case "busy": return "gdBusy"
            case "paused": return "gdPaused"
            case "break": return "gdTimer"
            case "ready", "follow": return "gdMove"
            default:
                if next?.protected == 1 { return "gdRequires" }
                if next?.step != nil { return "gdStep" }
                return next?.report == 1 ? "gdNativeReport" : "gdNativeConfirm"
            }
        }
    }
    func command(_ action: String, _ extras: [String: Any] = [:]) -> [String: Any] {
        var data: [String: Any] = ["action": action, "revision": revision, "day": day]
        if ["draft","accept","drive","resume"].contains(action) { data["proof"] = proof }
        return data.merging(extras) { old, _ in old }
    }
}

// The review server independently validates the path against the live desk.
struct ToolPage: Identifiable {
    let path: String
    let title: String
    var guided = false
    var id: String { path }
    static func resolve(_ key:String, desk:Desk) -> String? {
        guard let path = desk.toolLinks?[key],
              path.range(of: #"^/[a-z]+(?:\?(?:view|tab)=[A-Za-z0-9_-]+(?:&phone=settings)?)?$"#, options: .regularExpression) != nil else { return nil }
        return path
    }
}

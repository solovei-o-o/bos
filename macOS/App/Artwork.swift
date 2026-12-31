import SwiftUI

// Pick the back-deployable property wrapper explicitly. Swift 6.4 also
// exports a State macro whose plugin only ships in the full IDE.
typealias ViewState<Value> = SwiftUI.State<Value>

// Previews and icon generation are independent of AppKit. An installed
// desktop window supplies its own visibility, including the detached pilot.
private enum BOSWindowVisible: EnvironmentKey {
    static let defaultValue = true
}
extension EnvironmentValues {
    var bosWindowVisible: Bool {
        get {self[BOSWindowVisible.self]}
        set {self[BOSWindowVisible.self]=newValue}
    }
}

extension Color {
    init(rgb: Int) {
        self.init(.sRGB, red: Double(rgb >> 16 & 255) / 255, green: Double(rgb >> 8 & 255) / 255,
                  blue: Double(rgb & 255) / 255, opacity: 1)
    }
    static let canvas = Color(rgb: 0x0c0d16)
    static let rail = Color(rgb: 0x11111e)
    static let surface = Color(rgb: 0x191a2b)
    static let inset = Color(rgb: 0x121320)
    static let ink = Color(rgb: 0xf6f5ff)
    static let muted = Color(rgb: 0xaaaac5)
    static let line = Color.white.opacity(0.095)
    static let plum = Color(rgb: 0xb2a1ff)
    static let accent = Color(rgb: 0x7055ee)
    static let aqua = Color(rgb: 0x6ee3c8)
    static let sky = Color(rgb: 0x80cdff)
    static let blush = Color(rgb: 0xff94af)
    static let honey = Color(rgb: 0xffcf78)
    static func status(_ value: String) -> Color {
        switch value {
        case "active", "review": .plum
        case "done", "approved", "matched": .aqua
        case "blocked", "declined", "late": .blush
        case "pending": .honey
        default: .muted
        }
    }
    static func hull(_ value: String) -> [Color] {
        let values: [Int]
        switch value {
        case "ice": values = [0xd9faff, 0x66e0ff, 0x3884f9]
        case "mint": values = [0xddfff6, 0x71f8cd, 0x00a992]
        case "rose": values = [0xffe7f4, 0xffa3c9, 0xde478f]
        case "sun": values = [0xfff1c1, 0xffcd6c, 0xec723c]
        default: values = [0xe9e2ff, 0xaa96ff, 0x6046f5]
        }
        return values.map { Color(rgb: $0) }
    }
}
enum Marks {
    static let badge = ["music.note", "sailboat.fill", "bird.fill", "water.waves", "wind", "safari.fill",
                        "sparkle", "fish.fill", "paperplane.fill", "flame.fill", "bolt.fill", "crown.fill"]
    static func glyph(_ id: Int) -> String { badge.indices.contains(id) ? badge[id] : "star.fill" }
    static func skill(_ id: String) -> String {
        switch id {
        case "relay": "arrow.forward.circle.fill"
        case "pace": "calendar.badge.clock"
        case "focus": "scope"
        case "adaptive": "timer"
        case "guide": "list.bullet.clipboard.fill"
        case "brief": "doc.text.fill"
        default: "sparkles"
        }
    }
    static func power(_ id: String) -> Color {
        switch id {
        case "relay", "pace": .plum
        case "focus", "adaptive": .aqua
        default: .honey
        }
    }
}
struct Firmament: View {
    var body: some View {
        Canvas { ctx, size in
            let p = CGPoint(x: size.width * 0.77, y: size.height * 0.43)
            for i in 0..<5 {
                let x = size.height * (0.35 + Double(i) * 0.15)
                let r = CGRect(x: p.x - x * 1.25, y: p.y - x, width: x * 2.5, height: x * 2)
                ctx.stroke(Path(ellipseIn: r), with: .color(.white.opacity(0.07)), lineWidth: 0.8)
            }
            for i in 1...52 {
                let x = size.width * Double((i * 1499) % 317) / 317
                let y = size.height * Double((i * 6287) % 421) / 421
                let d: CGFloat = i % 6 == 1 ? 3 : 1.4
                ctx.fill(Path(ellipseIn: CGRect(x: x, y: y, width: d, height: d)),
                         with: .color(Color.ink.opacity(Double(i % 5 + 1) * 0.13)))
            }
        }.allowsHitTesting(false).accessibilityHidden(true)
    }
}

// Original vector character. The antennae, ears and mask vary with the user's
// saved hull. Motion affects only idle decorations and follows Reduce Motion.
struct Pilot: View {
    var pilot = UserPilot()
    var size: CGFloat = 102
    var badge: Int?
    var animate = true
    var bright = false
    var sad = false
    @Environment(\.bosWindowVisible) private var windowVisible
    @Environment(\.accessibilityReduceMotion) private var reduced
    @AppStorage("motion") private var motion = true
    @ViewState private var up = false
    var body: some View {
        let colors = Color.hull(pilot.color)
        let live = windowVisible && animate && motion && !reduced
        ZStack(alignment: .bottomTrailing) {
            Canvas { c, box in
                c.scaleBy(x: box.width / 120, y: box.height / 120)
                let pearl = GraphicsContext.Shading.linearGradient(Gradient(colors: [.white, colors[0], colors[1], colors[2]]),
                                                                   startPoint: CGPoint(x: 30, y: 20), endPoint: CGPoint(x: 80, y: 101))
                let metal = GraphicsContext.Shading.linearGradient(Gradient(colors: [colors[1], colors[2]]),
                                                                   startPoint: CGPoint(x: 34, y: 9), endPoint: CGPoint(x: 78, y: 85))
                func oval(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat) -> Path {
                    Path(ellipseIn: CGRect(x: x, y: y, width: w, height: h))
                }
                func round(_ x: CGFloat, _ y: CGFloat, _ w: CGFloat, _ h: CGFloat, _ r: CGFloat) -> Path {
                    Path(roundedRect: CGRect(x: x, y: y, width: w, height: h), cornerRadius: r, style: .continuous)
                }
                func fin(_ points: [(CGFloat, CGFloat)]) -> Path {
                    var p = Path()
                    for (i, point) in points.enumerated() {
                        let a = CGPoint(x: point.0, y: point.1)
                        if i == 0 { p.move(to: a) } else { p.addLine(to: a) }
                    }
                    p.closeSubpath()
                    return p
                }
                c.fill(oval(28, 105, 64, 7), with: .color(colors[1].opacity(0.19)))
                c.fill(oval(40, 69, 40, 32), with: metal)
                c.fill(oval(45, 76, 30, 22), with: pearl)
                c.fill(fin([(60,83),(65,89),(60,95),(55,89)]), with: .color(.white))
                if pilot.skin == "lynx" {
                    c.fill(fin([(19,47),(23,10),(49,27)]), with: pearl)
                    c.fill(fin([(71,27),(97,10),(101,47)]), with: pearl)
                    c.fill(fin([(25,40),(27,21),(42,32)]), with: metal)
                    c.fill(fin([(78,32),(93,21),(95,40)]), with: metal)
                } else if pilot.skin == "nova" {
                    c.stroke(oval(31, 9, 58, 10), with: .color(colors[1]), lineWidth: 3)
                    c.fill(fin([(19,40),(0,23),(11,62),(21,66)]), with: pearl)
                    c.fill(fin([(101,40),(120,23),(109,62),(99,66)]), with: pearl)
                } else {
                    c.fill(round(58, 10, 4, 16, 2), with: metal)
                    c.fill(oval(54, 4, 12, 12), with: pearl)
                }
                c.fill(round(9, 40, 16, 29, 8), with: metal)
                c.fill(round(95, 40, 16, 29, 8), with: metal)
                c.fill(round(17, 21, 86, 62, 29), with: pearl)
                c.fill(round(24, 31, 72, 44, 23), with: .color(Color(rgb: 0x161431)))
                c.stroke(round(24, 31, 72, 44, 23), with: .color(.white.opacity(0.53)), lineWidth: 1.5)
                c.fill(oval(33, 34, 40, 8), with: .color(.white.opacity(0.08)))
                for x: CGFloat in [42, 70] {
                    c.fill(round(x-3, 41, 14, 23, 7), with: .color(colors[1].opacity(0.2)))
                    if bright {
                        var cheek = Path()
                        cheek.move(to: CGPoint(x: x-1, y: 53))
                        cheek.addQuadCurve(to: CGPoint(x: x+10, y: 53), control: CGPoint(x: x+4, y: 40))
                        c.stroke(cheek, with: .color(.honey), style: StrokeStyle(lineWidth: 4, lineCap: .round))
                    } else {
                        c.fill(round(x, sad ? 49 : 44, 8, sad ? 11 : 16, 4), with: .color(.aqua))
                        c.fill(oval(x+1.5, sad ? 50 : 45, 4, 4), with: .color(.white))
                        if sad {
                            var brow = Path()
                            brow.move(to: CGPoint(x: x-1, y: x < 60 ? 46 : 42))
                            brow.addLine(to: CGPoint(x: x+9, y: x < 60 ? 42 : 46))
                            c.stroke(brow, with: .color(.white), style: StrokeStyle(lineWidth: 2, lineCap: .round))
                        }
                    }
                }
                var smile = Path()
                smile.move(to: CGPoint(x: bright ? 53 : 55, y: sad ? 66 : 61))
                smile.addQuadCurve(to: CGPoint(x: bright ? 67 : 65, y: sad ? 66 : 61), control: CGPoint(x: 60, y: sad ? 60 : bright ? 71 : 67))
                c.stroke(smile, with: .color(.white), style: StrokeStyle(lineWidth: 2.5, lineCap: .round))
                c.fill(oval(22, 77, 13, 16), with: pearl)
                c.fill(oval(85, 77, 13, 16), with: pearl)
            }
            .shadow(color: colors[2].opacity(0.42), radius: size * 0.12)
            .offset(y: live && up ? -size * (bright ? 0.072 : 0.036) : 0)
            .rotationEffect(.degrees(sad ? -7 : bright && live && up ? 8 : 0))
            if let badge {
                Image(systemName: Marks.glyph(badge)).font(.system(size: size * 0.14, weight: .bold))
                    .foregroundStyle(badge >= 9 ? Color.honey : Color.aqua)
                    .frame(width: size * 0.29, height: size * 0.29).background(Color.inset, in: Circle())
                    .overlay(Circle().stroke(.white.opacity(0.2)))
                    .offset(x: -size * 0.04, y: -size * 0.08)
            }
        }
        .frame(width: size, height: size)
        .accessibilityElement(children: .ignore).accessibilityLabel(pilot.name)
        .task(id: live) {
            if live { withAnimation(.easeInOut(duration: 1.85).repeatForever(autoreverses: true)) { up = true } }
            else { up = false }
        }
    }
}
struct AstraIcon: View {
    var body: some View {
        ZStack {
            LinearGradient(colors: [Color(rgb: 0x443483), Color(rgb: 0x18142f), .canvas], startPoint: .top, endPoint: .bottomTrailing)
            RadialGradient(colors: [.accent.opacity(0.7), .clear], center: .center, startRadius: 1, endRadius: 565)
            Pilot(size: 902, animate: false).offset(y: 38)
        }.frame(width: 1024, height: 1024)
    }
}

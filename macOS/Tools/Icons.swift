import SwiftUI
import ImageIO
import UniformTypeIdentifiers

@main struct MakeIcons {
    @MainActor static func main() throws {
        let dir = URL(fileURLWithPath: CommandLine.arguments[1], isDirectory: true)
        let folder = dir.appendingPathComponent("Astra.iconset", isDirectory: true)
        try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: true)
        func write<V: View>(_ view: V, to file: URL, scale: CGFloat, opaque: Bool) throws {
            let r = ImageRenderer(content: view)
            r.isOpaque = opaque
            r.scale = scale
            guard let image = r.cgImage,
                  let dest = CGImageDestinationCreateWithURL(file as CFURL, UTType.png.identifier as CFString, 1, nil)
            else { throw CocoaError(.fileWriteUnknown) }
            CGImageDestinationAddImage(dest, image, nil)
            guard CGImageDestinationFinalize(dest) else { throw CocoaError(.fileWriteUnknown) }
        }
        try write(AstraIcon(), to: dir.appendingPathComponent("AppIcon.png"), scale: 1, opaque: true)
        let mac = AstraIcon().clipShape(RoundedRectangle(cornerRadius: 222, style: .continuous)).scaleEffect(0.84)
            .shadow(color: .black.opacity(0.28), radius: 14, y: 11)
        for n in [16, 32, 128, 256, 512] {
            for scale in 1...2 {
                let path = "icon_\(n)x\(n)\(scale == 2 ? "@2x" : "").png"
                try write(mac, to: folder.appendingPathComponent(path), scale: CGFloat(n*scale) / 1024, opaque: false)
            }
        }
    }
}

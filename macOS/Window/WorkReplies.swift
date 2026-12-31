import Foundation
import Darwin

struct WorkLine:Decodable,Identifiable,Equatable {let id,text:String,me,hidden:Bool}
struct WorkSample:Decodable {
    let topic:Int,model:String,ms:Int,input,output,cached:Int?
}
struct WorkBrain:Decodable,Equatable {let model:String,persistent:Bool}
struct WorkReply:Decodable {
    var brain:WorkBrain?=nil
    let id,topic:Int?,view:String?,error:String?,connected,live,sending,refresh,accepted,more:Bool?
    let thread,owner:String?
    let progress:String?,lastUse:WorkSample?,activeTopic:Int?,messages:[WorkLine]?
}

// The Work process stays alive between replies. FileHandle.read(upToCount:)
// can wait for the entire count or EOF on macOS, even when a complete JSON
// line is already in the pipe. A single read(2) returns the available bytes.
// Consume this stream in order, off MainActor, with one reader per child.
struct WorkReplies {
    enum Failure:Error {case tooLarge, truncated, input}
    private let file:FileHandle
    private let limit:Int
    private var chunk=[UInt8](repeating:0,count:32768)
    private var start=0
    private var end=0

    init(_ file:FileHandle,limit:Int=3_200_000) {
        self.file=file
        self.limit=limit
    }

    // Independent IPC for long-lived helpers. A waiting office must never
    // block a second reader that is starting a demo or an installation.
    static func stream<T:Decodable & Sendable>(_ file:FileHandle,limit:Int,as type:T.Type)->AsyncThrowingStream<T,Error>{
        AsyncThrowingStream(bufferingPolicy:.bufferingOldest(4)){continuation in
            DispatchQueue.global(qos:.userInitiated).async {
                defer {try? file.close()}
                var reader=Self(file,limit:limit)
                do {
                    while let item=try reader.frame(type) {
                        switch continuation.yield(item) {
                        case .enqueued:continue
                        case .terminated:return
                        default:throw Failure.tooLarge
                        }
                    }
                    continuation.finish()
                }catch{continuation.finish(throwing:error)}
            }
        }
    }

    mutating func next() throws -> WorkReply? {try frame(WorkReply.self)}
    mutating func frame<T:Decodable>(_ type:T.Type) throws -> T? {
        var line=Data()
        while true {
            if start==end {
                let fd=file.fileDescriptor
                let count=chunk.withUnsafeMutableBytes { raw in
                    Darwin.read(fd,raw.baseAddress,raw.count)
                }
                if count<0 {
                    if errno==EINTR {continue}
                    throw Failure.input
                }
                if count==0 {
                    if !line.isEmpty {throw Failure.truncated}
                    return nil
                }
                start=0
                end=count
            }
            let newline=chunk[start..<end].firstIndex(of:10)
            let last=newline ?? end
            guard line.count+(last-start)<=limit else {throw Failure.tooLarge}
            line.append(contentsOf:chunk[start..<last])
            start=last
            if newline != nil {
                start+=1
                return try JSONDecoder().decode(type,from:line)
            }
        }
    }
}

import SwiftUI

// Interpret a small, inert subset for model replies only. Neither author
// input nor a URL in a model reply can create an action or load a resource.
// The original text in ChatGPT Work remains unchanged.
struct WorkNote {
    let display:AttributedString
    let subject,body,plan:String

    private static let inline=try! NSRegularExpression(
        pattern:#"\*\*([^*\n]+)\*\*|`([^`\n]+)`|__([^_\n]+)__"#)
    private static let greeting=try! NSRegularExpression(
        pattern:#"^(?:доброго ранку|добрий ранок|добрий день|доброго дня|добрий вечір|привіт|доброе утро|добрый день|добрый вечер|здравствуйте|привет|good morning|good afternoon|good evening|hello|hi|שלום|בוקר טוב|ערב טוב)(?:[,،] [^!?.:]{1,42})?[!,.… ]*$"#,
        options:[.caseInsensitive])

    private static func styled(_ text:String,heading:Bool) -> AttributedString {
        var out=AttributedString(),start=text.startIndex
        for token in inline.matches(in:text,range:NSRange(text.startIndex...,in:text)){
            guard let all=Range(token.range,in:text) else {continue}
            let mono=token.range(at:2).location != NSNotFound
            guard let part=Range(token.range(at:mono ? 2 : token.range(at:1).location != NSNotFound ? 1:3),in:text) else {continue}
            out.append(AttributedString(String(text[start..<all.lowerBound])))
            var run=AttributedString(String(text[part]))
            run.font=mono ? .system(size:14,design:.monospaced):.system(size:15,weight:.semibold)
            out.append(run)
            start=all.upperBound
        }
        out.append(AttributedString(String(text[start...])))
        if heading {out.font = .system(size:17,weight:.bold)}
        return out
    }

    init(_ raw:String) {
        let input=raw.replacingOccurrences(of:"\r\n",with:"\n").replacingOccurrences(of:"\r",with:"\n")
        var rows=[String](),render=AttributedString(),fence:String?,first:Int?,heading:Int?,salutation:Int?
        for (i,substr) in input.split(separator:"\n",omittingEmptySubsequences:false).enumerated() {
            let value=String(substr),trim=value.trimmingCharacters(in:.whitespaces)
            var line=AttributedString(value)
            if i>0 {render.append(AttributedString("\n"))}
            if let marker=fence {
                if trim.hasPrefix(marker){fence=nil}
                line.font = .system(size:14,design:.monospaced)
            }else if trim.hasPrefix("```") || trim.hasPrefix("~~~") {
                fence=String(trim.prefix(3))
                line.font = .system(size:14,design:.monospaced)
            }else{
                let depth=trim.prefix(while:{$0=="#"}).count
                let title=(1...6).contains(depth) && trim.dropFirst(depth).first==" "
                var current=title ? String(trim.dropFirst(depth+1)):value
                if current.hasPrefix("- ") || current.hasPrefix("* ") {current="• "+current.dropFirst(2)}
                line=Self.styled(current,heading:title)
                let plain=String(line.characters).trimmingCharacters(in:.whitespaces)
                if !plain.isEmpty {
                    if first==nil && salutation==nil && Self.greeting.firstMatch(in:plain,range:NSRange(plain.startIndex...,in:plain)) != nil {
                        salutation=i
                    }else{
                        if first==nil {first=i}
                        if title && heading==nil && i<7 {heading=i}
                    }
                }
            }
            rows.append(String(line.characters))
            render.append(line)
        }
        display=render
        body=rows.joined(separator:"\n")
        let pick=heading ?? first ?? salutation
        let title=pick.map{rows[$0].trimmingCharacters(in:.whitespaces)} ?? ""
        subject=String(title.prefix(96))
        // Avoid losing content if a title must be shortened. Keep text
        // before a heading, and preserve salutations in mail.
        var detail=rows
        if let pick,subject==title,rows.count>1 {
            detail[pick]=""
            if let salutation {detail[salutation]=""}
        }
        let rest=detail.joined(separator:"\n").trimmingCharacters(in:.whitespacesAndNewlines)
        plan=rest.isEmpty ? body:rest
    }
}

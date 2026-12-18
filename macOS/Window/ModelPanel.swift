import SwiftUI

struct ModelPanel: View {
    @ObservedObject var shell: WindowBridge
    @ObservedObject var agent: Station
    @ViewState private var password = ""
    @ViewState private var model = ClaudeClient.defaultModel
    @ViewState private var edit = false
    @ViewState private var confirm = false
    @ViewState private var removeKey = false
    @ViewState private var confirmUnlink = false
    @Environment(\.dismiss) private var dismiss
    private var w: ShellLanguage {shell.words}
    private var title: String {
        switch agent.notice {
        case .signedOut: return w.welcome
        case .probing: return w("Перевіряю…","Проверяю…","Checking…","בודק…")
        case .online: return agent.working == nil ? w.online : w("Шукаю відповідь…","Ищу ответ…","Thinking…","חושב…")
        case .available: return w("Можна підключати","Можно подключать","Ready to connect","מוכן לחיבור")
        case .notHere: return w("Під’єднано інший Mac","Подключён другой Mac","Another Mac is linked","מחובר Mac אחר")
        case .paused, .stopped: return w("Від’єднано","Отключено","Disconnected","מנותק")
        case .unavailable: return w("Перевірте вхід у Codex на Mac","Проверьте вход в Codex на Mac","Check your Codex sign-in on this Mac","בדקו את הכניסה ל־Codex ב־Mac זה")
        case .network: return w.offline
        case .key: return w("Перевірте ключ і назву моделі","Проверьте ключ и имя модели","Check your key and model name","בדקו את המפתח ואת שם המודל")
        }
    }
    var body: some View {
        VStack(spacing:0) {
            HStack(spacing:12) {
                Pilot(pilot:shell.pilot,size:44,bright:agent.online)
                VStack(alignment:.leading,spacing:4) {
                    Text(agent.privateLog != nil ? "Codex" : w.models).font(.system(size:19,weight:.semibold))
                    HStack(spacing:6) {
                        if agent.busy {ProgressView().controlSize(.mini)}
                        else {Circle().fill(agent.online ? Color.aqua : Color.muted).frame(width:7,height:7)}
                        Text(title).font(.system(size:12)).foregroundStyle(Color.muted)
                    }
                }
                Spacer()
                Button {dismiss()} label: {
                    Image(systemName:"xmark.circle.fill").font(.title2).foregroundStyle(Color.muted)
                }.buttonStyle(.plain).help(w.close).keyboardShortcut(.cancelAction)
            }.padding(20)
            Divider()
            if let log = agent.privateLog {history(log)}
            else {
                ScrollView {
                    VStack(alignment:.leading,spacing:14) {
                        if agent.ready {
                            codexCard
                            claudeCard
                            Text(w("З телефона можна писати, доки цей Mac на зв’язку. Нові запити й відповіді синхронізуються у вашому приватному чаті.",
                                   "С телефона можно писать, пока этот Mac на связи. Новые запросы и ответы синхронизируются в вашем личном чате.",
                                   "When this Mac is online, you can also write from your phone. New requests and answers sync to your private chat.",
                                   "כאשר ה־Mac מחובר, אפשר לכתוב גם מהטלפון. בקשות ותשובות חדשות יסונכרנו בשיחה הפרטית שלכם."))
                                .font(.callout).foregroundStyle(Color.muted).lineSpacing(3)
                        } else {
                            Text(agent.restricted ? w.pinned : agent.notice == .network ? w.offline : w.session).foregroundStyle(Color.muted)
                        }
                    }.padding(20).frame(maxWidth:.infinity,alignment:.leading)
                }
                Divider()
                HStack(spacing:12) {
                    Button(w.verify) {Task {await agent.probe()}}.disabled(agent.working != nil)
                    Spacer()
                    if agent.online {
                        Button(w.remove, role:.destructive) {confirmUnlink = true}
                        Button(w.chat) {dismiss(); shell.open(.pilot)}.buttonStyle(.borderedProminent)
                    } else if !agent.claude.isEmpty || !agent.codex.isEmpty {
                        Button(w.connect) {
                            if agent.notice == .notHere {confirm = true}
                            else {Task {await agent.connect()}}
                        }.buttonStyle(.borderedProminent)
                    }
                }.controlSize(.large).padding(18).disabled(agent.busy)
            }
        }
        .frame(width:shell.compact ? 374:520,height:shell.compact ? 506:554)
        .background(Color.rail).foregroundStyle(Color.ink).tint(Color.accent)
        .preferredColorScheme(.dark)
        .onDisappear {password = "";agent.hideHistory()}
        .alert(w("Замінити Mac і скасувати його чергу?","Заменить Mac и отменить его очередь?","Replace the linked Mac and cancel its queue?","להחליף את ה־Mac המחובר ולבטל את התור שלו?"),isPresented:$confirm) {
            Button(w.cancel,role:.cancel){}
            Button(w.connect) {Task {await agent.connect()}}
        }
        .alert(w("Від’єднати Mac і зупинити поточний запит?","Отключить Mac и остановить запрос?","Disconnect this Mac and stop the current request?","לנתק את ה־Mac ולעצור את הבקשה הנוכחית?"),isPresented:$confirmUnlink) {
            Button(w.cancel,role:.cancel){}
            Button(w.remove,role:.destructive) {Task {await agent.disconnect()}}
        }
    }
    @ViewBuilder private func card<Content:View>(_ name:String, detail:String, icon:String,
                                                 online:Bool, @ViewBuilder content:() -> Content) -> some View {
        VStack(alignment:.leading, spacing:12) {
            HStack(spacing:10) {
                Image(systemName:icon).font(.system(size:16)).foregroundStyle(Color.plum)
                    .frame(width:35,height:35).background(Color.plum.opacity(0.11),in:RoundedRectangle(cornerRadius:10))
                VStack(alignment:.leading,spacing:3) {
                    Text(name).font(.headline)
                    if !detail.isEmpty {Text(detail).font(.system(size:11,design:.monospaced)).foregroundStyle(Color.muted)}
                }
                Spacer()
                if online {Image(systemName:"checkmark.circle.fill").foregroundStyle(Color.aqua)}
            }
            content()
        }.font(.callout).lineSpacing(2).padding(16).frame(maxWidth:.infinity,alignment:.leading)
            .background(Color.surface,in:RoundedRectangle(cornerRadius:16))
            .overlay(RoundedRectangle(cornerRadius:16).stroke(Color.line))
    }
    private var codexCard: some View {
        card("ChatGPT · Codex",detail:agent.codex,icon:"bubble.left.and.text.bubble.right",online:agent.engines.contains("codex")) {
            Text(w("Зв’яжіть «Мій день» у ChatGPT Work та підтвердьте підключення на цьому Mac. Пошук запускається окремо.",
                   "Свяжите «Мой день» в ChatGPT Work и подтвердите подключение на этом Mac. Поиск запускается отдельно.",
                   "Link My day in ChatGPT Work and approve this Mac. Public research runs separately.",
                   "קשרו את היום שלי ב־ChatGPT Work ואשרו את ה־Mac הזה. חיפוש ציבורי פועל בנפרד.")).foregroundStyle(Color.muted)
            if let link=agent.workLink {
                Label(link=="paused" ? w("Синхронізацію призупинено","Синхронизация приостановлена","Sync paused","הסנכרון מושהה"):
                    link=="auto" ? w("Мій день · запити та відповіді","Мой день · запросы и ответы","My day · questions and answers","היום שלי · שאלות ותשובות"):
                    w("Перевірте доступ до «Мій день»","Проверьте доступ к «Мой день»","Check access to My day","בדקו את הגישה להיום שלי"),
                    systemImage:link=="auto" ? "arrow.triangle.2.circlepath":"pause.circle")
                    .font(.callout).foregroundStyle(link=="auto" ? Color.aqua:Color.muted)
                Button {shell.models=false;shell.desk.show(.work,dock:true)} label:{
                    Label(w("Відкрити робочу гілку","Открыть рабочую ветку","Open work thread","פתיחת שיחת העבודה"),systemImage:"bubble.left.and.text.bubble.right")
                }.buttonStyle(.plain).foregroundStyle(Color.plum)
            }else if !agent.codex.isEmpty {
                Button {shell.models=false;shell.desk.show(.work,dock:true)} label:{
                    Label("ChatGPT Work",systemImage:"bubble.left.and.text.bubble.right")
                }.buttonStyle(.plain).foregroundStyle(Color.plum)
            }
        }
    }
    private var claudeCard: some View {
        card("Claude",detail:agent.claude,icon:"sun.max",online:agent.engines.contains("claude")) {
            Text(w("Ключ Anthropic API зберігається у В’язці ключів Mac. Запити до API можуть бути платними.",
                   "Ключ Anthropic API хранится в Связке ключей Mac. Запросы к API могут быть платными.",
                   "Your Anthropic API key stays in Mac Keychain. API requests may incur charges.",
                   "מפתח ה־API של Anthropic נשמר בצרור המפתחות ב־Mac. ייתכן חיוב על בקשות API.")).foregroundStyle(Color.muted)
            if edit {
                SecureField("sk-ant-…",text:$password)
                TextField("Model ID",text:$model)
                HStack {
                    Button(w.cancel) {edit = false;password = ""}
                    Button(w.verify + " · " + w.connect) {
                        let secret = password
                        password = ""
                        Task {
                            await agent.claudeKey(secret,model:model)
                            if agent.claude == model && agent.notice != .key { edit = false }
                        }
                    }.disabled(password.count < 24 || model.isEmpty).buttonStyle(.borderedProminent)
                }
            } else {
                HStack {
                    Button(agent.claude.isEmpty ? w.connect : w("Змінити ключ","Заменить ключ","Replace key","החלפת מפתח")) {
                        edit = true
                        if !agent.claude.isEmpty {model = agent.claude}
                    }
                    if !agent.claude.isEmpty {
                        Button(w.remove,role:.destructive) {removeKey = true}
                    }
                }
            }
        }.disabled(agent.working != nil || agent.busy)
        .alert(w("Видалити ключ Claude на Mac?","Удалить ключ Claude на Mac?","Remove the Claude key from this Mac?","להסיר את המפתח של Claude מה־Mac?"),isPresented:$removeKey) {
            Button(w.cancel,role:.cancel){}
            Button(w.remove,role:.destructive) {Task {await agent.claudeKey(nil,model:"")}}
        }
    }
    private func history(_ log:[TranscriptEntry]) -> some View {
        VStack(alignment:.leading,spacing:14) {
            Button {agent.hideHistory()} label:{Label(w.models,systemImage:"arrow.backward")}
            Text(w("Останні повідомлення робочої гілки. Ця історія залишається на Mac.",
                   "Последние сообщения рабочей ветки. Эта история остаётся на Mac.",
                   "Recent messages in your work thread. This history stays on your Mac.",
                   "הודעות אחרונות בשרשור העבודה. ההיסטוריה נשארת ב־Mac.")).font(.callout).foregroundStyle(Color.muted)
            ScrollView {
                LazyVStack(alignment:.leading,spacing:12) {
                    ForEach(log.indices,id:\.self) {index in
                        let entry = log[index]
                        Text(verbatim:entry.text).font(.body).textSelection(.enabled).fixedSize(horizontal:false, vertical:true)
                            .padding(12).background(entry.me ? Color.accent.opacity(0.32) : Color.surface,in:RoundedRectangle(cornerRadius:14))
                            .frame(maxWidth:.infinity,alignment:entry.me ? .trailing : .leading)
                    }
                }
            }.defaultScrollAnchor(.bottom)
        }.padding(20)
    }
}

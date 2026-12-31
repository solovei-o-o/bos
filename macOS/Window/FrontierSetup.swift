import SwiftUI
import AppKit

struct FrontierSetup: View {
    @ObservedObject var shell: WindowBridge
    @ViewState private var status: [FrontierClient: FrontierLink] = [:]
    @ViewState private var pending = false
    @ViewState private var selected: FrontierClient?
    @Environment(\.dismiss) private var dismiss
    private var w: ShellLanguage {shell.words}

    private func check() async {
        pending = true
        for client in FrontierClient.allCases {
            let result = await Task.detached {FrontierInstaller().state(client)}.value
            status[client] = result
        }
        pending = false
    }
    private func change(_ client: FrontierClient) {
        let add = status[client] == .ready
        pending = true
        Task {
            let result = await Task.detached {FrontierInstaller().change(client,connect:add)}.value
            status[client] = result
            pending = false
        }
    }
    private func showApps() {
        shell.startGuide(step:.apps)
    }
    private func caption(_ result: FrontierLink?) -> String {
        switch result {
        case .none:return w("Перевірка…","Проверка…","Checking…","בבדיקה…")
        case .missing:return w("Клієнт CLI не знайдено","Клиент CLI не найден","CLI not installed here","לקוח CLI לא נמצא")
        case .ready:return w("Готовий до підключення","Готов к подключению","Ready to connect","מוכן לחיבור")
        case .linked:return w("Міст MCP додано","Мост MCP добавлен","MCP bridge installed","גשר MCP נוסף")
        case .other:return w("Ім’я вже використовується","Имя уже используется","Name already in use","השם כבר בשימוש")
        case .modified:return w("Перевір підпис або версію CLI","Проверь подпись или версию CLI","Check CLI signature or version","יש לבדוק את חתימת הלקוח או את הגרסה")
        case .timeout:return w("Не вдалося перевірити","Не удалось проверить","Check failed","הבדיקה נכשלה")
        }
    }
    private func action(_ client: FrontierClient) -> String {
        status[client] == .linked ? w("Прибрати міст","Убрать мост","Remove bridge","הסרת הגשר") :
            w("Підключити","Подключить","Connect","חיבור")
    }
    private func row(_ client: FrontierClient) -> some View {
        HStack(spacing:12) {
            Image(systemName:client == .codex ? "terminal" : "sun.max")
                .font(.title3).frame(width:36,height:36).foregroundStyle(Color.plum)
                .background(Color.accent.opacity(0.14),in:RoundedRectangle(cornerRadius:11))
            VStack(alignment:.leading,spacing:3) {
                Text(client.name).font(.system(size:14,weight:.semibold))
                Text(caption(status[client])).font(.system(size:12))
                    .foregroundStyle(status[client] == .linked ? Color.aqua : Color.muted)
            }
            Spacer()
            if status[client] == .linked || status[client] == .ready {
                Button(action(client)) {selected = client}
                    .controlSize(.large).disabled(pending)
                    .accessibilityLabel(action(client) + " · " + client.name)
            }
        }.padding(13).background(Color.surface,in:RoundedRectangle(cornerRadius:15))
    }

    var body: some View {
        VStack(alignment:.leading,spacing:14) {
            HStack {
                Text("bOS  /  Frontier").font(.system(size:12,weight:.semibold,design:.monospaced)).foregroundStyle(Color.plum)
                Spacer()
                if pending {Image(systemName:"circle.dotted").symbolEffect(.pulse)}
                Button {Task {await check()}} label:{Image(systemName:"arrow.clockwise")}.disabled(pending).help(w.retry)
                Button {dismiss()} label:{Image(systemName:"xmark")}.help(w.close).keyboardShortcut(.cancelAction)
            }.buttonStyle(.plain)
            Text(w.setUp).font(.system(size:21,weight:.semibold))
            Text(w("Міст додає інструменти bOS у твій локальний клієнт. Доступ до робочих даних ти надаєш окремо.",
                "Мост добавляет инструменты bOS в локальный клиент. Доступ к рабочим данным ты даёшь отдельно.",
                "Add bOS tools to your local client. You grant access to work data separately.",
                "הגשר מוסיף כלי bOS ללקוח המקומי. גישה לנתוני העבודה ניתנת בנפרד."))
                .foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
            ForEach(FrontierClient.allCases) {client in row(client)}
            HStack {
                Button(w("Мої інструменти","Мои инструменты","My tools","הכלים שלי"),action:showApps)
                Button(w("Налаштувати ChatGPT…","Настроить ChatGPT…","Set up ChatGPT…","הגדרת ChatGPT…")) {
                pending=true
                Task {
                    let current=await Task.detached {WorkSetup.call()}.value
                    defer{pending=false}
                    guard current.canJoin,let owner=current.owner,let email=current.email else{
                        let alert=NSAlert()
                        alert.messageText=w("Увійди в ChatGPT і відкрий Codex","Войди в ChatGPT и открой Codex","Sign in to ChatGPT and open Codex","יש להיכנס ל־ChatGPT ולפתוח את Codex")
                        alert.runModal()
                        return
                    }
                    let note=NSAlert()
                    note.messageText=email
                    note.informativeText=w("Додати 2 плагіни, 4 чати й міст bos-company? Якщо чат інсталяції порожній, bOS надішле стартовий запит у ChatGPT.",
                       "Добавить 2 плагина, 4 чата и мост bos-company? Если чат установки пустой, bOS отправит стартовый запрос в ChatGPT.",
                       "Set up 2 plugins, 4 chats and bos-company? bOS sends a setup prompt to ChatGPT if the installation chat is empty.",
                       "להגדיר שני תוספים, ארבע שיחות ואת bos-company? אם שיחת ההתקנה ריקה, תישלח בקשת פתיחה ל־ChatGPT.")
                    note.addButton(withTitle:w.connect)
                    note.addButton(withTitle:w.cancel)
                    if note.runModal() == .alertFirstButtonReturn {
                        shell.startGuide(profile:owner,mode:.create,step:.domain)
                    }
                }
                }
            }.disabled(pending)
            Text(w("Відкрий новий чат агента й попроси виконати bos_pair. У bOS введи код лише зі свого Mac, вибери зведення й час доступу.",
                "Открой новый чат и попроси агента выполнить bos_pair. В bOS введи код только со своего Mac, выбери сводки и срок доступа.",
                "Open a new agent chat and request bos_pair. Only use a code from your own Mac. Choose summaries and an expiry in bOS.",
                "בשיחה חדשה עם הסוכן יש לבקש bos_pair. השתמשו רק בקוד שהגיע מה־Mac שלכם ובחרו סיכומים וזמן גישה."))
                .lineSpacing(2).fixedSize(horizontal:false,vertical:true)
            HStack {
                Text("Skydive").fontWeight(.semibold)
                Text("·  ChatGPT  ·  macOS 26+").foregroundStyle(Color.muted)
                Spacer()
                Button(w.agents + "   ⌘7") {dismiss();shell.open(.agents)}
                    .disabled(!shell.authenticated).buttonStyle(.borderedProminent).controlSize(.large).tint(Color.accent)
            }.padding(.top,4)
        }
        .padding(24).frame(width:490).background(Color.canvas).foregroundStyle(Color.ink)
        .preferredColorScheme(.dark).task{await check()}
        .confirmationDialog(selected.map{action($0) + " · " + $0.name} ?? "",
            isPresented:Binding(get:{selected != nil},set:{if !$0 {selected = nil}}),
            titleVisibility:.visible,presenting:selected) {client in
            Button(action(client),role:status[client] == .linked ? .destructive : nil) {change(client)}
            Button(w.cancel,role:.cancel) {}
        } message:{client in
            Text(status[client] == .linked ?
                w("Прибере конфігурацію bos-company. Заверши чинні сесії в меню доступу агентів.",
                  "Уберёт настройку bos-company. Заверши активные сеансы в меню доступа.",
                  "Removes the bos-company entry. Revoke any active sessions under Agent access.",
                  "ההגדרה תוסר. יש לבטל גישה פעילה דרך ניהול הסוכנים.") :
                w("Додати bos-company в налаштування користувача для всіх проєктів цього клієнта?",
                  "Добавить bos-company в настройки пользователя для всех проектов клиента?",
                  "Add bos-company to user settings for all projects in this client?",
                  "להוסיף את bos-company להגדרות המשתמש בכל הפרויקטים של לקוח זה?"))
        }
    }
}

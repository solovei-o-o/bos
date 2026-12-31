import AppKit
import LocalAuthentication
import SwiftUI

@MainActor struct WalletPanel: View {
    @ObservedObject var shell:WindowBridge
    let session:Seat
    private enum Mode {case add, restore, backup, sign}
    @ViewState private var index:TreasuryIndex?
    @ViewState private var orders:[WalletInstruction]=[]
    @ViewState private var family=""
    @ViewState private var mode:Mode = .add
    @ViewState private var password=""
    @ViewState private var repeatPassword=""
    @ViewState private var name=""
    @ViewState private var busy=false
    @ViewState private var issue=""
    @ViewState private var info=""
    @ViewState private var selected:WalletInstruction?
    @ViewState private var acknowledged=false
    @ViewState private var vault:WalletVault?
    @ViewState private var operation:Task<Void,Never>?
    @Environment(\.dismiss) private var dismiss
    private var w:ShellLanguage {shell.words}
    private var now:Int64 {Int64(Date().timeIntervalSince1970*1000)}
    private var exists:Bool {vault?.exists == true}
    private var creating:Bool {!exists && mode == .add}
    private var label:String {
        if mode == .sign {return w("Підписати й надіслати","Подписать и отправить","Sign and send","חתימה ושליחה")}
        if mode == .restore {return w("Відновити з файлу","Восстановить из файла","Restore from file","שחזור מקובץ")}
        if mode == .backup {return w("Зберегти копію","Сохранить копию","Save backup","שמירת גיבוי")}
        if creating {return w("Створити й зберегти копію","Создать и сохранить копию","Create and save backup","יצירה ושמירת גיבוי")}
        if !family.isEmpty,index?.account(family)?.link != nil {
            return w("Створити підгаманець","Создать подкошелёк","Create subwallet","יצירת ארנק משנה")
        }
        return w("Підключити або додати адресу","Подключить или добавить адрес","Connect or add an address","חיבור או הוספת כתובת")
    }
    private func clear(){
        password="";repeatPassword="";acknowledged=false;selected=nil;mode = .add
    }
    private func present(_ type:Mode){
        clear();issue="";info="";mode=type
    }
    private func check()async throws {
        try Task.checkCancellation()
        guard shell.vaultSession === session,await session.current() else {throw WalletFailure.unavailable}
    }
    private func reload()async throws {
        let current=try await session.accounts()
        try await check()
        let store=try WalletVault(company:current.workspace,seat:current.seat)
        index=current;vault=store
        if current.transfersEnabled {
            let rows=try await session.paymentList()
            try await check()
            orders=rows.filter { order in
                order.canSign && current.account(order.sender)?.link?.source == "core"
            }
        }
    }
    private func run(_ execute:@escaping @MainActor ()async throws->Void){
        guard !busy else {return}
        busy=true;issue="";info=""
        operation=Task {
            defer {busy=false;password="";repeatPassword="";acknowledged=false}
            do {try await execute()}
            catch WalletFailure.declined {return}
            catch WalletFailure.key {
                issue=w("Потрібно від 14 символів і щонайменше 6 різних знаків.","Нужно от 14 символов и не менее 6 разных знаков.","Use at least 14 characters and 6 different characters.","נדרשים 14 תווים לפחות, מתוכם 6 שונים.")
            }
            catch WalletFailure.locked {
                issue=w("Неправильний пароль або пошкоджена копія.","Неверный пароль или повреждённая копия.","Incorrect password or damaged backup.","סיסמה שגויה או גיבוי פגום.")
            }
            catch WalletFailure.backup {
                issue=w("Виберіть зашифровану копію .boswallet або новий шлях для збереження.","Выберите файл .boswallet или новое имя для сохранения.","Choose an encrypted .boswallet file or a new backup path.","בחרו קובץ גיבוי מוצפן או נתיב חדש.")
            }
            catch WalletFailure.mismatch {
                issue=w("Адреса чи реквізити відрізняються. Дію зупинено.","Адрес или реквизиты отличаются. Действие остановлено.","Address or payment details differ. Stopped.","פרטי התשלום או הכתובת אינם תואמים. הפעולה נעצרה.")
            }
            catch {
                if mode == .sign {
                    issue=w("Перевірте стан доручення і TxID у реєстрі. Не дублюйте оплату.","Проверьте поручение и TxID в реестре. Не дублируйте платёж.","Check the instruction and transaction ID. Do not repeat the payment.","בדקו את סטטוס ההוראה ומזהה העסקה. אין לחזור על התשלום.")
                    selected=nil;mode = .add
                } else {issue=w("Не вдалося завершити дію. Перевірте доступ і стан гаманця.","Не удалось завершить действие. Проверьте доступ и статус кошелька.","Could not finish. Check access and wallet status.","לא ניתן להשלים. בדקו הרשאות ומצב ארנק.")}
                try? await reload()
            }
        }
    }
    private func authorize(_ reason:String)async throws {
        try await check()
        let la=LAContext()
        guard la.canEvaluatePolicy(.deviceOwnerAuthentication,error:nil),
              (try? await la.evaluatePolicy(.deviceOwnerAuthentication,localizedReason:reason))==true else {throw WalletFailure.declined}
        try await check()
    }
    private func path(restore:Bool)throws->URL {
        if restore {
            let panel=NSOpenPanel()
            panel.allowsMultipleSelection=false;panel.canChooseDirectories=false
            guard panel.runModal() == .OK,let url=panel.url else {throw WalletFailure.declined}
            guard url.pathExtension.lowercased()=="boswallet" else {throw WalletFailure.backup}
            return url
        }
        let panel=NSSavePanel()
        panel.nameFieldStringValue="Workspace-\(UUID().uuidString.prefix(6)).boswallet"
        panel.message=w("Збережіть цю зашифровану копію окремо від пароля.","Храните зашифрованную копию отдельно от пароля.",
                        "Keep this encrypted backup separate from the password.","שמרו את הגיבוי המוצפן בנפרד מהסיסמה.")
        guard panel.runModal() == .OK,let url=panel.url else {throw WalletFailure.declined}
        guard url.pathExtension.lowercased()=="boswallet",!FileManager.default.fileExists(atPath:url.path) else {throw WalletFailure.backup}
        return url
    }
    private func link(_ old:TreasuryIndex,_ store:WalletVault,_ secret:String,_ title:String)async throws {
        let current=try await session.accounts()
        guard current.workspace==old.workspace,current.seat==old.seat else {throw WalletFailure.mismatch}
        let result=try await Task.detached(priority:.userInitiated){
            try store.withKeys(secret){ keys -> (String,Int,String) in
                let root=try keys.address(0)
                let slot=try current.next(root)
                return (root,slot,try keys.address(slot))
            }
        }.value
        let (root,slot,address)=result
        family=root
        try await check()
        let first=ISO8601DateFormatter().string(from:Date().addingTimeInterval(-30*86400)).prefix(10)
        let details=WalletDetails(name:title,address:address,family:root,slot:slot,since:String(first))
        if slot>0 {
            let alert=NSAlert()
            alert.messageText=w("Підключити підгаманець?","Подключить подкошелёк?","Connect subwallet?","לחבר ארנק משנה?")
            alert.informativeText=[title,TronKeys.path(slot),address].joined(separator:"\n")
            alert.addButton(withTitle:w.connect)
            alert.addButton(withTitle:w.cancel)
            guard alert.runModal() == .alertFirstButtonReturn else {throw WalletFailure.declined}
        }
        let c=try await session.registration(details)
        let expected=try c.expected(origin:session.addressOrigin,workspace:current.workspace,address:address,family:root,index:slot,now:now)
        let pair=try await Task.detached(priority:.userInitiated){
            try store.withKeys(secret){ keys -> (String,String?) in
                (try keys.prove(slot:slot,challenge:c,expected:expected),slot>0 ? try keys.prove(slot:0,challenge:c,expected:expected):nil)
            }
        }.value
        try await check()
        try await session.link(details,c,pair.0,pair.1)
        name=""
        info=w("Підключено","Подключено","Connected","חובר")+" · "+TronKeys.path(slot)+"\n"+address
    }
    private func save() async throws {
        guard let vault,let index else {throw WalletFailure.invalid}
        let title=name.trimmingCharacters(in:.whitespacesAndNewlines)
        let secret=password
        if creating&&secret != repeatPassword {throw WalletFailure.key}
        let task=mode
        let target = task == .backup || !exists ? try path(restore:task == .restore):nil
        try await authorize(label)
        if let target {
            switch task {
            case .backup:
                try await Task.detached(priority:.userInitiated){try vault.backup(password:secret,to:target)}.value
                info=w("Копію збережено","Копия сохранена","Backup saved","הגיבוי נשמר")
            case .restore:
                family=try await Task.detached(priority:.userInitiated){try vault.restore(password:secret,backup:target)}.value
                info=w("Гаманець відновлено","Кошелёк восстановлен","Wallet restored","הארנק שוחזר")+"\n"+family
            case .add:
                family=try await Task.detached(priority:.userInitiated){try vault.create(password:secret,backup:target)}.value
            case .sign: throw WalletFailure.invalid
            }
            try await check()
        }
        if task == .add {try await link(index,vault,secret,title)}
        clear()
        shell.refreshWallet()
        try await reload()
    }
    private func review(_ row:WalletInstruction)async throws {
        let detail:WalletInstruction
        if row.state=="quoted" {detail=row} else {detail=try await session.price(row)}
        _=try detail.verified(now:now)
        try await check()
        present(.sign);selected=detail
    }
    private func sendFunds()async throws {
        guard let selected,acknowledged,let vault,let account=index?.account(selected.sender),account.active,
              let source=account.link,source.source=="core" else {throw WalletFailure.invalid}
        let payload=try selected.verified(now:now)
        let secret=password
        try await authorize(label+" · "+selected.display+"\n"+selected.recipient)
        let timestamp=now
        let proof=try await Task.detached(priority:.userInitiated){
            try vault.withKeys(secret){keys in
                guard try keys.address(0)==source.family else {throw WalletFailure.mismatch}
                return try keys.approve(payload,slot:source.slot,now:timestamp)
            }
        }.value
        try await check()
        _=try selected.verified(now:now)
        try await session.transmit(selected,signature:proof)
        clear()
        shell.refreshWallet()
        info=w("Перевірте результат у мережі. Звірка стане доступною після підтвердження.",
           "Проверьте результат в сети. Сверка станет доступной после подтверждения.",
           "Check the network result. Reconcile after confirmation.","בדקו את התוצאה ברשת. ההתאמה תתאפשר לאחר אישור.")+"\n"+payload.tx
        try await reload()
    }
    private var passwordArea:some View {
        VStack(alignment:.leading,spacing:8) {
            SecureField(w("Пароль гаманця","Пароль кошелька","Wallet password","סיסמת הארנק"),text:$password)
            if creating {
                SecureField(w("Повторіть пароль","Повторите пароль","Repeat password","אימות סיסמה"),text:$repeatPassword)
                Text(w("Від 14 символів. Збережіть пароль і резервну копію окремо. Без обох доступ не відновити.",
                  "От 14 символов. Храните пароль и резервную копию раздельно. Для восстановления нужны оба.",
                  "Use at least 14 characters. Store the password and backup separately. Both are required to recover.",
                  "לפחות 14 תווים. לשחזור נדרשים גם הסיסמה וגם הגיבוי. יש לשמור אותם בנפרד."))
                    .font(.caption).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
            }
        }.textFieldStyle(.roundedBorder).controlSize(.large)
    }
    private func details(_ row:WalletInstruction)->some View {
        VStack(alignment:.leading,spacing:12) {
            Text(row.display).font(.title.monospacedDigit().weight(.semibold)).foregroundStyle(Color.aqua)
            Text(row.vendor+" · "+row.invoice).font(.headline)
            Text(row.proposed.name+" → "+(row.reviewer?.name ?? "—")).font(.callout).foregroundStyle(Color.muted)
            Divider()
            key(w("З адреси","С адреса","From","מאת"),row.sender)
            key(w("На адресу","На адрес","To","אל"),row.recipient)
            key(w("Контракт USDT","Контракт USDT","USDT contract","חוזה USDT"),TransferReview.usdtContract)
            key(w("Ліміт Energy","Лимит Energy","Energy limit","מגבלת אנרגיה"),row.limit)
            Text(w("За Bandwidth можливе окреме списання TRX. Повернути переказ у мережі неможливо.",
                "Возможны отдельные расходы TRX за Bandwidth. Перевод в сети необратим.",
                "Bandwidth may cost extra TRX. Network transfers are irreversible.",
                "רוחב פס עשוי לעלות TRX נוספים. העברות ברשת אינן ניתנות לביטול."))
                .foregroundStyle(Color.muted).font(.caption).fixedSize(horizontal:false,vertical:true)
            if let quote=row.quote {
                key("TxID",quote.tx)
                Text(Date(timeIntervalSince1970:Double(quote.expiration)/1000),style:.timer)
                    .foregroundStyle(Color.plum).monospacedDigit()
            }
            passwordArea
            Toggle(w("Перевірив отримувача, суму й ліміт","Проверил получателя, сумму и лимит",
                   "I verified the recipient, amount and limit","בדקתי את פרטי הנמען, הסכום והמגבלה"),isOn:$acknowledged)
            Button(label){run {try await sendFunds()}}.buttonStyle(.borderedProminent).tint(Color.accent)
                .disabled(!acknowledged||password.isEmpty)
                .controlSize(.large)
            Button(w.cancel){present(.add);run {try await reload()}}
        }
    }
    private func key(_ label:String,_ value:String)->some View {
        VStack(alignment:.leading,spacing:4) {
            Text(label).font(.caption).foregroundStyle(Color.muted)
            Text(value).font(.system(size:12,design:.monospaced)).textSelection(.enabled).fixedSize(horizontal:false,vertical:true)
                .environment(\.layoutDirection,.leftToRight)
        }
    }
    @ViewBuilder private var actions:some View {
        if exists && mode == .add {
            ForEach(orders){order in
                VStack(alignment:.leading,spacing:6){
                    Text(order.vendor+" · "+order.invoice).lineLimit(2)
                    Text(order.display).font(.title3.weight(.semibold)).foregroundStyle(Color.aqua)
                    key(w("Отримувач","Получатель","Recipient","נמען"),order.recipient)
                    Button(w("Перевірити до підпису","Проверить до подписи","Review before signing","בדיקה לפני חתימה")){
                        run {try await review(order)}
                    }
                }.padding(14).frame(maxWidth:.infinity,alignment:.leading)
                    .background(Color.surface,in:RoundedRectangle(cornerRadius:12))
            }
        }
        if mode == .add {
            Text(exists ? w("Підгаманці","Подкошельки","Subwallets","ארנקי משנה") :
                w("Новий гаманець","Новый кошелёк","New wallet","ארנק חדש")).font(.title3.weight(.semibold))
            Text(exists ? w("Кожен підгаманець має свою адресу TRON. Усі адреси відновлюються з однієї копії.",
                            "У каждого подкошелька свой адрес TRON. Все адреса восстанавливаются из одной копии.",
                            "Each subwallet has its own TRON address. A single backup restores the whole family.",
                            "לכל ארנק משנה כתובת TRON משלו. גיבוי אחד משחזר את כולם.") :
                         w("Ключі створюються на цьому Mac. Для обліку компанія отримає публічну адресу й підтвердження підпису.",
                            "Ключи создаются на этом Mac. Компания получит публичный адрес и подтверждение подписи.",
                            "Keys are created on this Mac. The company receives a public address and proof of control.",
                            "המפתחות נוצרים ב־Mac הזה. לחברה יועברו כתובת ציבורית והוכחת חתימה."))
                .foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
            TextField(w("Назва для команди","Название для команды","Team label","שם לצוות"),text:$name)
                .textFieldStyle(.roundedBorder).controlSize(.large)
        } else {
            Text(label).font(.title3.weight(.semibold))
        }
        passwordArea
        Button(label){run {try await save()}}.controlSize(.large).buttonStyle(.borderedProminent).tint(Color.accent)
            .disabled(password.isEmpty || (creating && (password.count<14 || password != repeatPassword)) ||
                      (mode == .add && (name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || name.count>70)))
        if mode != .add {
            Button(w.cancel){present(.add)}
        } else if exists {
            Button(w("Експортувати зашифровану копію","Сохранить зашифрованную копию","Export encrypted backup","ייצוא גיבוי מוצפן")){present(.backup)}
        } else {
            Button(w("Маю копію .boswallet","Есть копия .boswallet","Restore a .boswallet backup","שחזור מגיבוי .boswallet")){present(.restore)}
        }
        if mode == .add, let index {
            ForEach(index.wallets.filter{$0.link?.source=="core"}){row in
                Divider()
                Text(row.name).font(.headline)
                key(TronKeys.path(row.link!.slot),row.address)
                if let total=row.balance {Text(WalletInstruction.decimal(total)+" USDT").font(.callout)}
            }
        }
    }
    var body:some View {
        VStack(spacing:0){
            HStack(spacing:14) {
                Image(systemName:"lock.shield").font(.title2).foregroundStyle(Color.plum)
                VStack(alignment:.leading,spacing:4) {
                    Text(w("Гаманці","Кошельки","Wallets","ארנקים")+" · TRON").font(.headline)
                    Text("Trust Wallet Core 4.11.2").font(.caption).foregroundStyle(Color.muted)
                }
                Spacer()
                if busy {ProgressView().controlSize(.small)}
                Button(w.close){dismiss()}.disabled(busy).keyboardShortcut(.cancelAction)
            }.padding(18)
            Divider()
            ScrollView{
                VStack(alignment:.leading,spacing:14){
                    if !info.isEmpty {Text(info).foregroundStyle(Color.aqua).textSelection(.enabled)}
                    if !issue.isEmpty {Text(issue).foregroundStyle(.orange)}
                    if let selected {details(selected)}
                    else if index != nil {actions}
                    else if !busy {Button(w.retry){run {try await reload()}}}
                }.frame(maxWidth:.infinity,alignment:.leading).padding(19).disabled(busy)
            }
        }.frame(width:shell.compact ? 374:524,height:shell.compact ? 490:510)
         .background(Color.canvas).foregroundStyle(Color.ink)
         .interactiveDismissDisabled(busy)
         .onAppear{run {try await reload()}}
         .onDisappear{operation?.cancel();clear()}
         .onReceive(NSWorkspace.shared.notificationCenter.publisher(for:NSWorkspace.sessionDidResignActiveNotification)){_ in
             operation?.cancel();clear();dismiss()
         }
    }
}

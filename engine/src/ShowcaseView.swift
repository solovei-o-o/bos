import SwiftUI
import AppKit
import WebKit

private typealias DemoValue<Value> = SwiftUI.State<Value>
private struct Screen:NSViewRepresentable {
    let web:WKWebView
    func makeNSView(context:Context)->WKWebView {web}
    func updateNSView(_ view:WKWebView,context:Context){}
}
private extension Color {
    static let night=Color(red:0.048,green:0.061,blue:0.09)
    static let violet=Color(red:0.733,green:0.688,blue:1)
    static let mint=Color(red:0.399,green:0.89,blue:0.766)
}
struct ShowcaseView:View {
    @ObservedObject var demo:Exhibit
    var leave:(()->Void)?=nil
    @DemoValue private var askReset:String?
    @DemoValue private var help=false
    private var w:Lines {demo.w}
    private var guide:String {
        if !demo.note.isEmpty{return demo.note}
        let s=demo.step
        if s.done && s.steps==5 {
            return w("Сесію завершено. Спільний перегляд, вправа, підпис і завдання підтверджені.",
              "Сессия завершена. Совместный просмотр, упражнение, подпись и задача подтверждены.",
              "Session complete. Shared view, exercise, signature and task confirmed.",
              "המפגש הושלם. צפייה משותפת, תרגול, חתימה ומשימה אושרו.")
        }
        if !s.assigned {
            return w("Натисни на Kumo у 3D для чату. Правий клік відкриє дії. Потім отримай завдання.",
              "Нажми на Kumo в 3D для чата. Правый клик откроет действия. Затем получи задачу.",
              "Click Kumo in 3D to chat. Right-click for actions, then receive your task.",
              "לחצו על Kumo במרחב לשיחה. לחצן ימני פותח פעולות. לאחר מכן קבלו משימה.")
        }
        if !s.coViewed {
            return w("У діалозі зліва вибери … → Custom URL. Запроси клієнта й підтвердь справа.",
              "В диалоге слева выбери … → Custom URL. Пригласи клиента и подтверди справа.",
              "In the left chat, open … → Custom URL. Invite your customer and accept on the right.",
              "בשיחה משמאל בחרו … ואז Custom URL. הזמינו את הלקוח ואשרו בצד הימני.")
        }
        if s.exercise=="sent" {
            return w("Зліва відкрий «Поміч» і перевір відповідь клієнта.","Слева открой «Помощь» и проверь ответ клиента.",
              "Open Support on the left to review the customer’s response.","פתחו תמיכה בצד שמאל כדי לבדוק את תשובת הלקוח.")
        }
        if s.exercise != "approved" {
            return w("Покажи точку на графіку й зупини перегляд. Справа відкрий «Поміч» та виконай вправу.",
              "Отметь точку на графике и останови просмотр. Справа открой «Помощь» и выполни упражнение.",
              "Mark the chart, then stop sharing. Open Support on the right and submit the exercise.",
              "סמנו נקודה בגרף והפסיקו את השיתוף. פתחו תמיכה מימין ושלחו את התרגיל.")
        }
        if !s.signed {
            return w("Справа відкрий «Файли» й підпиши план як Марта · DEMO.",
                "Справа открой «Файлы» и подпиши план как Марта · DEMO.",
                "On the right, open Files and sign the plan as Marta · DEMO.",
                "פתחו קבצים מימין וחתמו על התכנית בתור מרתה · DEMO.")
        }
        return w("Повернися до завдання, запиши висновок і познач його виконаним.",
          "Вернись к задаче, запиши вывод и отметь её выполненной.",
          "Return to the task, add your conclusion and mark it complete.",
          "חזרו למשימה, רשמו מסקנה וסמנו שהסתיימה.")
    }
    private var toolbar:some View {
        HStack(spacing:leave==nil ? 12:8) {
            if let leave{
                Button(action:leave){Label(w("Тур","Тур","Tour","סיור"),systemImage:"chevron.backward")}
                    .help(w("До показу діалогу","К показу диалога","Back to conversation demo","חזרה להדגמת השיחה"))
            }
            HStack(spacing:8){
                Image(systemName:"cube.transparent.fill").font(.system(size:17)).foregroundStyle(Color.violet)
                if leave==nil{Text("Money Station").font(.system(size:14,weight:.semibold))}
                Text("DEMO").font(.system(size:10,weight:.bold,design:.monospaced))
                    .padding(.vertical,4).padding(.horizontal,6).background(Color.mint.opacity(0.13),in:RoundedRectangle(cornerRadius:6)).foregroundStyle(Color.mint)
            }.fixedSize()
            Spacer(minLength:0)
            Picker("",selection:$demo.mode){
                ForEach(StageView.allCases,id:\.self){page in
                    Label(w.title(page),systemImage:page.icon).tag(page)
                }
            }.labelsHidden().pickerStyle(.segmented).frame(minWidth:340,idealWidth:520,maxWidth:640)
                .disabled(!demo.ready).onChange(of:demo.mode){_,next in demo.note="";demo.openRole(next)}
            Spacer(minLength:0)
            Button {demo.go("playback")} label:{Image(systemName:"play.rectangle.on.rectangle")}
                .help(w("Повтор дій команди","Повтор действий команды","Team playback","שחזור פעולות הצוות"))
                .disabled(!demo.ready).keyboardShortcut("6",modifiers:.command)
            Button {demo.go("pilot")} label:{Label("Kumo",systemImage:"sparkles")}
                .disabled(!demo.ready).foregroundStyle(Color.violet).keyboardShortcut("k",modifiers:[.command,.shift])
            Menu {
                Button("bOS Workspace"){demo.go("space")}.keyboardShortcut("1",modifiers:.command)
                Button("bOS Finance"){demo.openFinance()}.keyboardShortcut("7",modifiers:.command)
                Button("bOS Core"){demo.go("core3d")}.keyboardShortcut("2",modifiers:.command)
                Button(w.client){demo.pair()}.keyboardShortcut("3",modifiers:.command)
                Button(w.title(.customer)){demo.mode = .customer}.keyboardShortcut("4",modifiers:.command)
                Button(w.title(.colleague)){demo.mode = .colleague}.keyboardShortcut("5",modifiers:.command)
                Divider()
                Button(demo.assigned==nil ? w.arrival:w.result){demo.arrival()}
                Button(w("Підказки","Подсказки","Hints","רמזים")){help.toggle()}
                Divider()
                ForEach(["uk","en","he","ru"],id:\.self){key in
                    Button(["uk":"Українська","en":"English","ru":"Русский","he":"עברית"][key] ?? key) {
                        if key != demo.lang {askReset=key}
                    }
                }
            } label:{Image(systemName:"ellipsis.circle")}.fixedSize().menuStyle(.borderlessButton)
                .help(w("Швидкі дії","Быстрые действия","Quick actions","פעולות מהירות")).disabled(!demo.ready)
            Button {askReset=demo.lang} label:{Image(systemName:"arrow.counterclockwise")}.help(w.reset)
        }.controlSize(leave==nil ? .large:.regular).padding(.horizontal,16).padding(.leading,leave==nil ? 0:60).frame(height:54)
    }
    private var steps:some View {
        HStack(spacing:12) {
            Image(systemName:demo.step.steps==5 ? "checkmark.seal.fill":"sparkle").font(.system(size:19)).foregroundStyle(Color.violet)
            Text("\(demo.step.steps)/5").font(.system(size:12,weight:.semibold,design:.monospaced)).foregroundStyle(Color.mint)
            Text(guide).font(.system(size:13,weight:.medium)).lineLimit(3).fixedSize(horizontal:false,vertical:true)
            Spacer()
            if demo.step.steps==5 {
                Button(w.reset){askReset=demo.lang}
            } else if !demo.step.assigned || demo.step.signed && demo.step.exercise=="approved" && !demo.step.done {
                Button(demo.step.assigned ? w.result:w.arrival) {demo.arrival()}.disabled(demo.waiting)
            }else if demo.mode != .together {
                Button(w.client){demo.pair()}
            }
            Button{help=false}label:{Image(systemName:"xmark")}.buttonStyle(.plain)
                .help(w("Сховати","Скрыть","Hide","הסתרה"))
        }.controlSize(.large).padding(.horizontal,18).padding(.vertical,11)
        .frame(minHeight:51).background(Color.violet.opacity(0.07))
    }
    private var panes:some View {
        GeometryReader {size in
            let split=demo.mode == .together
            let side=split ? min(max(362,size.size.width*0.32),480):0
            let office=(demo.mode == .space || split)
            // Keep the 3D camera intact. Additional roles load on first use.
            ZStack(alignment:.leading){
                Screen(web:demo.employee).frame(width:office ? size.size.width-side:size.size.width,height:size.size.height)
                    .opacity(office ? 1:0).allowsHitTesting(office).accessibilityHidden(!office)
                Screen(web:demo.customer).frame(width:split ? side:size.size.width,height:size.size.height)
                    .opacity(split || demo.mode == .customer ? 1:0).offset(x:split ? size.size.width-side:0)
                    .allowsHitTesting(split || demo.mode == .customer).accessibilityHidden(!split && demo.mode != .customer)
                Screen(web:demo.colleague).frame(width:size.size.width,height:size.size.height)
                    .opacity(demo.mode == .colleague ? 1:0).allowsHitTesting(demo.mode == .colleague).accessibilityHidden(demo.mode != .colleague)
                if demo.mode == .buyer {Screen(web:demo.buyer).id("buyer").frame(width:size.size.width,height:size.size.height)}
                if demo.mode == .finance {Screen(web:demo.finance).id("finance").frame(width:size.size.width,height:size.size.height)}
                if split {Rectangle().fill(Color.violet.opacity(0.52)).frame(width:2).offset(x:size.size.width-side-1)}
            }.frame(width:size.size.width,height:size.size.height,alignment:.leading).clipped().environment(\.layoutDirection,.leftToRight)
        }
    }
    var body:some View {
        VStack(spacing:0){
            toolbar
            Divider()
            if demo.ready {
                panes.id(demo.resetID)
                if help && demo.mode != .buyer && demo.mode != .finance {steps}
            } else {
                VStack(spacing:18){
                    Image(systemName:"cube.transparent").font(.system(size:48)).foregroundStyle(Color.violet)
                    Text(demo.failed ? w.fall:w("Готуємо простір Money Station","Готовим пространство Money Station","Preparing Money Station","מכינים את Money Station"))
                        .font(.system(size:21,weight:.medium))
                    if demo.failed {Button(w.reset){demo.start(demo.lang)}.controlSize(.large)}
                    else{ProgressView().controlSize(.small)}
                    Text(w("Локальне демо · усі дані вигадані","Локальная демоверсия · все данные вымышлены",
                           "Local demo · all data is synthetic","הדגמה מקומית · כל הנתונים בדויים")).foregroundStyle(.secondary)
                }.frame(maxWidth:.infinity,maxHeight:.infinity)
            }
        }.background(Color.night).preferredColorScheme(.dark)
            .environment(\.layoutDirection,demo.lang=="he" ? .rightToLeft:.leftToRight)
            .alert(w.reset,isPresented:Binding(get:{askReset != nil},set:{_ in})) {
                Button(w.reset,role:.destructive){let lang=askReset ?? demo.lang;askReset=nil;help=true;demo.start(lang)}
                Button(w("Скасувати","Отмена","Cancel","ביטול"),role:.cancel){askReset=nil}
            } message:{
                Text(w("Цей показ закінчиться, усі ролі отримають чисту копію демо.",
                       "Этот показ завершится, все роли получат чистую копию демоверсии.",
                       "This session will end and every role will receive a fresh demo.",
                       "ההדגמה תסתיים וכל התפקידים יקבלו עותק חדש."))
            }
    }
}

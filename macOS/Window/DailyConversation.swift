import Foundation
import SwiftUI

// Shares DayGuide with the phone. The server is authoritative for who can see
// a task, which hours overlap and which revision the person actually accepted.
@MainActor final class NativeAgenda:ObservableObject {
    @Published private(set) var day:DayGuide?
    @Published private(set) var loading=false
    @Published private(set) var failure=false
    @Published var editing=false
    @Published var mood="skipMood"
    @Published var approach="keyFirst"
    @Published var wish=""
    @Published var preferred=""
    @Published var prefs=DayGuide.Preferences(alias:"",context:"",voice:"kind",
        rhythm:.init(custom:false,days:[false,true,true,true,true,true,false],start:600,end:1140,pause:840))
    private var generation=UUID()
    private var request:Task<Void,Never>?
    func stop(){
        generation=UUID();request?.cancel();request=nil
        day=nil;prefs.alias="";prefs.context="";wish="";preferred=""
        mood="skipMood";approach="keyFirst";loading=false
    }
    func receive(_ value:DayGuide) {
        day=value;editing=false;failure=false
        prefs=value.preferences
        mood=value.state.mood;approach=value.state.approach
        wish=value.state.wish;preferred=value.state.first ?? ""
    }
    func issue(_ seat:Seat,desk:NativeDesk,_ action:String?=nil,_ fields:[String:Any]=[:]) {
        guard !loading,desk.account === seat,!desk.restricted else{return}
        if action != nil && (day==nil || failure) {return}
        let payload=action.flatMap {day?.command($0,fields)}
        let id=generation
        loading=true
        request=Task {
            defer {if id==generation {loading=false}}
            do {
                let value:DayGuide=try await seat.native(.guide,payload)
                guard id==generation,!Task.isCancelled,desk.account === seat else{return}
                guard value.official.count==7,value.official.allSatisfy({$0==nil || $0?.count==2}),
                      value.preferences.rhythm.days.count==7 else {throw LinkError.invalid}
                receive(value)
                if action != nil {
                    desk.applyConversation(value)
                    if ["profile","accept","wish"].contains(action) {desk.cheer()}
                }
            }catch{
                guard id==generation,!Task.isCancelled else{return}
                // If another device changed today's plan, retry reads a new
                // revision. It must never resubmit a choice or start a timer.
                failure=true;day=nil
            }
        }
    }
}

struct DailyConversation:View {
    @ObservedObject var shell:WindowBridge
    @ObservedObject var desk:NativeDesk
    let account:Seat
    @StateObject private var flow=NativeAgenda()
    @Environment(\.dismiss) private var dismiss
    @ViewState var hoursStep=false
    @ViewState private var reset=false
    @ViewState private var confirmHours=false
    private var w:ShellLanguage {shell.words}
    private func t(_ key:String)->String {Lexicon.shared.text(key,w.lang)}
    private var continueTitle:String {w("Далі","Дальше","Continue","הבא")}
    private var acceptTitle:String {w("Зберегти","Сохранить","Save","שמירה")}
    private var back:String {w("Назад","Назад","Back","חזרה")}
    private var close:String {w("Закрити","Закрыть","Close","סגירה")}
    private func send(_ key:String,_ extra:[String:Any]=[:]){flow.issue(account,desk:desk,key,extra)}
    private func note(_ text:String)->some View {
        Text(verbatim:text).font(.system(size:14)).foregroundStyle(Color.muted).fixedSize(horizontal:false,vertical:true)
    }
    private func heading(_ label:String)->some View {
        Text(verbatim:label).font(.system(size:15,weight:.semibold)).foregroundStyle(Color.ink)
    }
    private func field(_ value:Binding<String>,_ hint:String,_ limit:Int)->some View {
        TextField(hint,text:value,axis:.vertical).lineLimit(1...4).textFieldStyle(.plain)
            .font(.system(size:15)).padding(12).background(Color.inset,in:RoundedRectangle(cornerRadius:10))
            .accessibilityLabel(hint)
            .onChange(of:value.wrappedValue){_,text in
                let clean=text.components(separatedBy:.controlCharacters).joined(separator:" ")
                var capped=String(clean.prefix(limit))
                while capped.utf16.count>limit {capped.removeLast()}
                if text != capped {value.wrappedValue=capped}
            }
    }
    private func option(_ code:String,_ key:String,_ selected:Binding<String>)->some View{
        let chosen=selected.wrappedValue==code
        return Button {selected.wrappedValue=code} label:{
            HStack(alignment:.firstTextBaseline,spacing:8){
                Image(systemName:chosen ? "checkmark.circle.fill":"circle").foregroundStyle(chosen ? Color.aqua:Color.muted)
                Text(t(key)).multilineTextAlignment(.leading).font(.system(size:14))
                Spacer(minLength:0)
            }.padding(11).frame(maxWidth:.infinity,minHeight:41)
                .background(chosen ? Color.plum.opacity(0.14):Color.inset,in:RoundedRectangle(cornerRadius:10))
                .contentShape(Rectangle())
        }.buttonStyle(.plain).accessibilityAddTraits(chosen ? .isSelected:[])
    }
    private func time(_ binding:Binding<Int>,_ label:String)->some View {
        // Wall-clock minutes in Kyiv, independent of the device's calendar,
        // locale, UTC offset or the current DST transition.
        let date=Binding<Date>(get:{Date(timeIntervalSince1970:TimeInterval(binding.wrappedValue*60))},set:{
            let raw=Int($0.timeIntervalSince1970/60)%1440
            binding.wrappedValue=(raw+1440)%1440
        })
        return DatePicker(label,selection:date,displayedComponents:.hourAndMinute)
            .environment(\.timeZone,TimeZone(secondsFromGMT:0)!).datePickerStyle(.stepperField)
    }
    private func duration(_ minutes:Int)->String{String(format:"%d:%02d",minutes/60,minutes%60)}
    private func weekday(_ index:Int,short:Bool)->String {
        let f=DateFormatter()
        f.locale=Locale(identifier:w.lang)
        return short ? f.shortStandaloneWeekdaySymbols[index]:f.standaloneWeekdaySymbols[index]
    }
    private func saveProfile(_ d:DayGuide) {
        hoursStep=false
        send("profile",["preferences":flow.prefs.fields,"officialRevision":d.officialRevision])
    }
    @ViewBuilder private func preferences(_ d:DayGuide)->some View {
        let r=flow.prefs.rhythm
        let hours=r.preview(d.official)
        if !hoursStep {
            heading(t("gdAlias"))
            field($flow.prefs.alias,w("Ім’я або псевдонім","Имя или псевдоним","Name or nickname","שם או כינוי"),32)
            heading(t("gdContext"))
            field($flow.prefs.context,t("gdExample"),160)
            note(t("gdOnlyMe"))
            Divider()
            heading(t("gdVoice"))
            option("kind","gdKind",$flow.prefs.voice)
            option("concise","gdConcise",$flow.prefs.voice)
            option("silent","gdSilent",$flow.prefs.voice)
        }else{
            heading(t("gdRhythm"))
            Toggle(t("gdCustom"),isOn:$flow.prefs.rhythm.custom).toggleStyle(.switch).tint(Color.accent)
            if r.custom {
                HStack(spacing:5) {
                    ForEach(0..<7,id:\.self) {i in
                        Button {flow.prefs.rhythm.days[i].toggle()} label:{
                            Text(weekday(i,short:true)).font(.system(size:13,weight:.medium)).lineLimit(1).minimumScaleFactor(0.68)
                                .frame(maxWidth:.infinity,minHeight:35)
                                .foregroundStyle(r.days[i] ? Color.canvas:Color.ink)
                                .background(r.days[i] ? Color.aqua:Color.inset,in:RoundedRectangle(cornerRadius:8))
                        }.buttonStyle(.plain).accessibilityLabel(weekday(i,short:false))
                            .accessibilityAddTraits(r.days[i] ? .isSelected:[])
                    }
                }
                time($flow.prefs.rhythm.start,w("Початок","Начало","Start","התחלה"))
                time($flow.prefs.rhythm.end,w("Кінець","Конец","End","סיום"))
                if r.duration>=360 {time($flow.prefs.rhythm.pause,t("gdLunch"))}
            }else{
                note(t("gdRoster"))
            }
            if r.valid {
                VStack(alignment:.leading,spacing:8) {
                    LabeledContent(t("gdNet"),value:duration(hours.mine))
                    LabeledContent(t("gdShared"),value:duration(hours.common))
                    ProgressView(value:Double(hours.common),total:Double(max(hours.mine,1))).tint(Color.aqua)
                        .accessibilityLabel(t("gdShared"))
                }.font(.system(size:14).monospacedDigit()).padding(13).background(Color.rail,in:RoundedRectangle(cornerRadius:12))
                note(t("gdFree"))
            }else{Text(t("gdInvalid")).foregroundStyle(Color.honey)}
            if d.setup && ["live","preview"].contains(d.state.stage) {note(t("gdEditNote"))}
        }
    }
    private func profileButtons(_ d:DayGuide)->some View {
        HStack {
            if hoursStep {
                NativeAction(label:back,symbol:"chevron.backward"){hoursStep=false}
            }else if d.setup {
                NativeAction(label:back,symbol:"chevron.backward"){flow.prefs=d.preferences;flow.editing=false}
            }
            Spacer()
            if !hoursStep {
                NativeAction(label:t("gdRhythm"),symbol:"arrow.forward",primary:true){hoursStep=true}
            }else{
                NativeAction(label:acceptTitle,symbol:"checkmark",primary:true){
                    if d.setup && ["live","preview"].contains(d.state.stage) {confirmHours=true}
                    else {saveProfile(d)}
                }.disabled(!flow.prefs.rhythm.valid)
            }
        }
    }
    @ViewBuilder private func updates(_ d:DayGuide)->some View{
        let s=d.summary
        if s.count>0 {
            LabeledContent(t("gdChats"),value:String(s.messages))
            LabeledContent(t("gdTasks"),value:String(s.jobs))
            LabeledContent(t("gdInvites"),value:String(s.meetings))
            ForEach(Array(s.items.prefix(5).enumerated()),id:\.offset){_,item in
                Divider()
                Button {
                    let target=NativeReturn.Item(kind:item.kind,label:item.label,at:item.at,id:item.id,day:item.day,room:item.room)
                    dismiss();shell.focus(target)
                } label:{
                    HStack(spacing:10){
                        Image(systemName:item.kind=="chat" ? "bubble.left":item.kind=="task" ? "checklist":item.kind=="meeting" ? "calendar":"flag")
                            .foregroundStyle(Color.plum)
                        Text(verbatim:item.label).multilineTextAlignment(.leading).lineLimit(3)
                        Spacer()
                        Image(systemName:"arrow.forward").foregroundStyle(Color.muted)
                    }.contentShape(Rectangle())
                }.buttonStyle(.plain)
            }
            note(t("gdReadNote"))
        }
        NativeAction(label:t("gdImpact"),symbol:"chart.line.uptrend.xyaxis",primary:true){send("seen",["through":s.through])}
    }
    @ViewBuilder private func contribution(_ d:DayGuide)->some View{
        let v=d.impact
        heading(t("gdWeek"))
        LabeledContent(w("Виконано","Выполнено","Completed","הושלמו"),value:String(v.completed))
        LabeledContent("XP",value:String(v.xp))
        if let goal=v.goal {
            heading(goal.title)
            note(goal.outcome)
            LabeledContent(t("gdWeeklyLink"),value:String(v.weeklyLinked))
        }
        if let sprint=v.sprint {
            heading(sprint.title)
            LabeledContent(t("gdMine"),value:"\(sprint.mine) / \(sprint.done)")
            if sprint.done>0 {ProgressView(value:Double(sprint.mine),total:Double(sprint.done)).tint(Color.aqua)}
        }
        ForEach(v.results.prefix(3)){item in
            HStack {Text(verbatim:item.title).lineLimit(2);Spacer();Text("+\(item.points) XP").foregroundStyle(Color.aqua)}
        }
        NativeAction(label:t("gdPlan"),symbol:"arrow.forward",primary:true){send("continue")}
    }
    @ViewBuilder private func dayPlan(_ d:DayGuide)->some View{
        let columns=[GridItem(.adaptive(minimum:155),spacing:9)]
        heading(t("gdMood"))
        LazyVGrid(columns:columns,alignment:.leading,spacing:7) {
            option("upbeat","gdUpbeat",$flow.mood)
            option("balanced","gdBalanced",$flow.mood)
            option("weary","gdWeary",$flow.mood)
            option("blue","gdBlue",$flow.mood)
            option("skipMood","gdSkip",$flow.mood)
        }
        heading(t("gdWant"))
        LazyVGrid(columns:columns,alignment:.leading,spacing:7) {
            option("keyFirst","gdKey",$flow.approach)
            option("easyStart","gdEasy",$flow.approach)
            option("deepWork","gdDeep",$flow.approach)
            option("nothing","gdNothing",$flow.approach)
        }
        if flow.approach=="nothing" {
            note(t("gdHug"))
        }else{
            if flow.mood=="weary" || flow.mood=="blue" {note(t("gdSoft"))}
            if !d.choices.isEmpty {
                Picker(t("gdPick"),selection:$flow.preferred) {
                    Text(t("gdPickAuto")).tag("")
                    ForEach(d.choices){item in Text(verbatim:item.title).tag(item.id)}
                }
            }
            heading(t("gdWish"))
            field($flow.wish,t("gdWishHint"),160)
            note(t("gdPersonalNote"))
        }
    }
    private var previewButton:some View {
        NativeAction(label:t("gdPreview"),symbol:"rectangle.3.group",primary:true){
            let first:Any=flow.preferred.isEmpty || flow.approach=="nothing" ? NSNull() as Any:flow.preferred as Any
            send("draft",["mood":flow.mood,"approach":flow.approach,"wish":flow.approach=="nothing" ? "":flow.wish,"first":first])
        }
    }
    @ViewBuilder private func agenda(_ d:DayGuide)->some View{
        let preview=d.state.stage=="preview"
        if preview && !d.route.isEmpty {note(t("gdExplain"))}
        ForEach(Array(d.route.enumerated()),id:\.element.id) {index,job in
            let done=job.status=="done"
            Button {
                dismiss();shell.focus(.init(kind:"task",label:job.title,at:"",id:job.id,day:job.day,room:nil))
            } label:{
                HStack(alignment:.top,spacing:12){
                    Text(done ? "✓":String(index+1)).foregroundStyle(done ? Color.aqua:Color.plum)
                    VStack(alignment:.leading,spacing:4){
                        heading(job.title)
                        if let step=job.step {note(step)}
                        note(job.day+"  ·  \(job.points) XP")
                    }
                    Spacer()
                    Image(systemName:"arrow.forward").foregroundStyle(Color.plum)
                }.padding(13).background(Color.rail,in:RoundedRectangle(cornerRadius:12)).contentShape(Rectangle())
            }.buttonStyle(.plain)
        }
        if !d.state.wish.isEmpty {
            if preview {heading(d.state.wish)}
            else {Toggle(d.state.wish,isOn:Binding(get:{d.state.wishDone},set:{send("wish",["done":$0])}))}
        }
        if preview {
            if d.next != nil && d.signal=="review" {
                note(t("gdAutoNote"))
                NativeAction(label:t("gdAuto"),symbol:"play.fill",primary:true){send("accept",["auto":true])}
            }
            if !["blocked","stale"].contains(d.signal) {
                NativeAction(label:d.signal=="rest" ? t("gdRest"):t("gdManual"),symbol:"checkmark"){send("accept",["auto":false])}
            }
        }else{
            if d.auto {NativeAction(label:t("gdPause"),symbol:"pause"){send("pause")}}
            if d.next != nil && ["ready","follow","press","paused","break"].contains(d.signal) {
                NativeAction(label:t("gdResume"),symbol:"play.fill",primary:true){
                    send(["ready","follow"].contains(d.signal) ? "drive":"resume")
                }
            }
            if d.route.isEmpty {NativeAction(label:w.plan,symbol:"checklist"){dismiss();shell.open(.plan)}}
        }
        NativeAction(label:t("gdReplan"),symbol:"arrow.counterclockwise"){send("adjust")}
        Button(t("gdReset")){reset=true}.buttonStyle(.plain).foregroundStyle(Color.muted)
    }
    @ViewBuilder private func contents(_ d:DayGuide)->some View {
        if flow.editing || !d.setup {
            preferences(d)
        }else{
            switch d.state.stage {
            case "updates":updates(d)
            case "impact":contribution(d)
            case "plan":dayPlan(d)
            default:agenda(d)
            }
        }
    }
    private func head(_ d:DayGuide)->some View {
        let gentle=d.gentle || d.state.stage=="plan" && (["weary","blue"].contains(flow.mood) || flow.approach=="nothing")
        return HStack(spacing:12){
            Pilot(pilot:shell.pilot,size:64,animate:!desk.quiet,bright:desk.celebrating || d.signal=="complete",sad:gentle)
            VStack(alignment:.leading,spacing:3) {
                heading(d.pilotName)
                note(t(hoursStep ? "gdTeamHours":flow.editing ? "gdWelcome":d.prompt))
            }
            Spacer(minLength:0)
        }
    }
    var body:some View {
        VStack(spacing:0){
            HStack(spacing:9){
                Text(t(flow.editing ? "gdMyProfile":flow.day?.stageKey ?? "gdMeet")).font(.system(size:19,weight:.semibold))
                Spacer()
                if let d=flow.day,d.setup,!flow.editing {
                    NativeAction(label:t("gdMyProfile"),symbol:"slider.horizontal.3",compact:true){flow.editing=true}.disabled(flow.loading)
                }
                NativeAction(label:close,symbol:"xmark",compact:true){dismiss()}.disabled(flow.loading)
            }.padding(18)
            Divider()
            ZStack {
                if let day=flow.day {
                    ScrollView {
                        VStack(alignment:.leading,spacing:14) {
                            head(day)
                            contents(day)
                        }.padding(21).frame(maxWidth:.infinity,alignment:.leading)
                    }.id(String(day.revision)+(hoursStep ? "hours":flow.editing ? "edit":"read")).disabled(flow.loading)
                }
                if flow.loading {ProgressView().padding(14).background(Color.surface,in:RoundedRectangle(cornerRadius:13))}
                if flow.failure {
                    VStack(spacing:12){
                        note(w("Не вдалося звірити план. Перевірмо його ще раз.","Не удалось сверить план. Обновим данные.","I couldn't verify the current plan. Let’s refresh it.","לא ניתן לאמת את התוכנית. נרענן אותה."))
                        NativeAction(label:w.retry,symbol:"arrow.clockwise"){flow.issue(account,desk:desk)}
                    }.padding(22)
                }
            }.frame(maxWidth:.infinity,maxHeight:.infinity)
            if let day=flow.day,flow.editing || !day.setup || day.state.stage=="plan" {
                Divider()
                HStack {
                    if flow.editing || !day.setup {profileButtons(day)}
                    else {Spacer();previewButton}
                }.padding(.horizontal,20).padding(.vertical,12).disabled(flow.loading)
            }
        }.frame(width:shell.compact ? 412:510,height:558).background(Color.canvas).foregroundStyle(Color.ink)
        .environment(\.layoutDirection,w.lang=="he" ? .rightToLeft:.leftToRight)
        .environment(\.locale,Locale(identifier:w.lang))
        .interactiveDismissDisabled(flow.loading)
        .task {flow.issue(account,desk:desk)}
        .onDisappear{flow.stop()}
        .onChange(of:shell.authenticated){_,signedIn in if !signedIn {dismiss()}}
        .onChange(of:shell.offline){_,offline in if offline {dismiss()}}
        .confirmationDialog(t("gdResetNote"),isPresented:$reset,titleVisibility:.visible){
            Button(t("gdReset"),role:.destructive){send("clear")}
        }
        .confirmationDialog(t("gdEditNote"),isPresented:$confirmHours,titleVisibility:.visible){
            if let day=flow.day {Button(acceptTitle){saveProfile(day)}}
        }
    }
}

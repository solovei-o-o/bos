import Foundation

extension WindowBridge {var words: ShellLanguage {ShellLanguage(locale)}}

struct ShellLanguage {
    let lang: String
    init(_ language: String) {lang = language}
    func callAsFunction(_ uk:String, _ ru:String, _ en:String, _ he:String)->String {
        switch lang { case "ru": return ru; case "en": return en; case "he": return he; default: return uk }
    }
    var demo: String {self("Демо bOS","Демо bOS","bOS demo","הדגמת bOS")}
    var apps: String {self("Інструменти","Инструменты","Apps","יישומים")}
    var report: String {self("Зведення заявок","Сводка заявок","Lead reports","דוח פניות")}
    var agents: String {self("Доступ агентів","Доступ агентов","Agent access","גישת סוכנים")}
    var activity: String {self("Події агентів","События агентов","Agent activity","פעילות סוכנים")}
    var setUp: String {self("Підключити особистого агента","Подключить личного агента","Connect a personal agent","חיבור סוכן אישי")}
    var pinned: String {self("Потрібен вхід через закріплений акаунт ChatGPT власника.","Войдите с закреплённым аккаунтом ChatGPT владельца.","Sign in with the linked owner ChatGPT account.","יש להיכנס באמצעות חשבון ChatGPT של הבעלים.")}
    var cancel: String {self("Скасувати","Отмена","Cancel","ביטול")}
    var close: String {self("Закрити","Закрыть","Close","סגירה")}
    var chat: String {self("Чати","Чаты","Chats","שיחות")}
    var plan: String {self("План","План","Planner","תכנון")}
    var team: String {self("Команда","Команда","Team","צוות")}
    var home: String {self("Головна","Главная","Home","בית")}
    var retry: String {self("Повторити","Повторить","Retry","נסו שוב")}
    var connect: String {self("Під’єднати","Подключить","Connect","חיבור")}
    var remove: String {self("Від’єднати","Отключить","Disconnect","ניתוק")}
    var models: String {self("Мої моделі","Мои модели","My models","המודלים שלי")}
    var open: String {self("Відкрити простір","Открыть пространство","Open workspace","פתיחת סביבת העבודה")}
    var small: String {self("Поверх вікон","Поверх окон","Keep on top","תמיד למעלה")}
    var verify: String {self("Перевірити","Проверить","Check","בדיקה")}
    var agent: String {self("Помічник","Помощник","Assistant","עוזר")}
    var online: String {self("На зв’язку","На связи","Connected","מחובר")}
    var offline: String {self("Зв’язок втрачено","Нет связи","Connection lost","החיבור נותק")}
    var pin: String {self("Згорнути до Astra","Свернуть до Astra","Keep Astra floating","מזעור ל־Astra")}
    var more: String {self("Показати більше","Показать больше","More options","אפשרויות נוספות")}
    var welcome: String {self("Увійдіть у простір","Войдите в пространство","Sign in to your workspace","היכנסו לסביבת העבודה")}
    var session: String {self("Увійдіть ще раз, щоб відновити зв’язок.","Для восстановления связи войдите снова.","Sign in again to reconnect.","התחברו שוב כדי לחדש את החיבור.")}
}

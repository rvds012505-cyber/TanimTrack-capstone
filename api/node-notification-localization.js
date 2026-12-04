function localizedNotificationContent(englishTitle, englishMessage, filipinoTitle, filipinoMessage) {
  return { English:{title:englishTitle,message:englishMessage}, Filipino:{title:filipinoTitle,message:filipinoMessage} };
}
function notificationContentForLanguage(value, language, fallbackTitle, fallbackMessage) {
  const content=typeof value==='string'?(()=>{try{return JSON.parse(value);}catch{return null;}})():value; const selected=content?.[language];
  return selected&&typeof selected.title==='string'&&typeof selected.message==='string'?selected:{title:fallbackTitle,message:fallbackMessage};
}
module.exports={localizedNotificationContent,notificationContentForLanguage};

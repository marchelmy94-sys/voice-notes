/*
  Receiver for the voice-notes page (Google Apps Script, free).
  Saves each answer in your Google Drive, in "Family voice notes/<project>/<date> [id]/":
   - <project>-q01.m4a (or .weba/.ogg), one file per recorded question
   - <project>-answers.txt: every question, which voice note answers it, and any written note

  Setup (once): script.google.com > New project > paste this file > Deploy > New deployment >
  type "Web app", Execute as "Me", Who has access "Anyone" > Deploy > authorise.
  Copy the web app URL (ends with /exec) into RECEIVER in index.html.
*/
var ROOT_NAME = "Family voice notes";
var PROJECTS = { shop: "Clothing shop", luma: "Luma", teach: "Teaching" };
var MAX_BYTES = 25 * 1024 * 1024;   // per recording
var MAX_PER_DAY = 400;              // saves per day, all visitors

function out(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function stamp() { return Utilities.formatDate(new Date(), "Africa/Cairo", "yyyy-MM-dd HH.mm"); }
function sub(parent, name) { var it = parent.getFoldersByName(name); return it.hasNext() ? it.next() : parent.createFolder(name); }
function rootFolder(props) {
  var id = props.getProperty("root");
  if (id) { try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) {} }
  var made = DriveApp.createFolder(ROOT_NAME); props.setProperty("root", made.getId()); return made;
}
function replace(folder, name, blob) {
  var old = folder.getFilesByName(name); while (old.hasNext()) old.next().setTrashed(true);
  blob.setName(name); return folder.createFile(blob);
}
function doGet() { return out({ ok: true, service: "voice notes" }); }
function doPost(e) {
  var lock = LockService.getScriptLock();
  try {
    var d = JSON.parse((e.postData && e.postData.contents) || "{}");
    var p = String(d.project || "");
    if (!PROJECTS[p]) return out({ ok: false, error: "project" });
    var sid = String(d.session || "").replace(/[^a-z0-9]/gi, "").slice(0, 16);
    if (sid.length < 8) return out({ ok: false, error: "session" });
    lock.waitLock(25000);
    var props = PropertiesService.getScriptProperties();
    var day = "n" + Utilities.formatDate(new Date(), "UTC", "yyyyMMdd"), n = +(props.getProperty(day) || 0);
    if (n >= MAX_PER_DAY) return out({ ok: false, error: "busy" });
    var key = "s" + p + sid, fid = props.getProperty(key), folder = null;
    if (fid) { try { folder = DriveApp.getFolderById(fid); if (folder.isTrashed()) folder = null; } catch (x) { folder = null; } }
    if (!folder) {
      folder = sub(rootFolder(props), PROJECTS[p]).createFolder(stamp() + " [" + sid + "]");
      props.setProperty(key, folder.getId());
    }
    var file;
    if (d.kind === "audio") {
      var q = String(d.q || "").replace(/[^0-9]/g, "").slice(0, 2);
      var ext = { "audio/mp4": "m4a", "audio/webm": "weba", "audio/ogg": "ogg" }[d.type];
      if (!q || !ext) return out({ ok: false, error: "type" });
      var bytes = Utilities.base64Decode(String(d.data || ""));
      if (!bytes.length || bytes.length > MAX_BYTES) return out({ ok: false, error: "size" });
      file = replace(folder, p + "-q" + ("0" + q).slice(-2) + "." + ext, Utilities.newBlob(bytes, d.type));
    } else if (d.kind === "text") {
      var text = String(d.text || "");
      if (text.length < 10 || text.length > 200000) return out({ ok: false, error: "text" });
      file = replace(folder, p + "-answers.txt", Utilities.newBlob(text, "text/plain"));
    } else return out({ ok: false, error: "kind" });
    props.setProperty(day, String(n + 1));
    return out({ ok: true, name: file.getName() });
  } catch (err) {
    return out({ ok: false, error: "server" });
  } finally {
    try { lock.releaseLock(); } catch (x) {}
  }
}

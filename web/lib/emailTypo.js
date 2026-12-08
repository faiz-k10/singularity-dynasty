// "Did you mean ...@gmail.com?" under the email box (sign-in pages, Dec 7 2026): the common misspellings of the big mail domains.
// Pure; tested in test/emailTypo.test.mjs. Returns the corrected address, or null when the domain looks fine.
const FIX = {
  "gmial.com": "gmail.com", "gmai.com": "gmail.com", "gamil.com": "gmail.com", "gnail.com": "gmail.com", "gmail.co": "gmail.com",
  "gmail.con": "gmail.com", "gmail.cm": "gmail.com", "gmaill.com": "gmail.com", "gmali.com": "gmail.com", "gmail.om": "gmail.com",
  "gmail.comm": "gmail.com", "gmal.com": "gmail.com", "gmil.com": "gmail.com", "gmsil.com": "gmail.com",
  "hotmial.com": "hotmail.com", "hotmai.com": "hotmail.com", "hotmal.com": "hotmail.com", "hotmail.co": "hotmail.com", "hotmail.con": "hotmail.com",
  "yaho.com": "yahoo.com", "yahooo.com": "yahoo.com", "yahoo.co": "yahoo.com", "yahoo.con": "yahoo.com", "yhoo.com": "yahoo.com",
  "outlok.com": "outlook.com", "outlook.co": "outlook.com", "outlook.con": "outlook.com", "outloo.com": "outlook.com",
  "iclod.com": "icloud.com", "icloud.co": "icloud.com", "icloud.con": "icloud.com", "icoud.com": "icloud.com",
  "aol.co": "aol.com", "aol.con": "aol.com",
};
export function emailTypo(value) {
  const v = String(value || "").trim();
  const at = v.lastIndexOf("@");
  if (at < 1) return null;
  const domain = v.slice(at + 1).toLowerCase();
  return FIX[domain] ? `${v.slice(0, at)}@${FIX[domain]}` : null;
}

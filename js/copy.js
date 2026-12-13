// Copy text to the clipboard on every phone and desktop. navigator.clipboard is missing on plain-http LAN
// addresses and refused by Safari outside the tap itself; then a hidden textarea + execCommand('copy') does it.
// -> true when copied
export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.cssText = 'position:fixed;top:0;left:0;width:1px;height:1px;opacity:0;font-size:16px';
    document.body.append(ta);
    ta.select();
    ta.setSelectionRange(0, text.length); // iOS ignores select() alone
    let ok = false;
    try { ok = document.execCommand('copy'); } catch { /* old browsers */ }
    ta.remove();
    return ok;
  }
}

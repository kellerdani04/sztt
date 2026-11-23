#
# ai_common -- Kozos AI-reteg a Modelio Turbo makrokhoz (nem katalogus-makro)
#
# Betoltes: ns = {}; execfile(<ez a fajl>, ns); ns["complete"](...)
#
# - Beallitasok: <user.home>/.modelio/5.4/ai-settings.json
# - Az API-kulcs Windows DPAPI-val (felhasznalo-kotott) titkositva kerul mentesre,
#   sosem egyszeru szovegben, es sosem naplozodik.
# - Szolgaltatok: "anthropic" (Messages API) es "openai" (chat/completions,
#   pl. Ollama, llama.cpp, LM Studio, OpenAI).
#

import os
import sys
import json
import io
from java.lang import System, ProcessBuilder, Thread, Runnable, String
from java.io import BufferedReader, InputStreamReader, File
from java.net import URL

SETTINGS_DIR = os.path.join(System.getProperty("user.home"), ".modelio", "5.4")
SETTINGS_FILE = os.path.join(SETTINGS_DIR, "ai-settings.json")

PROVIDERS = [
    ("none", u"Ki (csak szab\u00e1lyalap\u00fa felismer\u00e9s)"),
    ("anthropic", u"Anthropic (Claude) API"),
    ("openai", u"OpenAI-kompatibilis / helyi (Ollama, llama.cpp)"),
    ("uml", u"Helyi UML-modell (finomhangolt, llama.cpp)"),
]

DEFAULTS = {
    "none": ("", ""),
    "anthropic": ("https://api.anthropic.com", "claude-haiku-5-5"),
    "openai": ("http://localhost:11434/v1", "llama3.2"),
    "uml": ("http://127.0.0.1:8089/v1", "uml-qwen3.5-4b"),
}

IS_WIN = System.getProperty("os.name").lower().startswith("windows")
UML_DIR = os.path.join(System.getProperty("user.home"), ".modelio", "5.4", "uml-model")
UML_EXE = os.path.join(UML_DIR, "llama-server.exe" if IS_WIN else "llama-server")


def find_gguf():
    """A legujabb uml-*.gguf modell a uml-model mappaban (a telepito ide teszi)."""
    try:
        names = sorted([n for n in os.listdir(UML_DIR) if n.startswith("uml-") and n.endswith(".gguf")])
        if names:
            return os.path.join(UML_DIR, names[-1])
    except:
        pass
    return os.path.join(UML_DIR, "uml-qwen3.5-4b-v4-q4km.gguf")


UML_GGUF = find_gguf()

SECRET_ENV = "MODELIO_AI_SECRET"


def _exc_text():
    e = sys.exc_info()[1]
    try:
        return unicode(e)
    except:
        return u"ismeretlen hiba"


# ------------------------------------------------------------- beallitasok

def load_settings():
    s = {"provider": "none", "base_url": "", "model": "", "key_enc": ""}
    try:
        if os.path.exists(SETTINGS_FILE):
            f = io.open(SETTINGS_FILE, encoding="utf-8")
            data = json.loads(f.read())
            f.close()
            for k in s:
                if k in data and data[k] is not None:
                    s[k] = data[k]
    except:
        pass
    return s


def save_settings(s):
    if not os.path.isdir(SETTINGS_DIR):
        os.makedirs(SETTINGS_DIR)
    out = {}
    for k in ("provider", "base_url", "model", "key_enc"):
        out[k] = s.get(k, "")
    f = io.open(SETTINGS_FILE, "w", encoding="utf-8")
    f.write(unicode(json.dumps(out, indent=2)))
    f.close()
    if not IS_WIN:
        try:
            fl = File(SETTINGS_FILE)
            fl.setReadable(False, False)
            fl.setReadable(True, True)
            fl.setWritable(False, False)
            fl.setWritable(True, True)
        except:
            pass


# ------------------------------------------------- kulcs: Windows DPAPI

def _powershell(script, secret):
    pb = ProcessBuilder(["powershell.exe", "-NoProfile", "-NonInteractive", "-Command", script])
    pb.environment().put(SECRET_ENV, secret)
    pb.redirectErrorStream(True)
    p = pb.start()
    reader = BufferedReader(InputStreamReader(p.getInputStream(), "UTF-8"))
    lines = []
    line = reader.readLine()
    while line is not None:
        lines.append(unicode(line))
        line = reader.readLine()
    p.waitFor()
    return p.exitValue(), u"\n".join(lines).strip()


def protect(secret):
    """API-kulcs -> DPAPI-val titkositott szoveg (csak ugyanez a Windows-felhasznalo fejti vissza)."""
    if not IS_WIN:
        import base64
        return "b64:" + base64.b64encode(secret.encode("utf-8"))
    script = ("$s = ConvertTo-SecureString -String $env:" + SECRET_ENV +
              " -AsPlainText -Force; ConvertFrom-SecureString $s")
    code, out = _powershell(script, secret)
    if code != 0 or not out:
        raise Exception(u"A kulcs titkos\u00edt\u00e1sa nem siker\u00fclt (Windows DPAPI).")
    return out


def unprotect(blob):
    if blob.startswith("b64:"):
        import base64
        return base64.b64decode(blob[4:]).decode("utf-8")
    script = ("$s = ConvertTo-SecureString $env:" + SECRET_ENV +
              "; [Runtime.InteropServices.Marshal]::PtrToStringBSTR("
              "[Runtime.InteropServices.Marshal]::SecureStringToBSTR($s))")
    code, out = _powershell(script, blob)
    if code != 0 or not out:
        raise Exception(u"A mentett kulcs nem fejthet\u0151 vissza (m\u00e1s Windows-felhaszn\u00e1l\u00f3?). Add meg \u00fajra.")
    return out


def get_key(settings):
    blob = settings.get("key_enc", "")
    if blob:
        return unprotect(blob)
    return ""


# ------------------------------------------------------------------- HTTP

def _is_local(url):
    host = URL(url).getHost().lower()
    return host in ("localhost", "127.0.0.1", "::1", "[::1]")


def _check_url(url, has_key):
    if not url:
        raise Exception(u"Nincs megadva v\u00e9gpont (URL).")
    u = URL(url)
    proto = u.getProtocol().lower()
    if proto not in ("http", "https"):
        raise Exception(u"Csak http/https v\u00e9gpont enged\u00e9lyezett.")
    if proto == "http" and has_key and not _is_local(url):
        raise Exception(u"API-kulcsot csak HTTPS-en (vagy helyi g\u00e9pre) k\u00fcld\u00fcnk.")


def _health_ok(base):
    try:
        c = URL(base.replace("/v1", "") + "/health").openConnection()
        c.setConnectTimeout(1500)
        c.setReadTimeout(3000)
        return c.getResponseCode() == 200
    except:
        return False


def ensure_local_server(base):
    """A helyi UML-modell szerverenek inditasa, ha meg nem fut (csak localhost)."""
    if _health_ok(base):
        return
    if not _is_local(base):
        raise Exception(u"A helyi UML-modell v\u00e9gpontja csak localhost lehet.")
    gguf = find_gguf()
    if not (os.path.exists(UML_EXE) and os.path.exists(gguf)):
        raise Exception(u"A helyi modell nincs telep\u00edtve (" + UML_DIR + u").")
    port = str(URL(base).getPort())
    pb = ProcessBuilder([UML_EXE, "-m", gguf, "--host", "127.0.0.1", "--port", port,
                         "-c", "4096", "-t", "4"])
    if not IS_WIN:
        env = pb.environment()
        old_ld = env.get("LD_LIBRARY_PATH")
        env.put("LD_LIBRARY_PATH", UML_DIR + (":" + old_ld if old_ld else ""))
    pb.directory(File(UML_DIR))
    pb.redirectErrorStream(True)
    pb.redirectOutput(File(os.path.join(UML_DIR, "server.log")))
    pb.start()
    for i in range(90):
        Thread.sleep(1000)
        if _health_ok(base):
            return
    raise Exception(u"A helyi modell szerver nem indult el 90 mp alatt (l\u00e1sd: server.log).")


def _http_post(url, headers, body, timeout_ms):
    c = URL(url).openConnection()
    c.setRequestMethod("POST")
    c.setConnectTimeout(10000)
    c.setReadTimeout(timeout_ms)
    for k in headers:
        c.setRequestProperty(k, headers[k])
    c.setDoOutput(True)
    data = String(body).getBytes("UTF-8")
    o = c.getOutputStream()
    o.write(data)
    o.close()
    code = c.getResponseCode()
    stream = c.getInputStream() if code < 400 else c.getErrorStream()
    text = u""
    if stream is not None:
        reader = BufferedReader(InputStreamReader(stream, "UTF-8"))
        parts = []
        line = reader.readLine()
        while line is not None:
            parts.append(unicode(line))
            line = reader.readLine()
        reader.close()
        text = u"\n".join(parts)
    return code, text


def _error_message(code, text):
    msg = u""
    try:
        j = json.loads(text)
        e = j.get("error")
        if isinstance(e, dict):
            msg = e.get("message", u"")
        elif e:
            msg = unicode(e)
    except:
        pass
    if not msg:
        msg = text[:200]
    return u"HTTP %d: %s" % (code, msg[:300])


def complete(settings, system, user, key=None, max_tokens=2048, timeout_ms=90000):
    """Egy keres-valasz hivas a beallitott szolgaltatonak. Visszaad: a valasz szovege."""
    provider = settings.get("provider", "none")
    if provider == "none":
        raise Exception(u"Nincs AI-szolg\u00e1ltat\u00f3 be\u00e1ll\u00edtva (AI be\u00e1ll\u00edt\u00e1sok).")
    base = settings.get("base_url", "").strip().rstrip("/")
    model = settings.get("model", "").strip()
    if not model:
        raise Exception(u"Nincs megadva modelln\u00e9v.")
    if key is None:
        key = get_key(settings)
    if provider == "anthropic" and not key:
        raise Exception(u"Az Anthropic API-hoz API-kulcs kell.")
    if provider == "anthropic":
        url = base + "/v1/messages"
        headers = {"x-api-key": key, "anthropic-version": "2023-06-01",
                   "content-type": "application/json"}
        body = json.dumps({"model": model, "max_tokens": max_tokens, "system": system,
                           "messages": [{"role": "user", "content": user}]})
    else:
        url = base + "/chat/completions"
        headers = {"content-type": "application/json"}
        if key:
            headers["authorization"] = "Bearer " + key
        if provider == "uml":
            max_tokens = min(max_tokens, 900)
        body = json.dumps({"model": model, "temperature": 0, "max_tokens": max_tokens,
                           "messages": [{"role": "system", "content": system},
                                        {"role": "user", "content": user}]})
    _check_url(url, bool(key))
    if provider == "uml":
        ensure_local_server(base)
        timeout_ms = max(timeout_ms, 240000)
    code, text = _http_post(url, headers, body, timeout_ms)
    if code >= 400:
        raise Exception(_error_message(code, text))
    j = json.loads(text)
    if provider == "anthropic":
        parts = []
        for blk in j.get("content", []):
            if blk.get("type") == "text":
                parts.append(blk.get("text", u""))
        out = u"".join(parts)
    else:
        out = j["choices"][0]["message"]["content"]
    if not out:
        raise Exception(u"\u00dcres v\u00e1lasz az AI-szolg\u00e1ltat\u00f3t\u00f3l.")
    return out


# ------------------------------------------------------------- hatterszal

def run_async(display, work, done):
    """work() hatterszalban fut; done(ok, eredmeny) a UI-szalon."""
    class Worker(Runnable):
        def run(self):
            try:
                res = (True, work())
            except:
                res = (False, _exc_text())

            class Back(Runnable):
                def run(self2):
                    try:
                        done(res[0], res[1])
                    except:
                        pass
            display.asyncExec(Back())

    t = Thread(Worker())
    t.setDaemon(True)
    t.start()
